// server/games/countdown_contract.test.mjs
// Misuse / contract tests for the Phase-2 countdown helpers (server/countdown.js),
// the single auditable home of the countdown contract that ctx re-exports.
// Run: node server/games/countdown_contract.test.mjs
// Asserts: deadlineTs is the literal absolute deadline; seconds is the relative
// remainder CLAMPED at 0 (never negative); expectedSubmitters counts only
// connected non-spectators (bots included); maybeAdvanceWhen fires iff have >= expected.

import {
  deadlinePayload,
  expectedSubmitters,
  maybeAdvanceWhen,
} from "../countdown.js";

let pass = 0, fail = 0;
function check(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else { fail++; console.error("  FAIL:", label); }
}

console.log("\n=== Countdown contract tests ===\n");

// ── deadlinePayload: shape + both fields ──────────────────────────────────────
console.log("-- deadlinePayload --");
const future = Date.now() + 25000;
const p1 = deadlinePayload(future);
check(typeof p1 === "object" && p1 !== null, "returns an object");
check("seconds" in p1 && "deadlineTs" in p1, "has both seconds and deadlineTs keys");
check(p1.seconds >= 24 && p1.seconds <= 26, `seconds ~25 (got ${p1.seconds})`);
check(p1.deadlineTs === future, `deadlineTs is the literal absolute ms (got ${p1.deadlineTs}, want ${future})`);

// The literal key name MUST be exactly "deadlineTs" (a downstream TV phase reads it).
check(Object.prototype.hasOwnProperty.call(p1, "deadlineTs"), "key is literally 'deadlineTs' (not deadline/deadlineMs)");
check(!("deadline" in p1) && !("deadlineMs" in p1), "does NOT use deadline / deadlineMs aliases");

// ── deadlinePayload: clamp at 0 for a past deadline ───────────────────────────
console.log("\n-- deadlinePayload clamp (past deadline) --");
const past = Date.now() - 5000;
const p2 = deadlinePayload(past);
check(p2.seconds === 0, `seconds clamped to 0, not negative (got ${p2.seconds})`);
check(p2.deadlineTs === past, "deadlineTs still echoes the (past) absolute ms unclamped");

// Exactly-now → 0, never negative.
const p3 = deadlinePayload(Date.now());
check(p3.seconds >= 0, `seconds for ~now is >= 0 (got ${p3.seconds})`);

// ── expectedSubmitters: connected non-spectators only (bots count) ────────────
console.log("\n-- expectedSubmitters --");
function fakeRoom(roster) {
  return { connectedPlayers: () => roster.filter((p) => p.connected) };
}
const roster = [
  { id: "a", connected: true,  spectator: false },             // counts
  { id: "b", connected: true,  spectator: false, isBot: true }, // bot counts (fills a seat)
  { id: "c", connected: true,  spectator: true },              // spectator excluded
  { id: "d", connected: false, spectator: false },             // disconnected excluded
];
check(expectedSubmitters(fakeRoom(roster)) === 2, `2 of 4 are live submitters (got ${expectedSubmitters(fakeRoom(roster))})`);
check(expectedSubmitters(fakeRoom([])) === 0, "empty room → 0 expected");

// ── Spectator MISUSE case: 3 players + 1 CONNECTED spectator → 3, not 4 ───────
// Regression for the "mid-game QR-joiner hangs every close-early phase" bug: a
// mid-game joiner is spectator=true, connected=true (lifecycle.js) and is gated
// OUT of onIntent for every game (GameManager.js "Spectators don't play"), so it
// can NEVER submit. If it were counted in the denominator, `have >= expected` is
// unsatisfiable and the phase hangs to the hard timer. expectedSubmitters MUST
// drop it. This base count is now WIRED into the close-early gates + onPlayerLeave
// re-checks of all 6 games (grep `expectedSubmitters` in server/games/*.js: e.g.
// fibbage write/vote, bracketeering answer/bet, survive answer/vote, tee_ko
// draws/slogans/builds, quixort sort; split & tee_ko-gauntlet use an inline
// !p.spectator voter filter for the same effect).
const specRoster = [
  { id: "p1", connected: true, spectator: false },
  { id: "p2", connected: true, spectator: false },
  { id: "p3", connected: true, spectator: false },
  { id: "spec", connected: true, spectator: true }, // mid-game QR joiner — can't submit
];
const liveCount = expectedSubmitters(fakeRoom(specRoster));
check(liveCount === 3, `3 players + 1 connected spectator → 3 submitters, NOT 4 (got ${liveCount})`);

// And the close-early gate built FROM that count is SATISFIED by the 3 non-spectators
// who actually submit — i.e. the spectator-present hang is fixed. (Before the fix the
// denominator was 4 and this never fired until the hard timer.)
let advancedWithSpectatorPresent = false;
const submissionsFromNonSpectators = 3; // p1,p2,p3 each submitted; spec cannot
maybeAdvanceWhen(submissionsFromNonSpectators, liveCount, () => { advancedWithSpectatorPresent = true; });
check(advancedWithSpectatorPresent, "close-early fires when all NON-spectators submit (spectator excluded from denominator)");

// Belt-and-suspenders: a denominator that WRONGLY counted the spectator (4) would
// NOT advance on the 3 real submissions — proving the bug this fix removes.
let advancedWithBuggyDenominator = false;
maybeAdvanceWhen(submissionsFromNonSpectators, specRoster.length, () => { advancedWithBuggyDenominator = true; });
check(!advancedWithBuggyDenominator, "buggy denominator (counts spectator) would HANG on 3 submissions — confirms the failure mode");

// ── maybeAdvanceWhen: fires iff have >= expected ──────────────────────────────
console.log("\n-- maybeAdvanceWhen --");
let fired = 0;
maybeAdvanceWhen(1, 3, () => { fired++; });
check(fired === 0, "have < expected → does not advance");
maybeAdvanceWhen(3, 3, () => { fired++; });
check(fired === 1, "have === expected → advances exactly once");
maybeAdvanceWhen(5, 3, () => { fired++; });
check(fired === 2, "have > expected → advances");

// ── Summary ───────────────────────────────────────────────────────────────────
console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
if (fail > 0) process.exit(1);
