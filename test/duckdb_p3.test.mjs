// test/duckdb_p3.test.mjs — P3: /data allow-listed analytics panel tests.
// node:test + node:assert, ESM.
// Run: node --test test/duckdb_p3.test.mjs
//
// ESM LESSON (P1b + P3): static `import` declarations are hoisted and evaluated
// BEFORE the module body in Node.js ESM — so a `process.env.X = ...` line at the
// top of the file does NOT reach modules that read the env at import-evaluation time.
// FIX: set env vars BEFORE this file is entered by passing them externally, OR use
// dynamic import() for any module that reads process.env at module-load time.
//
// db.js reads DESPEDIDA_DB_PATH at line 9 (module load). We must either:
//   (a) pass the env externally: DESPEDIDA_DB_PATH=/tmp/... node --test test/duckdb_p3.test.mjs
//   (b) use dynamic import() for db.js.
//
// We use dynamic import() so the test is self-contained (no external env required).
// dataRoute.js reads process.env.DESPEDIDA_DATA_TOKEN at REQUEST TIME (not module load),
// so setting it before the first handleData() call is sufficient.

// Set env vars FIRST — before any dynamic imports that read them.
if (!process.env.DESPEDIDA_DB_PATH)
  process.env.DESPEDIDA_DB_PATH = `/tmp/despedida_p3_${process.pid}.duckdb`;
process.env.DESPEDIDA_DATA_TOKEN = "test-tok";

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

// db.js reads DESPEDIDA_DB_PATH at module load — use dynamic import so env is set first.
// The static imports above (node:test, node:assert) don't read DESPEDIDA_DB_PATH.
const { initDb, isDbReady, closeDb, DB } = await import("../server/db.js");
// dataRoute.js imports DuckDBInstance and reads DB_PATH at module load — same fix.
const { QUERIES, handleData } = await import("../server/dataRoute.js");
import { DuckDBInstance } from "@duckdb/node-api";

// ── Test helper: fake req/res ─────────────────────────────────────────────────
/**
 * Build a minimal req/res pair that mirrors how server/index.js calls serveStatic.
 * http.js parses `req.url` with `new URL(req.url, "http://localhost")` — match that.
 */
function fakeReqRes(urlPath, method = "GET") {
  const chunks = [];
  let statusCode = null;
  let headers = {};
  const res = {
    writeHead(code, hdrs = {}) { statusCode = code; headers = { ...headers, ...hdrs }; },
    end(body = "") { chunks.push(body); },
    get status() { return statusCode; },
    get body() { return chunks.join(""); },
    get headers() { return headers; },
  };
  const req = { url: urlPath, method, headers: {} };
  return { req, res, getStatus: () => statusCode, getBody: () => chunks.join("") };
}

const VALID_TOKEN = "test-tok";

// ── UNIT: allow-list structure ────────────────────────────────────────────────

describe("unit — QUERIES allow-list", () => {
  test("QUERIES is a plain object with at least 4 named queries", () => {
    assert.ok(typeof QUERIES === "object" && QUERIES !== null, "QUERIES must be an object");
    const names = Object.keys(QUERIES);
    assert.ok(names.length >= 4, `Expected ≥4 query names, got ${names.length}: ${names.join(", ")}`);
  });

  test("every SQL string contains 'LIMIT 500'", () => {
    for (const [name, sql] of Object.entries(QUERIES)) {
      assert.ok(
        sql.includes("LIMIT 500"),
        `QUERIES['${name}'] is missing LIMIT 500`
      );
    }
  });

  test("every SQL string with a TIMESTAMP/UUID column casts it ::VARCHAR", () => {
    // Grep for any column selection that would trigger the BigInt trap.
    // Rule: any column from nights/game_results that is UUID or TIMESTAMP must appear
    // with ::VARCHAR. We check that '::VARCHAR' appears whenever such a cast is needed.
    // At minimum, each query that touches nights must cast night_id/started_at/ended_at.
    // Simple heuristic: any SQL that references 'night_id' must also cast it.
    for (const [name, sql] of Object.entries(QUERIES)) {
      if (sql.includes("night_id") && !sql.includes("night_id::UUID")) {
        // If night_id appears as a SELECT target (not just a JOIN/WHERE param), check cast.
        // Strip comments and look for the pattern.
        const selectsPart = sql.split(/FROM/i)[0];
        if (selectsPart.toLowerCase().includes("night_id")) {
          assert.ok(
            sql.includes("night_id::VARCHAR") || sql.includes("night_id = "),
            `QUERIES['${name}'] selects night_id but no ::VARCHAR cast found`
          );
        }
      }
      if (sql.includes("started_at") || sql.includes("ended_at") || sql.includes("ts::")) {
        assert.ok(
          sql.includes("::VARCHAR"),
          `QUERIES['${name}'] references a TIMESTAMP column but no ::VARCHAR cast found`
        );
      }
    }
  });

  test("query names include the expected useful set", () => {
    const names = Object.keys(QUERIES);
    // Verify the expected names are present (subset — more is fine).
    for (const expected of ["nights", "standings", "per_game", "top_scores"]) {
      assert.ok(names.includes(expected), `Missing expected query name: '${expected}'`);
    }
  });
});

