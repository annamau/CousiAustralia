// context.js — builds the per-game `ctx` object per SERVER_PHONE_SPEC §5.3.
// The game module's ONLY door to the world. Imported by GameManager.
import {
  S2C, PHASE, SCREEN,
} from "../src/shared/protocol.js";
import {
  toPlayer, broadcast, broadcastRoster, toTV, cue as sendCue,
} from "./send.js";
import { bankFor, resolveTokens as resolveTokensFn } from "./content.js";
import { msg } from "../src/shared/protocol.js";
import {
  deadlinePayload,
  expectedSubmitters as expectedSubmittersFn,
  maybeAdvanceWhen,
} from "./countdown.js";

// ── helpers ──────────────────────────────────────────────────────────────────

/** Debounce a fn: collapses multiple calls within one tick into one. */
function debounce(fn) {
  let pending = false;
  return (...args) => {
    if (pending) return;
    pending = true;
    setImmediate(() => { pending = false; fn(...args); });
  };
}

/**
 * @param {import('./RoomManager.js').RoomManager} rm
 * @param {string} gameId   – a GAME.* value
 * @param {object} gameManager  – the GameManager instance (for endGame / toScoreboard)
 * @returns ctx
 */
export function makeContext(rm, gameId, gameManager) {
  // Track all timers so we can clear them on teardown
  const _timers = new Set();
  let _torn = false;

  // Score deltas accumulated this game (for scoreboard display)
  const _deltas = new Map(); // playerId -> cumulative delta this game

  // Harvested callbacks from this game session
  const _callbacks = [];

  // Debounced roster rebroadcast (called after addScore / addCoins)
  const _rebroadcastRoster = debounce(() => broadcastRoster(rm));

  // ── timing helpers ────────────────────────────────────────────────────────

  function after(seconds, fn) {
    if (_torn) return { cancel() {} };
    const h = setTimeout(() => {
      _timers.delete(h);
      if (!_torn) fn();
    }, Math.round(seconds * 1000));
    _timers.add(h);
    // return a cancelable handle (a game can cancel a pending timer on early-advance).
    return { cancel() { clearTimeout(h); _timers.delete(h); } };
  }

  function every(seconds, fn) {
    if (_torn) return { clear() {} };
    const h = setInterval(() => {
      if (!_torn) fn();
    }, Math.round(seconds * 1000));
    _timers.add(h);
    return {
      clear() {
        clearInterval(h);
        _timers.delete(h);
      },
    };
  }

  function now() {
    return Date.now() / 1000;
  }

  // ── teardown (called by GameManager) ─────────────────────────────────────

  function teardown() {
    _torn = true;
    for (const h of _timers) {
      clearTimeout(h);
      clearInterval(h);
    }
    _timers.clear();
  }

  // ── roster / players ──────────────────────────────────────────────────────

  function players() {
    return rm.room.connectedPlayers();
  }

  function allPlayers() {
    return rm.room.allPlayers();
  }

  function player(id) {
    return rm.room.player(id);
  }

  function pablo() {
    return rm.room.pablo();
  }

  function isPablo(id) {
    const p = rm.room.pablo();
    return p ? p.id === id : false;
  }

  // ── phase / sub-state ─────────────────────────────────────────────────────

  function setSubState(label) {
    // P5 STALL FIX (2nd half): restore the AUTHORITATIVE room phase to GAME.
    // A game module calls setSubState() at the start of every active sub-state
    // (write/vote/reveal/sort/fill/answer/twist/…). It has always BROADCAST
    // {phase: GAME, …} to clients — but it never wrote rm.room.phase, which is only
    // mutated by GameManager._setPhase. After a BETWEEN-round scoreboard,
    // _toScoreboard() leaves rm.room.phase === SCOREBOARD; when the next round resumes
    // via setSubState() the field stayed SCOREBOARD, so GameManager.onIntent's
    // `if (rm.room.phase !== PHASE.GAME) return` DROPPED every player intent for the
    // whole next round — the second half of the multi-round stall. Writing the field
    // here makes the server's authoritative phase agree with what setSubState already
    // tells clients, so round 2+ accept input. (init→_startGame still sets GAME for
    // round 1; this only matters when a round resumes after a partial scoreboard.)
    rm.room.phase = PHASE.GAME;
    broadcast(rm, S2C.PHASE, { phase: PHASE.GAME, game: gameId, state: label });
  }

  function broadcastPhaseCtx(state) {
    broadcast(rm, S2C.PHASE, { phase: rm.room.phase, game: gameId, state });
  }

  function toScoreboard(payload = {}) {
    gameManager._toScoreboard(payload);
  }

  function endGame(results = {}) {
    gameManager._endGame(results);
  }

  // ── messaging ─────────────────────────────────────────────────────────────

  function promptPlayer(playerId, screen, data) {
    const p = rm.room.player(playerId);
    if (!p) return;
    // Store so RESUME can re-push
    p.currentPrompt = { screen, data };
    toPlayer(rm, playerId, S2C.PROMPT, { screen, data });
  }

  function promptAll(screenFn) {
    for (const p of players()) {
      const result = screenFn(p);
      if (result) promptPlayer(p.id, result.screen, result.data);
    }
  }

  // Re-push the WAIT screen with a fresh {count,total} readiness to EVERY player who is
  // currently waiting — so the phone's "X/Y listos" counter climbs live as others submit.
  // Preserves each player's existing WAIT message; only merges in the counts. No-op for
  // players who aren't on a WAIT screen (e.g. the one still answering).
  function updateWaiting(count, total) {
    for (const p of players()) {
      const cur = p.currentPrompt;
      if (!cur || cur.screen !== SCREEN.WAIT) continue;
      promptPlayer(p.id, SCREEN.WAIT, { ...cur.data, count, total });
    }
  }

  function tv(scene, data) {
    toTV(rm, scene, data);
  }

  function cue(cueName, args = {}) {
    sendCue(rm, cueName, args);
  }

  // ── scoring ───────────────────────────────────────────────────────────────

  function addScore(playerId, delta) {
    const p = rm.room.player(playerId);
    if (!p) return;
    p.score += delta;
    _deltas.set(playerId, (_deltas.get(playerId) || 0) + delta);
    _rebroadcastRoster();
  }

  function setScore(playerId, value) {
    const p = rm.room.player(playerId);
    if (!p) return;
    p.score = value;
    _rebroadcastRoster();
  }

  function addCoins(playerId, delta) {
    const p = rm.room.player(playerId);
    if (!p) return;
    p.coins = (p.coins || 0) + delta;
    _rebroadcastRoster();
  }

  function getCoins(playerId) {
    const p = rm.room.player(playerId);
    return p ? (p.coins || 0) : 0;
  }

  function scoreboard() {
    // Sorted by score desc, then joinIndex asc for ties
    return [...rm.room.allPlayers()]
      .sort((a, b) => b.score - a.score || a.joinIndex - b.joinIndex)
      .map((p) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        color: p.color,
        isPablo: p.isPablo,
        delta: _deltas.get(p.id) || 0,
      }));
  }

  // ── content & config ─────────────────────────────────────────────────────

  function bank() {
    return bankFor(gameId);
  }

  function resolveTokens(str) {
    return resolveTokensFn(str);
  }

  // ── countdown contract ────────────────────────────────────────────────────
  // The contract lives in ./countdown.js (one auditable place, dependency-free).
  // `deadlinePayload` and `maybeAdvanceWhen` are imported as-is; expectedSubmitters
  // is bound to this room.

  /** Connected, non-spectator players expected to submit this phase. */
  function expectedSubmitters() {
    return expectedSubmittersFn(rm.room);
  }

  const _bank = bankFor(gameId);
  const config = _bank?.config || {};

  // ── callbacks / roast wiring ──────────────────────────────────────────────

  function flagCallback(text, meta = {}) {
    _callbacks.push({ text, meta, game: gameId, ts: Date.now() });
    rm.room.callbacks.push({ text, meta, game: gameId, ts: Date.now() });
  }

  function callbacks() {
    return [...rm.room.callbacks];
  }

  // ── exposed ctx ──────────────────────────────────────────────────────────

  return {
    // players
    players,
    allPlayers,
    player,
    pablo,
    isPablo,
    // phase
    setSubState,
    toScoreboard,
    endGame,
    broadcastPhase: broadcastPhaseCtx,
    // messaging
    promptPlayer,
    promptAll,
    updateWaiting,
    tv,
    cue,
    // scoring
    addScore,
    setScore,
    addCoins,
    getCoins,
    scoreboard,
    // content
    bank,
    resolveTokens,
    config,
    // countdown contract
    deadlinePayload,
    expectedSubmitters,
    maybeAdvanceWhen,
    // callbacks
    flagCallback,
    callbacks,
    // timers
    after,
    every,
    now,
    // internal — called by GameManager only
    _teardown: teardown,
  };
}
