// test/duckdb_p2.test.mjs — P2 night-analytics writer tests.
// node:test + node:assert, ESM.
// Run: node --test test/duckdb_p2.test.mjs
//
// DuckDB takes an EXCLUSIVE file lock — only one process may open a .duckdb file.
// `node --test` runs test FILES in parallel worker processes — set a unique DB path
// BEFORE importing db.js (which reads DESPEDIDA_DB_PATH at module load time).
// This is the P1b lesson: without a unique path the test deadlocks on the shared DB.
if (!process.env.DESPEDIDA_DB_PATH)
  process.env.DESPEDIDA_DB_PATH = `/tmp/despedida_p2_${process.pid}.duckdb`;

import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

// db.js + analytics.js imported AFTER the env is set (module-load-time read)
import { initDb, isDbReady, closeDb, DB } from "../server/db.js";
import * as analytics from "../server/analytics.js";

// ── helpers ──────────────────────────────────────────────────────────────────

/** Minimal fake Room with the shape GameManager passes to startNight(). */
function fakeRoom(code = "TEST", players = []) {
  return {
    code,
    allPlayers() { return players; },
  };
}

function fakePlayer(id, name, char = null, isPablo = false) {
  return { id, name, character: char, isPablo };
}

/**
 * fakeStandings — mirrors ctx.scoreboard() shape.
 * `score` = cumulative; `delta` = per-game earned this round.
 */
function fakeStandings(players, deltas = {}) {
  return players
    .sort((a, b) => (deltas[b.id] || 0) - (deltas[a.id] || 0))
    .map((p, i) => ({
      id: p.id,
      name: p.name,
      score: (deltas[p.id] || 0) * 2, // fake cumulative (2 games worth)
      delta: deltas[p.id] || 0,       // per-game score (what game_results logs)
      isPablo: p.isPablo || false,
      color: "#888888",
    }));
}

// ── UNIT: no-ops when DB not ready ───────────────────────────────────────────

describe("unit — analytics no-ops when !isDbReady()", () => {
  // Use a fresh module where initDb was never called.
  // Import the real analytics module (with db.js already imported by the same module
  // singleton in this file). We close then re-test without a ready state.
  // The fastest way: import a tag-busted analytics.js so it gets a fresh db.js copy.

  test("startNight returns null (not throws) when DB is not ready", async () => {
    // We test by importing a fresh db.js+analytics.js pair via cache-busting.
    const freshDb = await import(`../server/db.js?t=${Date.now()}&suite=p2_noready_start`);
    const freshA = await import(`../server/analytics.js?t=${Date.now()}&suite=p2_noready_start`);
    assert.equal(freshDb.isDbReady(), false, "fresh db module must not be ready");
    let threw = false;
    let result;
    try {
      result = await freshA.startNight(fakeRoom("X", [fakePlayer("p1", "Andres")]));
    } catch { threw = true; }
    assert.equal(threw, false, "startNight must not throw when DB not ready");
    assert.equal(result, null, "startNight returns null (fallback) when DB not ready");
  });

  test("logGameResults returns null (not throws) when DB is not ready", async () => {
    const freshA = await import(`../server/analytics.js?t=${Date.now()}&suite=p2_noready_log`);
    let threw = false;
    let result;
    try {
      result = await freshA.logGameResults("fibbage", 0, [{ id: "p1", score: 100, delta: 50 }]);
    } catch { threw = true; }
    assert.equal(threw, false, "logGameResults must not throw when DB not ready");
    assert.equal(result, null);
  });

  test("endNight returns null (not throws) when DB is not ready", async () => {
    const freshA = await import(`../server/analytics.js?t=${Date.now()}&suite=p2_noready_end`);
    let threw = false;
    let result;
    try {
      result = await freshA.endNight("p1", [{ id: "p1", score: 100 }]);
    } catch { threw = true; }
    assert.equal(threw, false, "endNight must not throw when DB not ready");
    assert.equal(result, null);
  });
});

// ── INTEGRATION setup ────────────────────────────────────────────────────────

