// server/db.js — DuckDB foundation layer (P1a).
// Singleton DB: initDb() on startup; tryDB() for all callers; closes cleanly on shutdown.
// Graceful degradation: any failure sets dbReady=false and never rethrows to the caller.
import { mkdirSync } from "node:fs";
import { DuckDBInstance } from "@duckdb/node-api";

const DB_PATH = "data/despedida.duckdb";

let _instance = null;
let _conn = null;
let dbReady = false;
let _signalsRegistered = false;

export async function initDb() {
  try {
    mkdirSync("data", { recursive: true });
    _instance = await DuckDBInstance.fromCache(DB_PATH);
    _conn = await _instance.connect();
    // Lock down: no external file access, no reconfiguration after this.
    await _conn.run("SET enable_external_access=false");
    await _conn.run("SET lock_configuration=true");
    // ── content ───────────────────────────────────────────────────────────────
    await _conn.run(
      "CREATE TABLE IF NOT EXISTS banks(game VARCHAR PRIMARY KEY, doc JSON, updated_at TIMESTAMP DEFAULT now())"
    );
    // ── analytics ─────────────────────────────────────────────────────────────
    await _conn.run(
      "CREATE TABLE IF NOT EXISTS nights(night_id UUID PRIMARY KEY DEFAULT uuid(), room_code VARCHAR, started_at TIMESTAMP DEFAULT now(), ended_at TIMESTAMP, winner_player_id VARCHAR)"
    );
    await _conn.run(
      "CREATE TABLE IF NOT EXISTS night_players(night_id UUID, player_id VARCHAR, name VARCHAR, character VARCHAR, is_pablo BOOLEAN, final_score INTEGER)"
    );
    await _conn.run(
      "CREATE TABLE IF NOT EXISTS game_results(night_id UUID, game VARCHAR, board_index INTEGER, player_id VARCHAR, score INTEGER, placement INTEGER, ts TIMESTAMP DEFAULT now())"
    );
    // ── snapshots ─────────────────────────────────────────────────────────────
    await _conn.run(
      "CREATE TABLE IF NOT EXISTS snapshots(night_id UUID, room_code VARCHAR, phase VARCHAR, board_index INTEGER, characters_locked BOOLEAN, night_winner_id VARCHAR, host_id VARCHAR, players JSON, saved_at TIMESTAMP DEFAULT now())"
    );
    dbReady = true;
    console.log("[db] ready →", DB_PATH);
  } catch (e) {
    console.error("[db] init failed, degrading to JSON:", e);
    dbReady = false;
    return; // never rethrow
  }

  // Register shutdown handlers once (guard against double-init in tests).
  if (!_signalsRegistered) {
    _signalsRegistered = true;
    const shutdown = async () => { await closeDb(); process.exit(0); };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  }
}

/** True once initDb() has succeeded. */
export function isDbReady() { return dbReady; }

/** Raw connection accessor (null until initDb succeeds). */
export const DB = { conn: () => _conn };

/**
 * Graceful-degradation wrapper.
 * Returns `fallback` if DB not ready, or if fn() throws (sync OR async).
 * The Promise.resolve().then(() => fn()) is load-bearing: it converts a
 * synchronous throw from fn into a rejection, so it can never escape into
 * a synchronous call stack.
 */
export async function tryDB(fn, fallback) {
  if (!dbReady) return fallback;
  return Promise.resolve()
    .then(() => fn())
    .catch((e) => { console.error("[db] op failed:", e); return fallback; });
}

/**
 * Upsert a raw JSON string into the banks table.
 * Called by scripts/seed-banks.mjs and any future content refresh.
 * NOTE: this is a RAW write (not wrapped in tryDB) — it throws if `_conn` is null
 * (DB not ready). That's intentional for the standalone seed CLI (fail loud). Any
 * SERVER-context caller (P2/P4) must wrap their DB writes in tryDB(...) themselves,
 * e.g. `void tryDB(() => DB.conn().run(sql, params), null).catch(()=>{})`.
 */
export async function upsertBank(game, docString) {
  await _conn.run(
    "INSERT INTO banks (game, doc) VALUES ($g, $d) ON CONFLICT (game) DO UPDATE SET doc=excluded.doc, updated_at=now()",
    { g: game, d: docString }
  );
}

/** Flush WAL + close. Safe to call even if initDb never succeeded. */
export async function closeDb() {
  try {
    _conn?.closeSync?.();
    _instance?.closeSync?.();
  } catch { /* ignore */ }
}
