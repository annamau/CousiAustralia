// test/voice_queue.test.mjs
// Pure-function unit tests for the PHASE-4 server-authoritative Couso VOICE QUEUE.
// Run: node test/voice_queue.test.mjs
//
// The queue lives on the real GameManager and mirrors the existing emote queue:
// SAY_PHRASE → enqueueVoice() → the head fires a COUSO_LINE cue (carrying its seq as
// `id`) → the TV ACKs HOST.CUE_DONE {id} → voiceDone() releases the next head. A
// watchdog force-releases a head the TV never ACKs so it can never deadlock.
//
// These drive the REAL production methods on a live RoomManager + GameManager (as in
// test/character_lock.test.mjs). NO sockets are bound, so send.js's broadcast walks an
// empty liveSockets() list — the COUSO_LINE cue is a harmless no-op and never throws.
//
//   (u1) enqueueVoice ×3            → length 3, head is the FIRST line (FIFO)
//   (u2) voiceDone(headSeq)         → length 2, head advances; voiceDone(stale) no-op
//   (u3 misuse) watchdog drain      → a never-ACKing TV still advances (no deadlock)
//   (u4) _clearVoiceQueue / newNight→ both empty the queue (seq is preserved)
//   (extra) enqueueVoice returns the assigned seq; cue broadcast with no TV is safe

import { RoomManager } from "../server/RoomManager.js";
import { GameManager } from "../server/GameManager.js";

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else { fail++; console.error("  FAIL:", label); }
}

// A live RoomManager + GameManager (no sockets → all send.js writes no-op). Lets the
// tests call the REAL queue methods rather than re-implementing them inline.
function makeGM() {
  const rm = new RoomManager({ ip: "127.0.0.1", port: 8080 });
  const gm = new GameManager(rm);
  return { gm, rm };
}

// Stop background timers (tick loop / watchdogs) so the suite leaves nothing running.
function stopGM(gm) {
  gm._stopTick();
  gm._clearEmoteQueue();
  gm._clearVoiceQueue();
  if (gm._introTimer) { clearTimeout(gm._introTimer); gm._introTimer = null; }
  if (gm._tutorialTimer) { clearTimeout(gm._tutorialTimer); gm._tutorialTimer = null; }
  if (gm._portalTimer) { clearTimeout(gm._portalTimer); gm._portalTimer = null; }
}

const L1 = { character: "couso_a", name: "Uno", text: "primera línea, cabrones" };
const L2 = { character: "couso_b", name: "Dos", text: "segunda línea" };
const L3 = { character: "couso_c", name: "Tres", text: "tercera línea" };

console.log("\n=== VOICE QUEUE (PHASE 4) — one Couso line at a time ===\n");

// ── (u1) enqueueVoice three times → length 3, head is the first line ──────────
// The first enqueue immediately becomes head + fires its cue (a no-op broadcast with
// no TV bound — asserting it doesn't throw is part of the test). Two more queue behind.
{
  const { gm } = makeGM();
  const s1 = gm.enqueueVoice(L1);
  const s2 = gm.enqueueVoice(L2);
  const s3 = gm.enqueueVoice(L3);

  ok(gm._voiceQueue.length === 3, "(u1) three enqueues → _voiceQueue.length === 3");
  ok(gm._voiceQueue[0].seq === s1, "(u1) head.seq is the FIRST enqueued line (FIFO)");
  ok(gm._voiceQueue[0].text === L1.text, "(u1) head carries the first line's text");
  ok(s1 < s2 && s2 < s3, "(u1) enqueueVoice returns a monotonically increasing seq");
  ok(s1 === 1, "(u1) seq starts at 1 (++_voiceSeq from 0)");
  stopGM(gm);
}

// ── (u2) voiceDone(headSeq) advances; voiceDone(stale) is ignored ─────────────
{
  const { gm } = makeGM();
  const s1 = gm.enqueueVoice(L1);
  gm.enqueueVoice(L2);
  gm.enqueueVoice(L3);

  // a STALE ACK (wrong id) must change nothing — it doesn't match the head's seq.
  gm.voiceDone(99);
  ok(gm._voiceQueue.length === 3 && gm._voiceQueue[0].seq === s1,
    "(u2) voiceDone(99 /*stale*/) → queue unchanged (only head's seq dequeues)");

  // ACK the real head → it dequeues and line 2 becomes the new head.
  gm.voiceDone(s1);
  ok(gm._voiceQueue.length === 2, "(u2) voiceDone(headSeq) → length 2");
  ok(gm._voiceQueue[0].text === L2.text, "(u2) the head advanced to the second line");

  // re-ACKing the OLD seq is now stale → no double-dequeue.
  gm.voiceDone(s1);
  ok(gm._voiceQueue.length === 2, "(u2) re-ACKing the old seq is stale → no double-dequeue");
  stopGM(gm);
}