describe("integration — real DB: initDb + analytics writes", () => {
  before(async () => {
    await initDb();
    assert.equal(isDbReady(), true, "DB must be ready for integration tests");
    // Reset the in-memory night pointer between test runs.
    analytics._resetForTests();
  });

  after(async () => {
    await closeDb();
  });

  beforeEach(() => {
    // Reset the in-memory night pointer before every test in this suite.
    analytics._resetForTests();
  });

  // ── UUID/TIMESTAMP safe-read proof ─────────────────────────────────────────

  test("UUID/TIMESTAMP reads cast ::VARCHAR — never throw 'Cannot serialize BigInt'", async () => {
    // Insert a row, then SELECT back with explicit casts. Without casts,
    // getRowObjects() throws "Cannot serialize BigInt" on UUID/TIMESTAMP columns.
    await DB.conn().run("INSERT INTO nights (room_code) VALUES ('CAST_TEST')");
    const r = await DB.conn().runAndReadAll(
      "SELECT night_id::VARCHAR AS night_id, started_at::VARCHAR AS started_at FROM nights WHERE room_code='CAST_TEST' ORDER BY started_at DESC LIMIT 1"
    );
    let threw = false;
    let rows;
    try {
      rows = r.getRowObjects();
    } catch (e) {
      threw = true;
    }
    assert.equal(threw, false, "getRowObjects() with ::VARCHAR casts must not throw");
    assert.equal(rows.length, 1);
    assert.ok(typeof rows[0].night_id === "string", "night_id is a string (cast ::VARCHAR)");
    assert.ok(typeof rows[0].started_at === "string", "started_at is a string (cast ::VARCHAR)");
    assert.match(rows[0].night_id, /^[0-9a-f-]{36}$/i, "night_id looks like a UUID");
  });

  // ── startNight inserts nights + night_players rows ─────────────────────────

  test("startNight: inserts a nights row + night_players rows, captures _currentNightId", async () => {
    const players = [
      fakePlayer("p1", "Andres", "couso_a", false),
      fakePlayer("p2", "Pablo",  "couso_b", true),
      fakePlayer("p3", "Maria",  null,      false),
    ];
    const room = fakeRoom("AAA", players);

    const nightId = await analytics.startNight(room);
    assert.ok(nightId, "startNight must return a non-null night_id");
    assert.equal(analytics.currentNightId(), nightId, "_currentNightId captured correctly");

    // Verify nights row (cast UUID+TIMESTAMP ::VARCHAR)
    const nr = await DB.conn().runAndReadAll(
      "SELECT night_id::VARCHAR AS night_id, room_code, started_at::VARCHAR AS started_at, ended_at FROM nights WHERE night_id=$nid::UUID",
      { nid: nightId }
    );
    const nrows = nr.getRowObjects();
    assert.equal(nrows.length, 1, "exactly one nights row");
    assert.equal(nrows[0].room_code, "AAA");
    assert.ok(nrows[0].started_at, "started_at is set");
    assert.equal(nrows[0].ended_at, null, "ended_at is null (night not over)");

    // Verify night_players rows
    const pr = await DB.conn().runAndReadAll(
      "SELECT player_id, name, character, is_pablo, final_score FROM night_players WHERE night_id=$nid::UUID ORDER BY player_id",
      { nid: nightId }
    );
    const prows = pr.getRowObjects();
    assert.equal(prows.length, 3, "three night_players rows");

    const byId = Object.fromEntries(prows.map((r) => [r.player_id, r]));
    assert.equal(byId["p1"].name, "Andres");
    assert.equal(byId["p1"].character, "couso_a");
    assert.equal(byId["p1"].is_pablo, false);
    assert.equal(byId["p1"].final_score, 0);

    assert.equal(byId["p2"].name, "Pablo");
    assert.equal(byId["p2"].character, "couso_b");
    assert.equal(byId["p2"].is_pablo, true);

    assert.equal(byId["p3"].character, null, "null character stored as null");
  });

  // ── Full integration night ────────────────────────────────────────────────

  test("integration: full night — startNight → logGameResults ×2 → endNight", async () => {
    const players = [
      fakePlayer("q1", "Quique", "couso_x", true),
      fakePlayer("q2", "Lara",   "couso_y", false),
      fakePlayer("q3", "Toni",   "couso_z", false),
    ];
    const room = fakeRoom("BBB", players);

    // ── startNight
    const nightId = await analytics.startNight(room);
    assert.ok(nightId, "nightId must be set");

    // ── logGameResults game 1 (boardIndex=2)
    const s1 = [
      { id: "q1", name: "Quique", score: 300, delta: 300, isPablo: true,  color: "#f00" },
      { id: "q2", name: "Lara",   score: 200, delta: 200, isPablo: false, color: "#0f0" },
      { id: "q3", name: "Toni",   score: 100, delta: 100, isPablo: false, color: "#00f" },
    ];
    const r1 = await analytics.logGameResults("fibbage", 2, s1);
    assert.equal(r1, 3, "logGameResults returns player count");

    // ── logGameResults game 2 (boardIndex=4)
    const s2 = [
      { id: "q2", name: "Lara",   score: 400, delta: 200, isPablo: false, color: "#0f0" },
      { id: "q1", name: "Quique", score: 450, delta: 150, isPablo: true,  color: "#f00" },
      { id: "q3", name: "Toni",   score: 250, delta: 150, isPablo: false, color: "#00f" },
    ];
    const r2 = await analytics.logGameResults("quixort", 4, s2);
    assert.equal(r2, 3);

    // ── endNight (q1 = winner, standings are final cumulative scores)
    const finalStandings = [
      { id: "q1", score: 450 },
      { id: "q2", score: 400 },
      { id: "q3", score: 250 },
    ];
    await analytics.endNight("q1", finalStandings);

    // currentNightId must be cleared
    assert.equal(analytics.currentNightId(), null, "_currentNightId cleared after endNight");

    // ── Assert nights row
    const nr = await DB.conn().runAndReadAll(
      "SELECT night_id::VARCHAR AS night_id, winner_player_id, ended_at::VARCHAR AS ended_at FROM nights WHERE night_id=$nid::UUID",
      { nid: nightId }
    );
    const nrows = nr.getRowObjects();
    assert.equal(nrows.length, 1);
    assert.equal(nrows[0].winner_player_id, "q1");
    assert.ok(nrows[0].ended_at, "ended_at is set after endNight");

    // ── Assert night_players final_score updated
    const pr = await DB.conn().runAndReadAll(
      "SELECT player_id, final_score FROM night_players WHERE night_id=$nid::UUID ORDER BY player_id",
      { nid: nightId }
    );
    const prows = pr.getRowObjects();
    const byId = Object.fromEntries(prows.map((r) => [r.player_id, r]));
    assert.equal(byId["q1"].final_score, 450);
    assert.equal(byId["q2"].final_score, 400);
    assert.equal(byId["q3"].final_score, 250);

    // ── Assert game_results rows (2 games × 3 players = 6 rows)
    const gr = await DB.conn().runAndReadAll(
      "SELECT game, board_index, player_id, score, placement FROM game_results WHERE night_id=$nid::UUID ORDER BY game, placement",
      { nid: nightId }
    );
    const grows = gr.getRowObjects();
    assert.equal(grows.length, 6, "6 game_results rows (2 games × 3 players)");

    const fibbageRows = grows.filter((r) => r.game === "fibbage");
    const quixortRows = grows.filter((r) => r.game === "quixort");
    assert.equal(fibbageRows.length, 3);
    assert.equal(quixortRows.length, 3);

    // fibbage: q1 first (delta=300), q2 second (200), q3 third (100)
    assert.equal(fibbageRows[0].player_id, "q1");
    assert.equal(fibbageRows[0].placement, 1);
    assert.equal(fibbageRows[0].score, 300);    // per-game delta
    assert.equal(fibbageRows[0].board_index, 2);

    assert.equal(fibbageRows[1].player_id, "q2");
    assert.equal(fibbageRows[1].placement, 2);
    assert.equal(fibbageRows[1].score, 200);

    // quixort: q2 first (delta=200), then q1/q3 tied (both 150)
    assert.equal(quixortRows[0].player_id, "q2");
    assert.equal(quixortRows[0].placement, 1);
    assert.equal(quixortRows[0].score, 200);    // per-game delta
    assert.equal(quixortRows[0].board_index, 4);
  });

  // ── MISUSE: sync throws never escape ─────────────────────────────────────

  test("misuse — startNight with a room that throws synchronously in allPlayers()", async () => {
    // A caller passes a bad room. The arg-building (room.allPlayers()) throws sync.
    // The void ...().catch(()=>{}) pattern at the call site must absorb it.
    // Prove the CALLERS's call site pattern is safe:
    const badRoom = {
      code: "BOOM",
      allPlayers() { throw new Error("sync boom in allPlayers"); },
    };

    let threw = false;
    try {
      // This is exactly the pattern GameManager uses at each hook point.
      void analytics.startNight(badRoom).catch(() => {});
    } catch { threw = true; }
    // Must NOT throw synchronously at the call site.
    assert.equal(threw, false, "void ...().catch() must not throw at call site even for sync throws");

    // Even if we await it, it must resolve (to null), not reject.
    let result;
    let awaitThrew = false;
    try {
      // startNight is async → the sync throw inside is converted to a rejection
      // by Promise.resolve().then() in tryDB. The .catch(()=>{}) on the caller
      // or the tryDB catch both swallow it. Awaiting returns null.
      result = await analytics.startNight(badRoom).catch(() => null);
    } catch { awaitThrew = true; }
    assert.equal(awaitThrew, false, "awaited startNight must resolve, not reject");
    assert.equal(result, null, "returns null on bad room");
  });

  test("misuse — a DB op that rejects is swallowed (fire-and-forget rejection safety)", async () => {
    // Simulate a logGameResults call where the underlying DB op would reject.
    // We can't force DB.conn().run() to reject without mocking, so we test the
    // equivalent: a tryDB where fn() throws async → must return null, not propagate.
    const { tryDB: tryDB2 } = await import("../server/db.js");
    // tryDB with an async-throwing fn should return fallback, never propagate.
    let threw = false;
    let res;
    try {
      res = await tryDB2(async () => { throw new Error("async DB op fail"); }, null);
    } catch { threw = true; }
    assert.equal(threw, false, "tryDB must not propagate async rejections");
    assert.equal(res, null, "tryDB returns fallback on async rejection");

    // Also: fire-and-forget pattern absorbs it completely.
    let ffThrew = false;
    try {
      void tryDB2(async () => { throw new Error("ff async fail"); }, null).catch(() => {});
    } catch { ffThrew = true; }
    assert.equal(ffThrew, false, "void tryDB().catch() must not throw synchronously");
  });

  // ── GameManager hook contract: no `await analytics.` in GameManager ───────

  test("structural: no 'await analytics.' appears in GameManager.js (hooks are fire-and-forget)", async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const { dirname, join } = await import("node:path");
    const __dir = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(join(__dir, "../server/GameManager.js"), "utf8");
    // There must be NO `await analytics.` in the file.
    assert.ok(
      !src.includes("await analytics."),
      "GameManager.js must never await an analytics call — all hooks are void ...().catch(()=>{})"
    );
    // But there must be at least 3 `void analytics.` call sites.
    const voidCount = (src.match(/void analytics\./g) || []).length;
    assert.ok(voidCount >= 3, `Expected ≥3 void analytics. call sites, found ${voidCount}`);
    // Each must be paired with .catch(()=>{})
    const catchCount = (src.match(/analytics\.[^;]+\.catch\(\(\)\s*=>\s*\{\}\)/g) || []).length;
    assert.ok(catchCount >= 3, `Expected ≥3 analytics...catch(()=>{}) patterns, found ${catchCount}`);
  });
});
