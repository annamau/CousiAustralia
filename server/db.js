// server/db.js — DuckDB foundation layer (P1a).
// Singleton DB: initDb() on startup; tryDB() for all callers; closes cleanly on shutdown.
// Graceful degradation: any failure sets dbReady=false and never rethrows to the caller.
import { mkdirSync } from "node:fs";
import { DuckDBInstance } from "@duckdb/node-api";

// Default to the party DB; tests can point at an isolated file via DESPEDIDA_DB_PATH
// so concurrent test files don't share one DuckDB singleton. Production leaves it unset.
const DB_PATH = process.env.DESPEDIDA_DB_PATH || "data/despedida.duckdb";
const DB_DIR = DB_PATH.includes("/") ? DB_PATH.slice(0, DB_PATH.lastIndexOf("/")) : ".";

let _instance = null;
let _conn = null;
let dbReady = false;
let _signalsRegistered = false;
let _initInFlight = null; // shared promise so concurrent initDb() calls don't race the open

export async function initDb() {
  if (dbReady && _conn) return;        // idempotent: already initialized
  if (_initInFlight) return _initInFlight; // a concurrent init is already running → await it
  _initInFlight = _doInit();
  try { await _initInFlight; } finally { _initInFlight = null; }
}

async function _doInit() {
  try {
    mkdirSync(DB_DIR, { recursive: true });
    _instance = await DuckDBInstance.fromCache(DB_PATH);
    _conn = await _instance.connect();
    // Lock down: no external file access, no reconfiguration after this. These are
    // wrapped because lock_configuration is GLOBAL to the DuckDB instance — a second
    // connect() on the same cached instance (e.g. a re-init) would throw "Cannot
    // change configuration: it is locked". That's the DESIRED end-state, so a lock
    // error here is non-fatal (the instance is already hardened).
    try {
      await _conn.run("SET enable_external_access=false");
      await _conn.run("SET lock_configuration=true");
    } catch (e) {
      if (!/lock/i.test(String(e?.message))) throw e; // re-throw anything that isn't the lock
    }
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
    // ── game_stats ────────────────────────────────────────────────────────────
    // Per-game AWARD stat counters (one row per player per stat-key per game) —
    // powers the night-end ceremony awards. Persistence only; the live ceremony
    // computes from in-memory accumulators so awards survive a DB outage.
    await _conn.run(
      "CREATE TABLE IF NOT EXISTS game_stats(night_id UUID, game VARCHAR, player_id VARCHAR, stat VARCHAR, value DOUBLE, ts TIMESTAMP DEFAULT now())"
    );
    // ── snapshots ─────────────────────────────────────────────────────────────
    await _conn.run(
      "CREATE TABLE IF NOT EXISTS snapshots(night_id UUID, room_code VARCHAR, phase VARCHAR, board_index INTEGER, characters_locked BOOLEAN, night_winner_id VARCHAR, host_id VARCHAR, players JSON, saved_at TIMESTAMP DEFAULT now())"
    );
    // ── used_content ──────────────────────────────────────────────────────────
    // One row per content-bank item ever dealt to players, so a replay of the same
    // game (same night or a different one — this persists across restarts) skips
    // items already shown instead of re-shuffling the same small pool. `pool`
    // distinguishes sub-pools within one game (e.g. bracketeering's prompts vs.
    // blind vs. triple_blind sets; quixort's scored-only pool, practice exempt).
    // Cleared wholesale by contentHistory.resetNight() on the host's NEW_NIGHT.
    await _conn.run(
      "CREATE TABLE IF NOT EXISTS used_content(game VARCHAR, pool VARCHAR, item_id VARCHAR, used_at TIMESTAMP DEFAULT now(), PRIMARY KEY (game, pool, item_id))"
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
  // Flip the readiness flag so callers (isDbReady / tryDB) correctly treat the DB as
  // unavailable after close — otherwise tryDB would still attempt the dead connection.
  dbReady = false;
}
