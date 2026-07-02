// server/snapshots.js — P4 night-level crash-recovery snapshots.
// saveSnapshot is fire-and-forget (tryDB wrapper) — called from _setPhase tail;
// NEVER awaited inside the event loop. loadSnapshot / hydrateRoom are boot-only
// (await is fine — no client is connected yet).
//
// CALLER PATTERN (GameManager._setPhase):
//   void snapshots.saveSnapshot(room).catch(() => {})
//
// NIGHT-LEVEL ONLY: on crash, we coerce GAME/INTRO/TUTORIAL/SCOREBOARD/PORTAL/GAME_LOBBY
// → GAME_SELECT (a mid-GAME crash resumes to the board, not the half-played round).
// LOBBY / GAME_SELECT / CEREMONY can stay as-is.
import { tryDB, DB } from "./db.js";
import { PHASE, PLAYER_COLORS } from "../src/shared/protocol.js";
import { characterById, characterColor } from "../src/shared/characters.js";
import { bumpSeqTo } from "./Player.js";

// Phases safe to restore AS-IS (for reference): LOBBY, GAME_SELECT, CEREMONY.
// (CEREMONY re-renders from the restored _nightWinnerId.) Everything else is
// coerced below.

// Mid-game phases that must be coerced to GAME_SELECT (the game module is null on reboot;
// GameManager.onIntent early-returns when _module is null, so resuming INTO GAME does nothing).
const COERCE_TO_GAME_SELECT = new Set([
  PHASE.GAME, PHASE.INTRO, PHASE.TUTORIAL, PHASE.SCOREBOARD, PHASE.PORTAL, PHASE.GAME_LOBBY,
]);

/** Player fields to persist (excludes transport state: socketId, graceTimer, connected,
 *  currentPrompt, _lastPhraseAt, _lastNavAt, lastSeen). */
function playerToPersist(p) {
  return {
    id: p.id,
    token: p.token,
    name: p.name,
    joinIndex: p.joinIndex,
    score: p.score,
    coins: p.coins,
    isPablo: p.isPablo,
    character: p.character || null,
    spectator: p.spectator,
    isBot: p.isBot,
  };
}

/**
 * serializeRoom — build a plain snapshot object from a live Room.
 * Pure data extraction; does NOT touch the DB.
 *
 * @param {import('./Room.js').Room} room
 * @returns {{ code, phase, game, boardIndex, charactersLocked, _nightWinnerId, players }}
 */
export function serializeRoom(room) {
  return {
    code: room.code,
    phase: room.phase,
    game: room.game || null,
    boardIndex: room.boardIndex,
    charactersLocked: !!room.charactersLocked,
    _nightWinnerId: room._nightWinnerId || null,
    players: room.allPlayers().map(playerToPersist),
  };
}

/**
 * saveSnapshot — fire-and-forget snapshot on each phase transition.
 * Returns null when DB is not ready (graceful degradation).
 * NEVER rethrows — the caller wraps it: void saveSnapshot(room).catch(() => {})
 *
 * Only the most-recent snapshot per room_code is kept (previous rows are deleted first).
 *
 * @param {import('./Room.js').Room} room
 * @returns {Promise<null>}
 */
export async function saveSnapshot(room) {
  return tryDB(async () => {
    const snap = serializeRoom(room);
    // Keep only the most-recent snapshot (one row per room_code).
    await DB.conn().run(
      "DELETE FROM snapshots WHERE room_code=$code",
      { code: snap.code }
    );
    await DB.conn().run(
      `INSERT INTO snapshots
         (room_code, phase, board_index, characters_locked, night_winner_id, host_id, players)
       VALUES ($code, $phase, $bi, $locked, $winner, $host, $players)`,
      {
        code: snap.code,
        phase: snap.phase,
        bi: snap.boardIndex,
        locked: snap.charactersLocked,
        winner: snap._nightWinnerId || null,
        host: room.hostId || null,
        players: JSON.stringify(snap.players),
      }
    );
    return null;
  }, null);
}

/**
 * loadSnapshot — called at boot (before any client connects).
 * Returns the most-recent snapshot (plain object) or null if none / too old.
 * Snapshots older than 18 hours are considered stale (more than one party night).
 *
 * Casts saved_at::VARCHAR + night_id::VARCHAR to avoid BigInt serialization errors.
 *
 * @returns {Promise<object|null>}
 */
export async function loadSnapshot() {
  return tryDB(async () => {
    const r = await DB.conn().runAndReadAll(
      `SELECT
         room_code,
         phase,
         board_index,
         characters_locked,
         night_winner_id,
         host_id,
         players,
         saved_at::VARCHAR AS saved_at,
         COALESCE(night_id::VARCHAR, '') AS night_id
       FROM snapshots
       ORDER BY saved_at DESC
       LIMIT 1`
    );
    const rows = r.getRowObjects();
    if (!rows.length) return null;
    const row = rows[0];

    // Reject snapshots older than 18 hours.
    const savedAt = new Date(row.saved_at);
    const ageMs = Date.now() - savedAt.getTime();
    const MAX_AGE_MS = 18 * 60 * 60 * 1000;
    if (isNaN(savedAt.getTime()) || ageMs > MAX_AGE_MS) return null;

    let players = [];
    try { players = JSON.parse(row.players || "[]"); } catch { players = []; }

    return {
      code: row.room_code,
      phase: row.phase,
      boardIndex: typeof row.board_index === "number" ? row.board_index : 0,
      charactersLocked: !!row.characters_locked,
      _nightWinnerId: row.night_winner_id || null,
      hostId: row.host_id || null,
      players,
      savedAt: row.saved_at,
      ageMs, // ms since the snapshot was written (drives the auto-resume decision)
    };
  }, null);
}

