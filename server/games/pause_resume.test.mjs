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
import { GameManager } from "../GameManager.js";
import { BotDriver } from "../BotDriver.js";
import { ACTION, GAME, HOST, PHASE, S2C, SCREEN } from "../../src/shared/protocol.js";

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

  // ── TV reconnect can repaint the last game payload without module-specific code ──
  console.log("\n-- TV reconnect replays the last active game payload --");
  {
    const rm = fakeRm();
    const ctx = makeContext(rm, GAME.FIBBAGE, fakeGM);
    ctx.tv("fibbage", { state: "vote", count: 1, total: 3 });
    const tvCountBefore = rm.sent.filter((m) => m.t === S2C.TV).length;
    ctx.repushTV();
    const tvMsgs = rm.sent.filter((m) => m.t === S2C.TV);
    check(tvMsgs.length === tvCountBefore + 1,
      "repushTV sends exactly one additional TV payload");
    const reemit = tvMsgs[tvMsgs.length - 1].d;
    check(reemit.scene === "fibbage" && reemit.data.state === "vote",
      "repushTV preserves the last scene + sub-state");
    ctx._teardown();
  }

  {
    const rm = fakeRm();
    rm.room.phase = PHASE.GAME;
    const gm = new GameManager(rm);
    const ctx = makeContext(rm, GAME.FIBBAGE, fakeGM);
    gm._ctx = ctx;
    gm._module = {};
    ctx.tv("fibbage", { state: "reveal", count: 2, total: 3 });
    const tvCountBefore = rm.sent.filter((m) => m.t === S2C.TV).length;
    gm.repushTV();
    const tvMsgs = rm.sent.filter((m) => m.t === S2C.TV);
    check(tvMsgs.length === tvCountBefore + 1,
      "GameManager.repushTV replays the active game's last TV payload");
    check(tvMsgs[tvMsgs.length - 1].d.data.state === "reveal",
      "GameManager.repushTV preserves the active game sub-state");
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

  // ── GameManager stops module ticks + gameplay intents while ctx is paused ──
  console.log("\n-- GameManager gates ticks and player intents while paused --");
  {
    const rm = fakeRm();
    rm.room.phase = PHASE.GAME;
    const gm = new GameManager(rm);
    const ctx = makeContext(rm, GAME.FIBBAGE, fakeGM);
    let intents = 0;
    let ticks = 0;
    gm._ctx = ctx;
    gm._module = {
      onIntent() { intents++; },
      tick() { ticks++; },
    };

    gm.onIntent({ id: "p1", spectator: false }, ACTION.VOTE, { choice: "x" });
    check(intents === 1, "unpaused player intent reaches the active module");

    gm._startTick();
    await sleep(140);
    const ticksBeforePause = ticks;
    check(ticksBeforePause >= 1, `unpaused manager tick reached the module (got ${ticksBeforePause})`);

    ctx.pauseTimers();
    gm.onIntent({ id: "p1", spectator: false }, ACTION.VOTE, { choice: "x" });
    check(intents === 1, "paused player intent is ignored before it reaches the module");
    await sleep(240);
    check(ticks === ticksBeforePause, "manager tick did not call the module while paused");

    ctx.resumeTimers();
    await sleep(140);
    check(ticks > ticksBeforePause, "manager tick resumed after ctx.resumeTimers()");
    gm._stopTick();
    ctx._teardown();
  }

  // ── CPU bots freeze with the host pause instead of firing stale intents ───
  console.log("\n-- BotDriver defers auto-responses while paused --");
  {
    let paused = true;
    let intents = 0;
    const bot = { id: "bot1", isBot: true, currentPrompt: null };
    const rm = {
      _gameManager: { isPaused: () => paused },
      room: { player: () => bot },
    };
    const driver = new BotDriver(rm, { onIntent() { intents++; } });
    const data = { options: [{ id: "a" }, { id: "b" }], action: ACTION.VOTE };
    bot.currentPrompt = { screen: SCREEN.VOTE, data };

    driver._respond(bot, SCREEN.VOTE, data);
    await sleep(90);
    check(intents === 0, "bot did not answer while GameManager was paused");
    paused = false;
    await sleep(300);
    check(intents === 1, "bot answered after resume");
    driver.clear();
  }
  {
    let paused = true;
    let intents = 0;
    const bot = { id: "bot2", isBot: true, currentPrompt: null };
    const rm = {
      _gameManager: { isPaused: () => paused },
      room: { player: () => bot },
    };
    const driver = new BotDriver(rm, { onIntent() { intents++; } });
    const oldData = { options: [{ id: "a" }], action: ACTION.VOTE };
    bot.currentPrompt = { screen: SCREEN.VOTE, data: oldData };
    driver._respond(bot, SCREEN.VOTE, oldData);
    bot.currentPrompt = { screen: SCREEN.WAIT, data: { message: "new phase" } };
    paused = false;
    await sleep(300);
    check(intents === 0, "bot discarded a stale prompt that changed during pause");
    driver.clear();
  }

  // ── HOST.PAUSE also freezes ctx timers during partial scoreboard gaps ───────
  console.log("\n-- GameManager pauses active ctx timers outside PHASE.GAME --");
  {
    const rm = fakeRm();
    rm.room.phase = PHASE.SCOREBOARD;
    const gm = new GameManager(rm);
    const ctx = makeContext(rm, GAME.FIBBAGE, fakeGM);
    gm._ctx = ctx;
    let fired = false;
    ctx.after(0.13, () => { fired = true; });
    await sleep(45);
    gm.onHost(HOST.PAUSE, {}, {});
    await sleep(180);
    check(!fired, "partial-scoreboard ctx timer did NOT fire while host pause was open");
    gm.onHost(HOST.RESUME, {}, {});
    await sleep(120);
    check(fired, "partial-scoreboard ctx timer resumed after host resume");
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

  // ── (d) after() DURING a pause arms-FROZEN (fires post-resume, never during) ──
  // A phase can advance mid-pause via close-early player submits (only the TV
  // shows the Esc menu) — the NEW phase's backstop armed while paused must
  // survive the pause instead of silently becoming a no-op.
  console.log("\n-- (d) after() while paused arms frozen, fires after resume --");
  {
    const ctx = newCtx();
    ctx.pauseTimers();
    let fired = false;
    const h = ctx.after(0.08, () => { fired = true; });
    await sleep(160); // well past the nominal delay — still paused, must NOT fire
    check(fired === false, "paused-armed after() did not fire during the pause");
    ctx.resumeTimers();
    check(fired === false, "…and not synchronously on resume either");
    await sleep(160);
    check(fired === true, "paused-armed after() fired once the game resumed");
    check(typeof h.cancel === "function", "paused-armed after() still returns a cancelable handle");
  }
  {
    // cancel() on a paused-armed timer removes it — it must NOT fire post-resume.
    const ctx = newCtx();
    ctx.pauseTimers();
    let fired = false;
    const h = ctx.after(0.05, () => { fired = true; });
    h.cancel();
    ctx.resumeTimers();
    await sleep(140);
    check(fired === false, "canceled paused-armed after() never fires after resume");
  }

  console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
  if (fail > 0) process.exit(1);
})();