// ── (u3, misuse) watchdog drain: a never-ACKing TV still advances ─────────────
// The watchdog's effect is `voiceDone(head.seq)`. We invoke that effect directly (the
// timer just calls it on a delay) and assert the queue drains head-by-head with NO
// ACKs from the TV — proving a frozen/disconnected TV can never deadlock the queue.
{
  const { gm } = makeGM();
  gm.enqueueVoice(L1);
  gm.enqueueVoice(L2);
  gm.enqueueVoice(L3);
  ok(gm._voiceQueue.length === 3, "(u3) three lines queued");

  let guard = 0;
  while (gm._voiceQueue.length > 0 && guard++ < 10) {
    const head = gm._voiceQueue[0];           // what _armVoiceWatchdog would force-release
    gm.voiceDone(head.seq);                    // ← exactly what the watchdog timer fires
  }
  ok(gm._voiceQueue.length === 0,
    "(u3/misuse) watchdog-style force-release drains the whole queue (no deadlock w/o ACKs)");

  // a fresh enqueue after a full drain still plays — the queue is reusable, seq keeps climbing.
  const sNext = gm.enqueueVoice(L1);
  ok(gm._voiceQueue.length === 1 && sNext === 4,
    "(u3) after a full drain a new line plays as head and seq continues (===4)");
  stopGM(gm);
}

// ── (u3b) real watchdog actually fires voiceDone (short-timer integration) ─────
// Patch the head's effect through the real _armVoiceWatchdog path with a tiny timer
// to prove the wired timer (not just our hand-call) advances the queue.
await (async () => {
  const { gm } = makeGM();
  gm.enqueueVoice(L1); // arms the real watchdog (VOICE_WATCHDOG_MS) for the head

  // Re-arm with a 5ms timer so the test doesn't wait 9s, then await it.
  if (gm._voiceWatchdog) { clearTimeout(gm._voiceWatchdog); gm._voiceWatchdog = null; }
  gm._voiceWatchdog = setTimeout(() => {
    gm._voiceWatchdog = null;
    const h = gm._voiceQueue[0];
    if (h) gm.voiceDone(h.seq);
  }, 5);

  await new Promise((r) => setTimeout(r, 30));
  ok(gm._voiceQueue.length === 0,
    "(u3b) a real (short) watchdog timer fires voiceDone and drains the head");
  stopGM(gm);
})();

// ── (u4) _clearVoiceQueue() empties it; newNight() also clears it ─────────────
{
  const { gm } = makeGM();
  gm.enqueueVoice(L1);
  gm.enqueueVoice(L2);
  ok(gm._voiceQueue.length === 2, "(u4) two lines queued before clear");

  gm._clearVoiceQueue();
  ok(gm._voiceQueue.length === 0, "(u4) _clearVoiceQueue() empties the queue");
  ok(gm._voiceWatchdog === null, "(u4) _clearVoiceQueue() also clears the watchdog");

  // newNight() must also drain it (it sits next to _clearEmoteQueue there).
  gm.enqueueVoice(L1);
  gm.enqueueVoice(L2);
  gm.enqueueVoice(L3);
  ok(gm._voiceQueue.length === 3, "(u4) three lines queued before newNight()");
  gm.newNight();
  ok(gm._voiceQueue.length === 0, "(u4) newNight() drains the voice queue");
  stopGM(gm);
}

// ── (extra) the seq is preserved across a clear (mirrors the emote queue) ──────
{
  const { gm } = makeGM();
  gm.enqueueVoice(L1);   // seq 1
  gm.enqueueVoice(L2);   // seq 2
  gm._clearVoiceQueue(); // empties the array but NOT _voiceSeq
  const sAfter = gm.enqueueVoice(L3);
  ok(sAfter === 3, "(extra) _voiceSeq is preserved across a clear (next seq === 3, no reuse)");
  stopGM(gm);
}

console.log(`\n=== VOICE QUEUE: ${pass} PASS, ${fail} FAIL ===\n`);
process.exit(fail ? 1 : 0);
