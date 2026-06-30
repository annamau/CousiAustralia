// countdown.js — the Phase-2 countdown contract, in ONE auditable place.
// Pure, dependency-free helpers shared by ctx (context.js) and the game modules.
// Kept free of the content/db import chain so the contract is unit-testable in
// isolation. context.js re-exports these on `ctx`.

/**
 * Skew-proof countdown payload for a TV projection. Returns BOTH the relative
 * `seconds` (back-compat) and the absolute `deadlineTs` (epoch ms) so the TV can
 * render a clock immune to client/server clock skew.
 * The `deadlineTs` key name is LOAD-BEARING — a downstream TV phase reads it by
 * that exact name; do not rename to `deadline` / `deadlineMs`.
 * `seconds` is clamped at 0 (never negative); `deadlineTs` echoes the input ms.
 * @param {number} deadlineMs  – absolute epoch-ms deadline (e.g. state.writeDeadline)
 * @returns {{ seconds: number, deadlineTs: number }}
 */
export function deadlinePayload(deadlineMs) {
  return {
    seconds: Math.max(0, Math.round((deadlineMs - Date.now()) / 1000)),
    deadlineTs: deadlineMs,
  };
}

/**
 * Base count of players EXPECTED to submit this phase: connected, non-spectator
 * players (bots DO count — they fill seats). Centralizes the "live submitters"
 * notion so the disconnect re-check (onPlayerLeave) and the close-early check
 * agree. Per-phase nuances (single author, voters who can't vote their own item)
 * stay in the module — this is just the base population.
 * @param {{ connectedPlayers: () => Array<{spectator?: boolean}> }} room
 * @returns {number}
 */
export function expectedSubmitters(room) {
  return room.connectedPlayers().filter((p) => !p.spectator).length;
}

/**
 * Centralized close-early gate: advance when we have at least as many
 * submissions as we expect. Behavior is IDENTICAL to the open-coded
 * `if (have >= expected) advanceFn()` checks it replaces.
 * @param {number} have        – submissions collected so far
 * @param {number} expected    – submitters expected this phase
 * @param {() => void} advanceFn – called once iff have >= expected
 */
export function maybeAdvanceWhen(have, expected, advanceFn) {
  if (have >= expected) advanceFn();
}