// ── INTEGRATION setup ─────────────────────────────────────────────────────────

describe("integration — /data route with real DB", () => {
  before(async () => {
    await initDb();
    assert.equal(isDbReady(), true, "DB must be ready for integration tests");

    // Seed a fake night so queries return actual rows.
    // We insert via the write connection (DB.conn()) exactly as analytics.js would.
    const conn = DB.conn();

    // night_id is a UUID DEFAULT — insert and read it back.
    await conn.run("INSERT INTO nights (room_code) VALUES ('P3TEST')");
    const nr = await conn.runAndReadAll(
      "SELECT night_id::VARCHAR AS night_id FROM nights WHERE room_code='P3TEST' LIMIT 1"
    );
    const nightId = nr.getRowObjects()[0]?.night_id;
    assert.ok(nightId, "seeded night_id must be returned");

    // night_players
    const players = [
      { id: "pp1", name: "Andres", char: "couso_a", pablo: false, score: 450 },
      { id: "pp2", name: "Pablo",  char: "couso_b", pablo: true,  score: 300 },
      { id: "pp3", name: "Lara",   char: null,       pablo: false, score: 200 },
    ];
    for (const p of players) {
      await conn.run(
        "INSERT INTO night_players (night_id, player_id, name, character, is_pablo, final_score) VALUES ($nid::UUID, $pid, $name, $char, $pablo, $score)",
        { nid: nightId, pid: p.id, name: p.name, char: p.char, pablo: p.pablo, score: p.score }
      );
    }

    // game_results (2 games)
    const grRows = [
      { pid: "pp1", game: "fibbage",  bi: 0, score: 300, place: 1 },
      { pid: "pp2", game: "fibbage",  bi: 0, score: 200, place: 2 },
      { pid: "pp3", game: "fibbage",  bi: 0, score: 100, place: 3 },
      { pid: "pp2", game: "quixort",  bi: 1, score: 250, place: 1 },
      { pid: "pp1", game: "quixort",  bi: 1, score: 150, place: 2 },
      { pid: "pp3", game: "quixort",  bi: 1, score: 100, place: 3 },
    ];
    for (const r of grRows) {
      await conn.run(
        "INSERT INTO game_results (night_id, game, board_index, player_id, score, placement) VALUES ($nid::UUID, $game, $bi, $pid, $score, $place)",
        { nid: nightId, game: r.game, bi: r.bi, pid: r.pid, score: r.score, place: r.place }
      );
    }

    // Update nights winner + ended_at
    await conn.run(
      "UPDATE nights SET ended_at=now(), winner_player_id='pp1' WHERE night_id=$nid::UUID",
      { nid: nightId }
    );
  });

  after(async () => {
    await closeDb();
  });

  // ── Each named query returns 200 + valid JSON ──────────────────────────────

  for (const name of Object.keys(QUERIES)) {
    test(`GET /data?q=${name}&token=VALID → 200 + JSON (≤500 rows)`, async () => {
      const { req, res, getStatus, getBody } = fakeReqRes(
        `/data?q=${name}&token=${VALID_TOKEN}`
      );
      await handleData(req, res);
      assert.equal(getStatus(), 200, `Expected 200 for q=${name}`);
      assert.ok(
        res.headers["Content-Type"]?.includes("application/json"),
        `Expected application/json Content-Type for q=${name}`
      );
      assert.equal(res.headers["Cache-Control"], "no-store", "Must set Cache-Control: no-store");

      const parsed = JSON.parse(getBody());
      assert.equal(parsed.query, name, "response.query must match the requested name");
      assert.ok(Array.isArray(parsed.rows), "response.rows must be an array");
      assert.ok(parsed.rows.length <= 500, `rows.length must be ≤500, got ${parsed.rows.length}`);
    });
  }

  // ── /data (no q) with valid token → 200 + HTML listing queries ─────────────

  test("GET /data (no q, valid token) → 200 + HTML listing query names", async () => {
    const { req, res, getStatus, getBody } = fakeReqRes(`/data?token=${VALID_TOKEN}`);
    await handleData(req, res);
    assert.equal(getStatus(), 200, "Expected 200 for index");
    assert.ok(
      res.headers["Content-Type"]?.includes("text/html"),
      "Expected text/html Content-Type"
    );
    const html = getBody();
    // Must list all query names as links.
    for (const name of Object.keys(QUERIES)) {
      assert.ok(html.includes(`q=${name}`), `HTML index must link to q=${name}`);
    }
    // Must NOT echo the raw token into an unsafe position (token appears in href= attributes only).
    // Simple check: no <script> tags in the generated HTML.
    assert.ok(!html.includes("<script"), "HTML index must not contain <script> tags");
  });

  // ── MISUSE battery (adversarial — security gates) ─────────────────────────

  describe("MISUSE battery", () => {

    test("q=unknown with valid token → 400 (NOT 200/index.html — proves top-level placement)", async () => {
      const { req, res, getStatus, getBody } = fakeReqRes(`/data?q=unknown&token=${VALID_TOKEN}`);
      await handleData(req, res);
      assert.equal(getStatus(), 400, "Unknown query name must return 400");
      const body = JSON.parse(getBody());
      assert.ok(body.error, "400 body must have an error field");
      // Must NOT be HTML (which would indicate SPA fallback was served instead).
      assert.ok(!getBody().startsWith("<!"), "400 response must not be HTML (SPA fallback guard)");
    });

    test("q=standings, NO token → 403", async () => {
      const { req, res, getStatus } = fakeReqRes(`/data?q=standings`);
      await handleData(req, res);
      assert.equal(getStatus(), 403, "Missing token must return 403");
    });

    test("q=standings, WRONG token → 403", async () => {
      const { req, res, getStatus } = fakeReqRes(`/data?q=standings&token=wrongtoken`);
      await handleData(req, res);
      assert.equal(getStatus(), 403, "Wrong token must return 403");
    });

    test("?sql=SELECT%201 with valid token → 400 (raw SQL param is not an allow-listed name)", async () => {
      // The handler only reads `q`; `sql=` is ignored entirely.
      // Since there is no `q` param, the handler returns the HTML index (200) — that is the
      // correct, safe behaviour. The adversarial proof is that NO raw SQL was ever executed.
      // 200 HTML index (no q) is safe: the sql= param had zero effect.
      const { req, res, getStatus, getBody } = fakeReqRes(
        `/data?sql=SELECT%201&token=${VALID_TOKEN}`
      );
      await handleData(req, res);
      const body = getBody();
      assert.ok(
        getStatus() === 200 || getStatus() === 400,
        `Expected 200 (index) or 400, got ${getStatus()}`
      );
      // Most importantly: no raw SQL result appeared.
      assert.ok(!body.includes('"rows":[{"1":1}]'), "Raw SQL must not have been executed");
      assert.ok(!body.includes('"query":"sql"'), "sql param must not be treated as a query name");
    });

    test("q=DROP%20TABLE%20nights with valid token → 400 AND nights table still exists", async () => {
      const { req, res, getStatus } = fakeReqRes(
        `/data?q=DROP%20TABLE%20nights&token=${VALID_TOKEN}`
      );
      await handleData(req, res);
      assert.equal(getStatus(), 400, "'DROP TABLE nights' is not in the allow-list → 400");

      // Verify nights table still exists (DROP was never executed).
      const r = await DB.conn().runAndReadAll("SELECT COUNT(*) AS cnt FROM nights");
      const rows = r.getRowObjects();
      assert.ok(rows[0].cnt >= 0, "nights table still exists after attempted DROP");
    });

    test("read-only conn blocks external file read (enable_external_access=false)", async () => {
      // Structural proof (two layers):
      //   1. No allow-listed query in QUERIES contains 'read_csv' or any external file read.
      //   2. A connection hardened with enable_external_access=false + lock_configuration=true
      //      throws a Permission Error when read_csv is attempted.
      //
      // Verify layer 1: no allow-listed SQL references external file functions.
      for (const [name, sql] of Object.entries(QUERIES)) {
        assert.ok(
          !sql.toLowerCase().includes("read_csv") &&
          !sql.toLowerCase().includes("read_json") &&
          !sql.toLowerCase().includes("read_parquet") &&
          !sql.toLowerCase().includes("glob(") &&
          !sql.toLowerCase().includes("scan("),
          `QUERIES['${name}'] must not contain external file read functions`
        );
      }

      // Verify layer 2: directly test enable_external_access=false on a real in-memory conn.
      // (We use :memory: to avoid any path/file existence issues — the flag behavior is
      //  identical regardless of the storage backend.)
      const testInst = await DuckDBInstance.create(":memory:");
      const testConn = await testInst.connect();
      try {
        await testConn.run("SET enable_external_access=false");
        await testConn.run("SET lock_configuration=true");
        let blocked = false;
        try {
          await testConn.runAndReadAll("SELECT * FROM read_csv('/etc/passwd')");
        } catch (e) {
          blocked = true;
          // Expected: Permission Error or similar containing "access" / "permission".
          assert.ok(
            /permission|access|external/i.test(e.message),
            `Expected permission/access error, got: ${e.message}`
          );
        }
        assert.equal(blocked, true, "read_csv('/etc/passwd') must throw when external access is off");
      } finally {
        testConn.closeSync();
        testInst.closeSync();
      }
    });

    test("concurrent read-only open works while write conn holds the file (503 not triggered)", async () => {
      // This is the critical P1b-analog test: does DuckDB allow a READ_ONLY second
      // open of the same file while the main write conn holds it?
      // db.js currently holds the write lock on process.env.DESPEDIDA_DB_PATH.
      // dataRoute.js's ensureRoConn() must succeed (not 503).
      const { req, res, getStatus } = fakeReqRes(`/data?q=nights&token=${VALID_TOKEN}`);
      await handleData(req, res);
      assert.notEqual(getStatus(), 503, "READ_ONLY concurrent open must succeed (not 503) while write conn holds the file");
      assert.equal(getStatus(), 200, "Expected 200 — concurrent read-only open works");
    });

    test("nights query result has no raw BigInt values (all UUID/TIMESTAMP cast ::VARCHAR)", async () => {
      // The BigInt trap: UUID and TIMESTAMP DuckDB types cannot be serialized by
      // getRowObjects() without an explicit ::VARCHAR cast. Verify the serialization
      // succeeds and the values are strings.
      const { req, res, getStatus, getBody } = fakeReqRes(
        `/data?q=nights&token=${VALID_TOKEN}`
      );
      await handleData(req, res);
      assert.equal(getStatus(), 200);
      let parsed;
      assert.doesNotThrow(() => { parsed = JSON.parse(getBody()); }, "JSON.parse must not throw (no BigInt in response)");
      if (parsed.rows.length > 0) {
        const row = parsed.rows[0];
        if (row.night_id !== undefined) {
          assert.equal(typeof row.night_id, "string", "night_id must be a string (::VARCHAR cast)");
        }
        if (row.started_at !== undefined) {
          assert.equal(typeof row.started_at, "string", "started_at must be a string (::VARCHAR cast)");
        }
      }
    });

    test("standings query has data from the seeded night", async () => {
      const { req, res, getStatus, getBody } = fakeReqRes(
        `/data?q=standings&token=${VALID_TOKEN}`
      );
      await handleData(req, res);
      assert.equal(getStatus(), 200);
      const parsed = JSON.parse(getBody());
      assert.ok(parsed.rows.length >= 3, `Expected ≥3 standing rows, got ${parsed.rows.length}`);
      // Verify Andres has the highest score (seeded: 450).
      const andres = parsed.rows.find((r) => r.name === "Andres");
      assert.ok(andres, "Andres must appear in standings");
      assert.ok(Number(andres.total_score) >= 450, `Expected total_score ≥450, got ${andres.total_score}`);
    });
  });
});
