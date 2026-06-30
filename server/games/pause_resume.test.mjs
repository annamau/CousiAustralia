// server/games/pause_resume.test.mjs
// Tests the PAUSE/RESUME timer machinery added to the per-game ctx (server/context.js)
// so the Escape pause menu can FREEZE a running round (HOST.PAUSE / HOST.RESUME).
// Run: node server/games/pause_resume.test.mjs
//
// Asserts:
//   (a) a ctx.after() timer armed then PAUSED does NOT fire during the pause window
//   (b) after RESUME it fires after the REMAINING time (not the full original delay,
//       and not immediately) — i.e. the frozen remainder is honoured
//   (c) pause/resume in a NO-TIMER state (and double-pause / resume-while-running)
//       are safe no-ops
//   + the unpaused path is UNCHANGED: ctx.after(N) still fires ~N seconds later
//   + ctx.every() ticks are frozen across a pause and resume cadence afterwards
//   + the COUNTDOWN re-syncs: deadlinePayload() shifts a game's absolute deadline by
//     the paused duration, and resumeTimers() re-emits the last TV payload with a
//     deadlineTs pushed forward so the TV clock resumes where it froze.

import { makeContext } from "../context.js";
import { GAME, S2C } from "../../src/shared/protocol.js";

let pass = 0, fail = 0;
function check(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else { fail++; console.error("  FAIL:", label); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Minimal fake RoomManager: just enough for makeContext + the send.js broadcast path.
// `sent` captures every wire write (so we can inspect the re-emitted TV payload).
function fakeRm() {
  const sent = [];
  const sock = { ws: { readyState: 1, send: (raw) => sent.push(JSON.parse(raw)) } };
  return {
    sent,
    liveSockets: () => [sock],
    socketForPlayer: () => null,
    room: {
      connectedPlayers: () => [],
      allPlayers: () => [],
      player: () => null,
      pablo: () => null,
      roster: () => ({ players: [] }),
      callbacks: [],
      phase: "game",
    },
  };
}
const fakeGM = { _toScoreboard() {}, _endGame() {} };
const newCtx = () => makeContext(fakeRm(), GAME.FIBBAGE, fakeGM);

console.log("\n=== PAUSE/RESUME timer tests ===\n");

(async () => {
  // ── baseline: unpaused after() fires after ~N (existing behavior unchanged) ──
  console.log("-- unpaused after() still fires on schedule --");
  {
    const ctx = newCtx();
    let fired = false;
    ctx.after(0.12, () => { fired = true; });
    await sleep(60);
    check(!fired, "has NOT fired before its delay (60ms < 120ms)");
    await sleep(120);
    check(fired, "fired after ~120ms with no pause (unchanged behavior)");
    ctx._teardown();
  }

  // ── (a) armed then PAUSED → does not fire during the pause window ────────────
  console.log("\n-- (a) paused timer does NOT fire behind the menu --");
  {
    const ctx = newCtx();
    let fired = false;
    ctx.after(0.15, () => { fired = true; }); // 150ms timer
    await sleep(50);                          // 100ms would remain
    ctx.pauseTimers();
    check(ctx.paused === true, "ctx reports paused");
    await sleep(300);                         // well past the original 150ms deadline
    check(!fired, "timer did NOT fire while paused (countdown frozen)");

    // ── (b) after RESUME → fires after the REMAINING time, not instantly ───────
    console.log("\n-- (b) resume fires after the REMAINING time --");
    ctx.resumeTimers();
    check(ctx.paused === false, "ctx reports running after resume");
    check(!fired, "did NOT fire instantly on resume (remaining ~100ms still to go)");
    await sleep(60);
    check(!fired, "still pending 60ms into the ~100ms remainder");
    await sleep(90);
    check(fired, "fired after the remaining ~100ms elapsed post-resume");
    ctx._teardown();
  }

  // ── pause duration is tracked + deadlinePayload shifts by it ─────────────────
  console.log("\n-- countdown deadline shifts by the paused duration --");
  {
    const ctx = newCtx();
    const deadline = Date.now() + 10000;       // a game's absolute state.*Deadline
    const before = ctx.deadlinePayload(deadline);
    check(before.deadlineTs === deadline, "pre-pause deadlinePayload echoes the raw deadline");
    ctx.pauseTimers();
    await sleep(120);
    ctx.resumeTimers();
    check(ctx.pausedDurationMs >= 100, `pausedDurationMs accumulated (~120ms, got ${ctx.pausedDurationMs})`);
    const after = ctx.deadlinePayload(deadline);
    // Same absolute game deadline, but projected forward by the time spent frozen.
    check(after.deadlineTs === deadline + ctx.pausedDurationMs,
      `deadlinePayload now shifts the deadline forward by pausedDurationMs (got +${after.deadlineTs - deadline})`);
    ctx._teardown();
  }

  // ── resume RE-EMITS the last TV payload with a pushed-forward deadlineTs ──────
  console.log("\n-- resume re-emits the TV payload so the clock re-syncs --");
  {
    const rm = fakeRm();
    const ctx = makeContext(rm, GAME.FIBBAGE, fakeGM);
    const deadline = Date.now() + 10000;
    // Simulate a game pushing its phase payload (write sub-state, with a deadline).
    ctx.tv("fibbage", { state: "write", count: 0, total: 3, ...ctx.deadlinePayload(deadline) });
    const tvCountBefore = rm.sent.filter((m) => m.t === S2C.TV).length;
    ctx.pauseTimers();
    await sleep(150);
    ctx.resumeTimers();
    const tvMsgs = rm.sent.filter((m) => m.t === S2C.TV);
    check(tvMsgs.length === tvCountBefore + 1, "resume pushed exactly one fresh TV payload");
    const reemit = tvMsgs[tvMsgs.length - 1].d;
    check(reemit.scene === "fibbage" && reemit.data.state === "write",
      "re-emitted payload is the SAME scene + sub-state");
    check(reemit.data.deadlineTs > deadline,
      `re-emitted deadlineTs pushed forward past the frozen one (got +${reemit.data.deadlineTs - deadline}ms)`);
    check(reemit.data.deadlineTs - Date.now() > 9000,
      "re-emitted countdown still shows ~10s remaining (clock resumes where it froze)");
    ctx._teardown();
  }

  // ── ctx.every() is frozen across a pause, then keeps ticking after resume ─────
  console.log("\n-- every() ticks freeze on pause, resume afterwards --");
  {
    const ctx = newCtx();
    let ticks = 0;
    ctx.every(0.1, () => { ticks++; }); // ~10/sec
    await sleep(250);                   // ~2 ticks
    const atPause = ticks;
    check(atPause >= 1, `interval ticked before pause (got ${atPause})`);
    ctx.pauseTimers();
    await sleep(300);
    check(ticks === atPause, "interval did NOT tick while paused");
    ctx.resumeTimers();
    await sleep(250);
    check(ticks > atPause, "interval resumed ticking after resume");
    ctx._teardown();
  }

  // ── (c) no-timer / redundant calls are safe no-ops ───────────────────────────
  console.log("\n-- (c) no-timer + redundant pause/resume are safe --");
  {
    const ctx = newCtx();
    let threw = false;
    try {
      ctx.resumeTimers();            // resume while NOT paused → no-op
      check(ctx.paused === false, "resume-while-running left ctx un-paused");
      ctx.pauseTimers();             // pause with zero live timers → no-op-ish
      check(ctx.paused === true, "pause with no timers still flips the flag");
      ctx.pauseTimers();             // double-pause → guarded no-op
      check(ctx.paused === true, "double-pause is a no-op (still paused, no throw)");
      ctx.resumeTimers();
      ctx.resumeTimers();            // double-resume → guarded no-op
      check(ctx.paused === false, "double-resume is a no-op (running, no throw)");
    } catch (e) {
      threw = true;
      console.error("    threw:", e && e.message);
    }
    check(!threw, "no pause/resume call threw in a no-timer state");

    // after teardown, pause/resume must also be harmless
    ctx._teardown();
    let threw2 = false;
    try { ctx.pauseTimers(); ctx.resumeTimers(); } catch { threw2 = true; }
    check(!threw2, "pause/resume after teardown is safe");
  }

  console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
  if (fail > 0) process.exit(1);
})();
