// test/duckdb_p4.test.mjs — P4: crash-recovery snapshots tests.
// node:test + node:assert, ESM.
// Run: node --test test/duckdb_p4.test.mjs
//
// DuckDB exclusive-lock rule (P1b lesson): set DESPEDIDA_DB_PATH BEFORE any
// static import that reads process.env at module-load time (db.js line 9).
// We use dynamic import() for db.js and snapshots.js so the env is set first.
if (!process.env.DESPEDIDA_DB_PATH)
  process.env.DESPEDIDA_DB_PATH = `/tmp/despedida_p4_${process.pid}.duckdb`;

import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dir = dirname(fileURLToPath(import.meta.url));

// Dynamic imports so DESPEDIDA_DB_PATH is set before module-load-time read.
const { initDb, isDbReady, closeDb, DB } = await import("../server/db.js");
const { serializeRoom, saveSnapshot, loadSnapshot, hydrateRoom } = await import("../server/snapshots.js");
const { bumpSeqTo, Player } = await import("../server/Player.js");
const { PHASE } = await import("../src/shared/protocol.js");

// ── Test helpers ─────────────────────────────────────────────────────────────

/** Minimal RoomManager-shaped stub. */
function makeRm(room) {
  return {
    room,
    // stubs — not needed for snapshot tests
    sockets: new Map(),
    socketForPlayer() { return null; },
    hostSocket() { return null; },
    liveSockets() { return []; },
  };
}

/** Build a minimal Room-shaped object with real Player instances via addPlayer. */
function makeRoom(code = "SNAP") {
  // Import Room + Player for real instances (they're already imported above).
  // We use the same Player.js module so _seq is shared (as in production).
  // Room.js imports Player — use dynamic import to get the SAME singleton module.
  // For test isolation, build a Room stub that mirrors the real Room interface.
  let _joinSeq = 0;
  const players = new Map();
  const room = {
    code,
    phase: PHASE.LOBBY,
    game: null,
    boardIndex: 0,
    charactersLocked: false,
    _nightWinnerId: null,
    hostId: null,
    players,
    get _joinSeq() { return _joinSeq; },
    set _joinSeq(v) { _joinSeq = v; },
    allPlayers() { return [...players.values()]; },
    connectedPlayers() { return this.allPlayers().filter((p) => p.connected); },
    player(id) { return players.get(id) || null; },
    findByToken(tok) { return this.allPlayers().find((p) => p.token === tok) || null; },
    roster() { return { players: this.allPlayers().map((p) => p.toRoster()), hostId: this.hostId }; },
    addPlayer({ token, name }) {
      const p = new Player({ token, name, joinIndex: _joinSeq++ });
      players.set(p.id, p);
      if (p.joinIndex === 0) p.isPablo = true;
      return p;
    },
  };
  return room;
}

/** Add N players to a room with given scores/characters. */
function addPlayers(room, specs) {
  return specs.map((s) => {
    const p = room.addPlayer({ token: `tok_${s.name}`, name: s.name });
    if (s.score) p.score = s.score;
    if (s.coins) p.coins = s.coins;
    if (s.character) p.character = s.character;
    if (s.isPablo !== undefined) p.isPablo = s.isPablo;
    if (s.spectator) p.spectator = s.spectator;
    if (s.isBot) p.isBot = s.isBot;
    return p;
  });
}

// ── UNIT: serializeRoom ───────────────────────────────────────────────────────