// A snapshot is "fresh" — i.e. the server was restarted MID-PARTY — if it was saved
// within this window. Fresh => auto-resume silently; older => start fresh (broken-room).
export const FRESH_RESUME_MS = 30 * 60 * 1000; // 30 minutes
export function isFreshSnapshot(snap) {
  return !!snap && typeof snap.ageMs === "number" && snap.ageMs < FRESH_RESUME_MS;
}

/**
 * hydrateRoom — apply a loaded snapshot to a fresh Room (boot-only, synchronous).
 *
 * CRITICAL mechanics (verified anchors):
 * 1. Players are injected with ORIGINAL ids via room.players.set(id, obj) directly
 *    — NOT room.addPlayer() (which calls new Player() and increments _seq).
 * 2. bumpSeqTo(maxNumericId) ensures post-resume joiners don't collide.
 * 3. room._joinSeq is restored to max(joinIndex)+1.
 * 4. Phase coercion: GAME/INTRO/TUTORIAL/SCOREBOARD/PORTAL/GAME_LOBBY → GAME_SELECT.
 * 5. connected = false on all hydrated players (sockets reconnect via token later).
 *
 * @param {import('./RoomManager.js').RoomManager} rm
 * @param {object} snap  — as returned by loadSnapshot()
 */
export function hydrateRoom(rm, snap) {
  const room = rm.room;

  // ── Room scalars ─────────────────────────────────────────────────────────────
  if (snap.code) {
    room.code = snap.code;
    room._qr = null;
  }
  room.boardIndex = snap.boardIndex || 0;
  room.charactersLocked = !!snap.charactersLocked;
  room._nightWinnerId = snap._nightWinnerId || null;

  // Phase coercion: mid-game crashes must not resume INTO the game.
  let phase = snap.phase || PHASE.LOBBY;
  if (COERCE_TO_GAME_SELECT.has(phase)) phase = PHASE.GAME_SELECT;
  room.phase = phase;
  room.game = null; // game module is never live on boot; board pick restarts it

  // ── Player injection ─────────────────────────────────────────────────────────
  // Bypass addPlayer() entirely — inject plain Player-shaped objects with ORIGINAL ids.
  room.players.clear();
  let maxJoinIndex = -1;
  let maxNumericId = 0;

  for (const p of (snap.players || [])) {
    // Parse numeric suffix from ids like "p3" → 3 to bump _seq correctly.
    const numericPart = parseInt(String(p.id || "").replace(/^p/, ""), 10);
    if (!isNaN(numericPart) && numericPart > maxNumericId) maxNumericId = numericPart;
    if (typeof p.joinIndex === "number" && p.joinIndex > maxJoinIndex) maxJoinIndex = p.joinIndex;

    const color = PLAYER_COLORS[p.joinIndex % PLAYER_COLORS.length];

    // Build a plain Player-shaped object.  All of Room.js's public APIs (roster(),
    // allPlayers(), findByToken(), pablo(), etc.) work on the Map values via duck-typing
    // as long as the fields and toRoster() are present.
    const obj = {
      id: p.id,
      token: p.token,
      name: p.name,
      joinIndex: p.joinIndex,
      color,
      score: p.score || 0,
      coins: p.coins || 0,
      connected: false,          // always false on hydrate — reconnect via token later
      isPablo: !!p.isPablo,
      character: p.character || null,
      spectator: !!p.spectator,
      socketId: null,
      graceTimer: null,
      currentPrompt: null,
      lastSeen: Date.now(),
      isBot: !!p.isBot,

      get displayColor() {
        return this.character ? characterColor(this.character) : this.color;
      },

      toRoster() {
        const ch = this.character ? characterById(this.character) : null;
        return {
          id: this.id,
          name: this.name,
          color: this.displayColor,
          score: this.score,
          coins: this.coins,
          connected: this.connected,
          isPablo: this.isPablo,
          spectator: this.spectator,
          isBot: this.isBot,
          character: this.character,
          characterName: ch ? ch.name : null,
          sprite: ch ? ch.sprite : null,
          sheet: ch ? ch.sheet : null,
          tint: ch ? ch.tint : null,
        };
      },
    };

    room.players.set(p.id, obj);
  }

  // Restore _joinSeq so the next addPlayer() picks the correct joinIndex.
  room._joinSeq = maxJoinIndex + 1;
  room.ensurePablo?.();

  // Bump the Player module's _seq floor so fresh joiners after resume don't collide.
  bumpSeqTo(maxNumericId);
}
