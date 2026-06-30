// server/analytics.js — P2 night-analytics writer (append-only, fire-and-forget).
// All exports are async but CALLERS must use them as:
//   void analytics.startNight(room).catch(() => {})
// NEVER await these inside _setPhase or any ws handler — they must never block gameplay.
//
// tryDB() wraps every DB op:
//   • short-circuits (returns null) when !isDbReady()
//   • converts any synchronous throw inside fn() into a rejection (via Promise.resolve().then())
//     so it can never escape into a synchronous call stack
//   • the outer .catch(() => {}) on every callsite is belt-and-suspenders for any
//     hypothetical sync throw during arg-building (before tryDB is even called)
import { tryDB, DB } from "./db.js";

// The current night's UUID (VARCHAR, captured after INSERT via SELECT night_id::VARCHAR).
// Cleared by endNight(). Null between nights and if DB is not ready.
let _currentNightId = null;

/**
 * startNight — insert a nights row + night_players rows for all players.
 * Captures _currentNightId from DuckDB DEFAULT uuid() via SELECT AFTER the INSERT.
 * MUST cast UUID/TIMESTAMP columns ::VARCHAR to avoid the "Cannot serialize BigInt" error.
 *
 * @param {import('./Room.js').Room} room
 */
export async function startNight(room) {
  return tryDB(async () => {
    const code = room.code || "";
    // DuckDB DEFAULT uuid() assigns the PK automatically — we INSERT, then SELECT it back.
    // ALWAYS cast night_id::VARCHAR (UUID is stored as a 128-bit binary; getRowObjects()
    // cannot serialize it as a JS value without an explicit VARCHAR cast).
    await DB.conn().run(
      "INSERT INTO nights (room_code) VALUES ($code)",
      { code }
    );
    const r = await DB.conn().runAndReadAll(
      "SELECT night_id::VARCHAR AS night_id FROM nights WHERE room_code=$code ORDER BY started_at DESC LIMIT 1",
      { code }
    );
    const rows = r.getRowObjects();
    _currentNightId = rows[0]?.night_id ?? null;

    if (!_currentNightId) return null;

    // Insert a row per player (all slots, incl. in-grace disconnects).
    for (const p of room.allPlayers()) {
      await DB.conn().run(
        "INSERT INTO night_players (night_id, player_id, name, character, is_pablo, final_score) VALUES ($nid::UUID, $pid, $name, $char, $pablo, 0)",
        {
          nid: _currentNightId,
          pid: p.id,
          name: p.name,
          char: p.character || null,
          pablo: !!p.isPablo,
        }
      );
    }
    return _currentNightId;
  }, null);
}

/**
 * logGameResults — insert game_results rows (one per player) for a finished game.
 * Uses the `delta` field (per-game score earned this game) for `score`.
 * Placement = position in the standings array (1-indexed).
 *
 * @param {string} gameId       — GAME.* id
 * @param {number} boardIndex   — current room.boardIndex at call time
 * @param {Array}  standings    — ctx.scoreboard() result: [{id, score (cumulative), delta (per-game), ...}]
 */
export async function logGameResults(gameId, boardIndex, standings) {
  if (!_currentNightId) return null; // no active night (DB was down at startNight, or not started)
  return tryDB(async () => {
    const nid = _currentNightId;
    for (let i = 0; i < standings.length; i++) {
      const row = standings[i];
      await DB.conn().run(
        "INSERT INTO game_results (night_id, game, board_index, player_id, score, placement) VALUES ($nid::UUID, $game, $bi, $pid, $score, $place)",
        {
          nid,
          game: gameId,
          bi: boardIndex,
          pid: row.id,
          // `delta` = points earned THIS game (per-game score). Cumulative sits in `score`.
          // We log delta as the game_results.score so the table captures per-game performance.
          // If delta is absent or undefined (shouldn't happen with ctx.scoreboard()), fall back
          // to cumulative score and note: this would be cumulative, not per-game.
          score: row.delta ?? row.score ?? 0,
          place: i + 1, // standings are sorted score desc; 1 = winner of this game
        }
      );
    }
    return standings.length;
  }, null);
}

/**
 * logGameStats — persist per-game AWARD stat counters (one row per player per stat-key).
 * Persistence only (the live ceremony computes from in-memory accumulators); fire-and-forget.
 * @param {string} gameId
 * @param {Array<{id:string, stats:Object}>} statRows  — ctx.getStats() result
 */
export async function logGameStats(gameId, statRows) {
  if (!_currentNightId) return null;
  if (!Array.isArray(statRows) || !statRows.length) return 0;
  return tryDB(async () => {
    const nid = _currentNightId;
    let n = 0;
    for (const row of statRows) {
      if (!row || !row.stats) continue;
      for (const [stat, value] of Object.entries(row.stats)) {
        if (typeof value !== "number" || Number.isNaN(value)) continue;
        await DB.conn().run(
          "INSERT INTO game_stats (night_id, game, player_id, stat, value) VALUES ($nid::UUID, $game, $pid, $stat, $val)",
          { nid, game: gameId, pid: row.id, stat, val: value }
        );
        n++;
      }
    }
    return n;
  }, null);
}

/**
 * endNight — UPDATE the nights row with ended_at + winner, UPDATE night_players final_score.
 * Clears _currentNightId.
 *
 * @param {string|null} winnerId   — player id of the night winner (may be null)
 * @param {Array}       standings  — [{id, score (cumulative), ...}]
 */
export async function endNight(winnerId, standings) {
  if (!_currentNightId) return null;
  const nid = _currentNightId;
  _currentNightId = null; // clear immediately so any late logGameResults call is a no-op
  return tryDB(async () => {
    // UPDATE nights: set ended_at + winner
    await DB.conn().run(
      "UPDATE nights SET ended_at=now(), winner_player_id=$w WHERE night_id=$nid::UUID",
      { w: winnerId || null, nid }
    );
    // UPDATE each night_players row with the final cumulative score
    for (const row of standings) {
      await DB.conn().run(
        "UPDATE night_players SET final_score=$score WHERE night_id=$nid::UUID AND player_id=$pid",
        { score: row.score ?? 0, nid, pid: row.id }
      );
    }
    return nid;
  }, null);
}

/** Exposed for tests: current active night_id (or null). */
export function currentNightId() { return _currentNightId; }

/** Reset the in-memory night pointer (test teardown helper). */
export function _resetForTests() { _currentNightId = null; }