describe("unit — serializeRoom", () => {

  test("captures room scalars: code, phase, game, boardIndex, charactersLocked, _nightWinnerId", () => {
    const room = makeRoom("UNIT");
    room.phase = PHASE.GAME_SELECT;
    room.boardIndex = 3;
    room.charactersLocked = true;
    room._nightWinnerId = "p2";
    room.game = "fibbage";

    const snap = serializeRoom(room);
    assert.equal(snap.code, "UNIT");
    assert.equal(snap.phase, PHASE.GAME_SELECT);
    assert.equal(snap.game, "fibbage");
    assert.equal(snap.boardIndex, 3);
    assert.equal(snap.charactersLocked, true);
    assert.equal(snap._nightWinnerId, "p2");
  });

  test("players array includes id, token, name, joinIndex, score, coins, character, isPablo, spectator, isBot", () => {
    const room = makeRoom("FIELDS");
    const [p1, p2] = addPlayers(room, [
      { name: "Ana", score: 100, coins: 5, character: "couso_a", isPablo: true },
      { name: "Bea", score: 200, spectator: true },
    ]);
    const snap = serializeRoom(room);
    assert.equal(snap.players.length, 2);

    const a = snap.players.find((p) => p.name === "Ana");
    assert.equal(a.id, p1.id);
    assert.equal(a.token, p1.token);
    assert.equal(a.joinIndex, 0);
    assert.equal(a.score, 100);
    assert.equal(a.coins, 5);
    assert.equal(a.character, "couso_a");
    assert.equal(a.isPablo, true);
    assert.equal(a.spectator, false);
    assert.equal(a.isBot, false);
  });

  test("EXCLUDES transport state: socketId, graceTimer, connected, currentPrompt", () => {
    const room = makeRoom("EXCL");
    const [p] = addPlayers(room, [{ name: "Carlos" }]);
    p.socketId = "s99";
    p.graceTimer = setTimeout(() => {}, 99999);
    p.currentPrompt = { screen: "wait", data: {} };
    p.connected = true;

    const snap = serializeRoom(room);
    const sp = snap.players[0];
    clearTimeout(p.graceTimer);
    assert.equal(sp.socketId, undefined, "socketId must be excluded");
    assert.equal(sp.graceTimer, undefined, "graceTimer must be excluded");
    assert.equal(sp.connected, undefined, "connected must be excluded");
    assert.equal(sp.currentPrompt, undefined, "currentPrompt must be excluded");
  });
});

// ── UNIT: saveSnapshot no-op when DB not ready ────────────────────────────────

describe("unit — saveSnapshot: no-op when !isDbReady()", () => {
  test("returns null (not throws) when DB is not ready", async () => {
    // Use a cache-busted fresh db.js module that was never initialized.
    const freshDb = await import(`../server/db.js?t=${Date.now()}&suite=p4_noready`);
    const freshSnap = await import(`../server/snapshots.js?t=${Date.now()}&suite=p4_noready`);
    assert.equal(freshDb.isDbReady(), false, "fresh db must not be ready");
    const room = makeRoom("NOREADY");
    let threw = false;
    let result;
    try {
      result = await freshSnap.saveSnapshot(room);
    } catch { threw = true; }
    assert.equal(threw, false, "saveSnapshot must not throw when DB not ready");
    assert.equal(result, null, "returns null when DB not ready");
  });

  test("sync throw in serializeRoom is swallowed (fire-and-forget safety)", async () => {
    // If the room.allPlayers() throws synchronously, void ...().catch(()=>{}) must absorb it.
    const badRoom = {
      code: "BOOM",
      phase: PHASE.LOBBY,
      game: null,
      boardIndex: 0,
      charactersLocked: false,
      _nightWinnerId: null,
      hostId: null,
      allPlayers() { throw new Error("sync boom"); },
    };
    let threw = false;
    try {
      void saveSnapshot(badRoom).catch(() => {});
    } catch { threw = true; }
    assert.equal(threw, false, "void saveSnapshot().catch() must not throw synchronously");
  });
});

// ── INTEGRATION: real DB ───────────────────────────────────────────────────────

