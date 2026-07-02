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
  deadlinePayload as deadlinePayloadFn,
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
  // Track all timers so we can clear them on teardown.
  // Each entry maps a live handle → its metadata so PAUSE can freeze it and
  // RESUME can re-arm it with the REMAINING time:
  //   { fn, type:"timeout"|"interval", endAt, intervalMs }
  //   endAt        – absolute epoch-ms the timer is due to fire (for a timeout) /
  //                  next due to tick (for an interval). Used to compute remaining.
  //   intervalMs   – the original period, so a frozen interval re-arms as an interval.
  const _timers = new Map();
  let _torn = false;

  // ── pause/resume state (PAUSE.* host action freezes a running round) ─────────
  let _paused = false;             // true while the host's Escape menu is open
  let _pausedAt = 0;               // epoch-ms the freeze began
  let _pausedDurationMs = 0;       // CUMULATIVE ms this game has spent paused
  let _frozen = [];                // timers captured at pause (re-armed on resume)
  // The last TV payload the game pushed — re-emitted on resume (with its deadline
  // shifted forward) so the TV countdown jumps back to the correct remaining value.
  let _lastTv = null;              // { scene, data }

  // Score deltas accumulated this game (for scoreboard display)
  const _deltas = new Map(); // playerId -> cumulative delta this game

  // Per-game AWARD stats accumulated this game (for the night-end ceremony awards).
  // playerId -> { statKey: number }. Written via ctx.recordStat(); harvested at endGame.
  const _stats = new Map();

  // Harvested callbacks from this game session
  const _callbacks = [];

  // Debounced roster rebroadcast (called after addScore / addCoins)
  const _rebroadcastRoster = debounce(() => broadcastRoster(rm));

  // ── timing helpers ────────────────────────────────────────────────────────

  // Arm a one-shot timer for `ms` from now. Shared by after() and the resume
  // re-arm path so frozen timeouts come back identical (delete self + guard _torn).
  function _armTimeout(ms, fn) {
    const delay = Math.max(0, Math.round(ms));
    const h = setTimeout(() => {
      _timers.delete(h);
      if (!_torn) fn();
    }, delay);
    _timers.set(h, { fn, type: "timeout", endAt: Date.now() + delay, intervalMs: 0 });
    return h;
  }

  // Arm a repeating timer every `ms`. Shared by every() and the resume re-arm path.
  function _armInterval(ms, fn) {
    const period = Math.max(0, Math.round(ms));
    const h = setInterval(() => {
      // roll the recorded due-time forward each tick so a freeze mid-period
      // captures the remaining slice, not a full period.
      const m = _timers.get(h);
      if (m) m.endAt = Date.now() + period;
      if (!_torn) fn();
    }, period);
    _timers.set(h, { fn, type: "interval", endAt: Date.now() + period, intervalMs: period });
    return h;
  }

  function after(seconds, fn) {
    if (_torn) return { cancel() {} };
    // While PAUSED, arm-FROZEN: park the timer in the frozen list so RESUME
    // re-arms it with its full duration. (It used to return a no-op — but a
    // phase CAN advance during pause via close-early player submits, since only
    // the TV shows the Esc menu; the new phase's backstop timer was then never
    // armed, and after resume that phase could hang forever if anyone stalled.)
    if (_paused) {
      const m = { fn, type: "timeout", remaining: seconds * 1000, intervalMs: 0 };
      _frozen.push(m);
      return { cancel() { const i = _frozen.indexOf(m); if (i >= 0) _frozen.splice(i, 1); } };
    }
    const h = _armTimeout(seconds * 1000, fn);
    // return a cancelable handle (a game can cancel a pending timer on early-advance).
    return { cancel() { clearTimeout(h); _timers.delete(h); } };
  }

  function every(seconds, fn) {
    if (_torn) return { clear() {} };
    if (_paused) return { clear() {} };
    const h = _armInterval(seconds * 1000, fn);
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

  // ── pause / resume (HOST.PAUSE / HOST.RESUME) ─────────────────────────────
  // Freeze every live ctx timer so a round's countdown does NOT run out behind
  // the Escape menu; re-arm with the REMAINING time on resume. Both are safe
  // no-ops when called redundantly (double-pause / resume-while-running).

  function pauseTimers() {
    if (_torn || _paused) return;       // double-pause guard / dead ctx
    _paused = true;
    _pausedAt = Date.now();
    // Capture each live timer's remaining ms, then stop it. We re-arm on resume.
    const frozen = [];
    for (const [h, m] of _timers) {
      const remaining = Math.max(0, m.endAt - _pausedAt);
      frozen.push({ ...m, remaining });
      clearTimeout(h);   // a handle is only ever a timeout OR an interval; the
      clearInterval(h);  // wrong-type clear on a Node handle is a harmless no-op.
    }
    _timers.clear();
    _frozen = frozen;
  }

  function resumeTimers() {
    if (_torn || !_paused) return;      // resume-while-running guard
    const pausedMs = Date.now() - _pausedAt;
    _pausedDurationMs += pausedMs;
    _paused = false;
    // Re-arm every frozen timer with the time it had LEFT at the moment of pause.
    for (const m of _frozen) {
      if (m.type === "interval") {
        // re-arm as a one-shot for the remaining slice, then hand back to the
        // normal interval cadence so the period stays correct afterwards.
        if (m.remaining <= 0 || m.remaining >= m.intervalMs) {
          _armInterval(m.intervalMs, m.fn);
        } else {
          _armTimeout(m.remaining, () => {
            if (_torn || _paused) return;
            m.fn();
            if (!_torn && !_paused) _armInterval(m.intervalMs, m.fn);
          });
        }
      } else {
        _armTimeout(m.remaining, m.fn);
      }
    }
    _frozen = [];
    // Re-sync the TV countdown: re-push the game's last TV payload with its
    // absolute deadline shifted forward by THIS pause's duration. The TV's
    // onTV(sub-state) re-renders and re-syncs its countdown to the fresh
    // deadlineTs, so the clock resumes from exactly where it froze.
    if (_lastTv) {
      const data = _shiftDeadlines(_lastTv.data, pausedMs);
      toTV(rm, _lastTv.scene, data);
    }
  }

  // Return a shallow copy of a TV payload with its countdown deadline pushed
  // forward by `deltaMs`. The `deadlineTs` key is the load-bearing one the TV
  // countdown reads (see countdown.js); `seconds` is recomputed to match. No-op
  // for payloads that carry no deadline.
  function _shiftDeadlines(data, deltaMs) {
    if (!data || typeof data !== "object" || !Number.isFinite(data.deadlineTs)) return data;
    const deadlineTs = data.deadlineTs + deltaMs;
    return {
      ...data,
      deadlineTs,
      seconds: Math.max(0, Math.round((deadlineTs - Date.now()) / 1000)),
    };
  }

  // ── teardown (called by GameManager) ─────────────────────────────────────

  function teardown() {
    _torn = true;
    for (const h of _timers.keys()) {
      clearTimeout(h);
      clearInterval(h);
    }
    _timers.clear();
    _frozen = [];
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
    // Remember the latest push so resumeTimers() can re-emit it with a shifted
    // deadline to re-sync the TV countdown after an Escape-menu freeze.
    _lastTv = { scene, data };
    toTV(rm, scene, data);
  }

  function repushTV() {
    if (_lastTv) toTV(rm, _lastTv.scene, _lastTv.data);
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

  /**
   * Record an AWARD stat for a player this game (feeds the night-end ceremony awards).
   * mode: "add" (accumulate, default) | "max" (keep the largest) | "min" (keep the
   * smallest). Stats are keyed per stat name; harvested by getStats() at endGame.
   * Pure bookkeeping — never touches score/roster. No-op for unknown players.
   * @param {string} playerId
   * @param {string} key       short stat field name (e.g. "lieFools", "twistVotes")
   * @param {number} value     amount to add / candidate for min|max
   * @param {"add"|"max"|"min"} [mode="add"]
   */
  function recordStat(playerId, key, value = 1, mode = "add") {
    if (!playerId || !key || typeof value !== "number" || Number.isNaN(value)) return;
    let row = _stats.get(playerId);
    if (!row) { row = {}; _stats.set(playerId, row); }
    const cur = row[key];
    if (mode === "max") row[key] = cur === undefined ? value : Math.max(cur, value);
    else if (mode === "min") row[key] = cur === undefined ? value : Math.min(cur, value);
    else row[key] = (cur || 0) + value; // "add"
  }

  /** Harvest all award stats recorded this game: [{ id, stats:{key:val} }]. */
  function getStats() {
    return [..._stats.entries()].map(([id, stats]) => ({ id, stats: { ...stats } }));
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
  // `maybeAdvanceWhen` is imported as-is; expectedSubmitters is bound to this room.
  // `deadlinePayload` is WRAPPED here so a game's absolute `state.*Deadline`
  // (stored once at phase start, never mutated) projects forward by the time the
  // round has spent frozen behind the Escape menu — keeping every post-resume TV
  // push consistent with the re-synced countdown, with zero per-game surgery.

  /** Pause-aware {seconds, deadlineTs}; shifts the deadline by total paused ms. */
  function deadlinePayload(deadlineMs) {
    return deadlinePayloadFn(deadlineMs + _pausedDurationMs);
  }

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
    repushTV,
    cue,
    // scoring
    addScore,
    setScore,
    addCoins,
    getCoins,
    scoreboard,
    // award stats (night-end ceremony)
    recordStat,
    getStats,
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
    // pause/resume (HOST.PAUSE / HOST.RESUME)
    pauseTimers,
    resumeTimers,
    get paused() { return _paused; },
    get pausedDurationMs() { return _pausedDurationMs; },
    // internal — called by GameManager only
    _teardown: teardown,
  };
}