describe("integration — real DB: saveSnapshot + loadSnapshot + hydrateRoom", () => {
  before(async () => {
    await initDb();
    assert.equal(isDbReady(), true, "DB must be ready for integration tests");
  });

  after(async () => {
    await closeDb();
  });

  // ── Core: ids preserved, phase coerced, _joinSeq + _seq bumped, _nightWinnerId ─

  test("CORE: save a GAME-phase room, load it, hydrate → ids restored, phase GAME_SELECT, _joinSeq + _seq bumped, _nightWinnerId intact", async () => {
    const room = makeRoom("CORE");
    // 3 players, each with scores/characters
    const [p1, p2, p3] = addPlayers(room, [
      { name: "Ana",    score: 150, coins: 3, character: "couso_a", isPablo: true  },
      { name: "Bruno",  score: 280, coins: 1, character: "couso_b"                 },
      { name: "Carlos", score: 90,  coins: 0, character: "couso_c"                 },
    ]);
    room.boardIndex = 2;
    room.phase = PHASE.GAME; // mid-game crash
    room.game = "fibbage";
    room.charactersLocked = true;
    room._nightWinnerId = "winner-stub";

    // Capture original ids before save.
    const origIds = [p1.id, p2.id, p3.id];

    // Fire-and-forget (but await here for test convenience).
    await saveSnapshot(room);

    // Load
    const snap = await loadSnapshot();
    assert.ok(snap, "loadSnapshot must return a snapshot");
    assert.equal(snap.code, "CORE");
    assert.equal(snap.boardIndex, 2);
    assert.equal(snap.charactersLocked, true);
    assert.equal(snap._nightWinnerId, "winner-stub");

    // (a) Phase MUST be stored as GAME (we coerce in hydrateRoom, not in save).
    assert.equal(snap.phase, PHASE.GAME, "snapshot stores the original phase");

    // Build a fresh room to hydrate into.
    const freshRoom = makeRoom("CORE");
    const freshRm = makeRm(freshRoom);

    // Record Player._seq BEFORE hydrate — after hydrate it must be higher.
    // We call addPlayer once to get the current seq baseline.
    const baselinePlayer = freshRoom.addPlayer({ token: "tok_baseline", name: "Baseline" });
    const baselineIdNum = parseInt(baselinePlayer.id.replace(/^p/, ""), 10);
    // Remove the baseline player so the room is empty before hydrate.
    freshRoom.players.delete(baselinePlayer.id);
    freshRoom._joinSeq = 0;

    hydrateRoom(freshRm, snap);

    // (a) Original ids must be restored.
    const hydratedIds = freshRm.room.allPlayers().map((p) => p.id).sort();
    const sortedOrig = origIds.slice().sort();
    assert.deepStrictEqual(hydratedIds, sortedOrig, "(a) player ids match originals");

    // (b) Scores, characters, coins, isPablo restored.
    const hAna = freshRm.room.allPlayers().find((p) => p.name === "Ana");
    assert.equal(hAna.score, 150, "(b) score restored");
    assert.equal(hAna.character, "couso_a", "(b) character restored");
    assert.equal(hAna.coins, 3, "(b) coins restored");
    assert.equal(hAna.isPablo, true, "(b) isPablo restored");

    // (c) connected === false on all hydrated players.
    for (const p of freshRm.room.allPlayers()) {
      assert.equal(p.connected, false, `(c) connected=false for ${p.name}`);
    }

    // (d) Phase COERCED to GAME_SELECT (was GAME).
    assert.equal(freshRm.room.phase, PHASE.GAME_SELECT, "(d) phase coerced to GAME_SELECT");

    // (e) _joinSeq > max joinIndex.
    const maxJoin = Math.max(...freshRm.room.allPlayers().map((p) => p.joinIndex));
    assert.ok(freshRm.room._joinSeq > maxJoin, `(e) _joinSeq (${freshRm.room._joinSeq}) > max joinIndex (${maxJoin})`);

    // (f) A FRESH addPlayer after hydrate gets a non-colliding id.
    const afterHydrate = freshRm.room.addPlayer({ token: "tok_new", name: "NewJoiner" });
    assert.ok(
      !origIds.includes(afterHydrate.id),
      `(f) post-resume addPlayer id ${afterHydrate.id} must not collide with original ids ${origIds.join(",")}`
    );
    // New id's numeric part must be > all original ids' numeric parts.
    const newNum = parseInt(afterHydrate.id.replace(/^p/, ""), 10);
    const maxOrigNum = Math.max(...origIds.map((id) => parseInt(id.replace(/^p/, ""), 10)));
    assert.ok(newNum > maxOrigNum, `(f) new joiner id p${newNum} > max original p${maxOrigNum}`);

    // (g) _nightWinnerId restored (no re-roll).
    assert.equal(freshRm.room._nightWinnerId, "winner-stub", "(g) _nightWinnerId restored");
  });

  // ── Phase coercion table ────────────────────────────────────────────────────

  for (const badPhase of [PHASE.GAME, PHASE.INTRO, PHASE.TUTORIAL, PHASE.SCOREBOARD, PHASE.PORTAL, PHASE.GAME_LOBBY]) {
    test(`phase coercion: snapshot phase=${badPhase} → hydrateRoom always lands in GAME_SELECT`, async () => {
      const room = makeRoom(`COERCE_${badPhase.toUpperCase()}`);
      addPlayers(room, [{ name: "X" }, { name: "Y" }, { name: "Z" }]);
      room.phase = badPhase;
      room.boardIndex = 1;
      await saveSnapshot(room);

      const snap = await loadSnapshot();
      assert.ok(snap, "snap must exist");

      const freshRoom = makeRoom(`COERCE_${badPhase.toUpperCase()}_fresh`);
      const freshRm = makeRm(freshRoom);
      hydrateRoom(freshRm, snap);
      assert.equal(freshRm.room.phase, PHASE.GAME_SELECT,
        `phase=${badPhase} must be coerced to GAME_SELECT`);
    });
  }

  // ── Safe phases stay as-is ──────────────────────────────────────────────────

  for (const safePhase of [PHASE.LOBBY, PHASE.GAME_SELECT, PHASE.CEREMONY]) {
    test(`safe phase: snapshot phase=${safePhase} stays as-is after hydrate`, async () => {
      const room = makeRoom(`SAFE_${safePhase.toUpperCase()}`);
      addPlayers(room, [{ name: "A" }, { name: "B" }, { name: "C" }]);
      room.phase = safePhase;
      room.boardIndex = 0;
      await saveSnapshot(room);

      const snap = await loadSnapshot();
      assert.ok(snap);
      const freshRoom = makeRoom(`SAFE_${safePhase.toUpperCase()}_fresh`);
      hydrateRoom(makeRm(freshRoom), snap);
      assert.equal(freshRoom.phase, safePhase, `phase=${safePhase} must stay as-is`);
    });
  }

  // ── BigInt safety: saved_at + night_id cast ::VARCHAR ──────────────────────

  test("saved_at::VARCHAR + night_id::VARCHAR — no BigInt throw on getRowObjects()", async () => {
    const room = makeRoom("BIGINT");
    addPlayers(room, [{ name: "BT1" }]);
    await saveSnapshot(room);

    let threw = false;
    let snap;
    try {
      snap = await loadSnapshot();
    } catch (e) {
      threw = true;
      assert.fail(`loadSnapshot threw: ${e.message}`);
    }
    assert.equal(threw, false, "loadSnapshot must not throw (no BigInt)");
    assert.ok(snap, "snap must be non-null");
    // savedAt must be a string (::VARCHAR cast worked).
    assert.equal(typeof snap.savedAt, "string", "savedAt must be a string (::VARCHAR cast)");
  });

  // ── Structural: no `await snapshots.` in GameManager.js ───────────────────

  test("structural: GameManager._setPhase has void snapshots.saveSnapshot(...).catch(()=>{}) (never awaited)", () => {
    const src = readFileSync(join(__dir, "../server/GameManager.js"), "utf8");
    // Must NOT have `await snapshots.` in the file.
    assert.ok(
      !src.includes("await snapshots."),
      "GameManager.js must never await a snapshots call — fire-and-forget only"
    );
    // Must have the void fire-and-forget pattern.
    assert.ok(
      src.includes("void snapshots.saveSnapshot("),
      "GameManager.js must use void snapshots.saveSnapshot(...) at _setPhase tail"
    );
    assert.ok(
      src.includes(".catch(() => {})"),
      "GameManager.js snapshot hook must have .catch(() => {})"
    );
  });

  // ── Structural: bumpSeqTo exported from Player.js ─────────────────────────

  test("structural: bumpSeqTo is exported from Player.js and works", () => {
    assert.equal(typeof bumpSeqTo, "function", "bumpSeqTo must be a function");
    // Calling it with a smaller value than current _seq must be a no-op.
    // We can only test the direction (bump up).  We add a fresh player, read its id
    // number, bump to +100, then add another — the new id must be > bump target.
    const tmpRoom = makeRoom("BUMPTEST");
    const pA = tmpRoom.addPlayer({ token: "t_bumpA", name: "BumpA" });
    const numA = parseInt(pA.id.replace(/^p/, ""), 10);
    bumpSeqTo(numA + 50); // bump _seq to numA+50
    const pB = tmpRoom.addPlayer({ token: "t_bumpB", name: "BumpB" });
    const numB = parseInt(pB.id.replace(/^p/, ""), 10);
    assert.ok(numB > numA + 50, `After bumpSeqTo(${numA + 50}), next id p${numB} must be > p${numA + 50}`);
  });

  // ── Regression: 878 game tests are not affected (snapshot hook is fire-and-forget) ──
  // (The game test suites run separately; this test just verifies that _setPhase
  // does NOT synchronously do anything that could affect the return value / phase.)

  test("regression proxy: _setPhase tail void hook does not throw synchronously", async () => {
    // Simulate the GameManager calling saveSnapshot fire-and-forget when DB is down.
    // The db module used here IS ready (integration block), so we test the normal path.
    // A cold-start (DB not ready) was already tested in the unit block above.
    const room = makeRoom("REGR");
    addPlayers(room, [{ name: "R1" }, { name: "R2" }, { name: "R3" }]);
    room.phase = PHASE.GAME_SELECT;

    let threw = false;
    try {
      // Exactly the pattern used at the _setPhase tail.
      void saveSnapshot(room).catch(() => {});
    } catch { threw = true; }
    assert.equal(threw, false, "void saveSnapshot().catch() at _setPhase tail must never throw");
  });
});
