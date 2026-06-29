// test/ceremony.test.mjs
// Server-payload unit tests for PHASE-3 "Mejor Couso de la Noche" ceremony.
// Run: node test/ceremony.test.mjs
//
// The ceremony payload is built by GameManager.buildCeremonyPayload() — a helper the
// real toCeremony() calls and then ships over toTV(SCENE.CEREMONY, {standings, winnerId}).
// We drive the REAL production methods on a live RoomManager + GameManager (exactly as
// test/character_lock.test.mjs / test/voice_queue.test.mjs do). NO sockets are bound, so
// send.js's broadcast walks an empty liveSockets() list — toTV is a harmless no-op and
// toCeremony() never throws even with the TV absent.
//
//   (u1) 3 distinct scores      → standings sorted desc, winnerId = top scorer, no ties
//   (u2) TIE for the top score  → exactly ONE winnerId (one of the tied), both tie:true;
//                                 toCeremony() TWICE → SAME winnerId (cached, coin-flip
//                                 stable on re-entry — the night winner never re-rolls)
//   (u3, misuse) 0 players / all-zero scores → no throw; winnerId null-or-first; array
//   (u4) NEW_NIGHT clears the cache → a subsequent build recomputes (cache reset to null)

import { RoomManager } from "../server/RoomManager.js";
import { GameManager } from "../server/GameManager.js";
import { CHARACTERS } from "../src/shared/characters.js";

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else { fail++; console.error("  FAIL:", label); }
}

// A live RoomManager + GameManager (no sockets → all send.js writes no-op). Lets the
// tests call the REAL ceremony methods rather than re-implementing the payload build.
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

// Real character ids from the shared roster (no hard-coded literals).
const C_A = CHARACTERS[0].id;
const C_B = CHARACTERS[1].id;
const C_C = CHARACTERS[2].id;

console.log("\n=== CEREMONY (PHASE 3) — Mejor Couso de la Noche payload ===\n");

// ── (u1) three distinct scores → sorted desc, winner = top, no tie flags ──────
{
  const { gm, rm } = makeGM();
  const room = rm.room;
  const a = room.addPlayer({ token: "t-a", name: "Ana" });   // joinIndex 0 (auto-VIP)
  const b = room.addPlayer({ token: "t-b", name: "Beni" });
  const c = room.addPlayer({ token: "t-c", name: "Caro" });
  room.selectCharacter(a.id, C_A);
  room.selectCharacter(b.id, C_B);
  room.selectCharacter(c.id, C_C);
  a.score = 10; b.score = 40; c.score = 25; // Beni clearly wins

  const { standings, winnerId } = gm.buildCeremonyPayload();

  ok(Array.isArray(standings) && standings.length === 3, "(u1) standings is an array of all 3 players");
  ok(standings[0].id === b.id && standings[1].id === c.id && standings[2].id === a.id,
    "(u1) standings sorted by score DESC (Beni 40 → Caro 25 → Ana 10)");
  ok(winnerId === b.id, "(u1) winnerId is the single top scorer (Beni)");
  ok(standings.every((s) => s.tie === false), "(u1) no tie flags when scores are distinct");
  // payload carries the fields the scene needs (character for the winner video/sprite/one-liner)
  const winRow = standings.find((s) => s.id === winnerId);
  ok(winRow.character === C_B && typeof winRow.color === "string" && typeof winRow.isPablo === "boolean",
    "(u1) each row carries {character,color,isPablo} (scene needs character for video+sprite)");
  stopGM(gm);
}

// ── (u2) TIE for the top → ONE winner among the tied, both tie:true, STABLE ───
{
  const { gm, rm } = makeGM();
  const room = rm.room;
  const a = room.addPlayer({ token: "t-a", name: "Ana" });
  const b = room.addPlayer({ token: "t-b", name: "Beni" });
  const c = room.addPlayer({ token: "t-c", name: "Caro" });
  room.selectCharacter(a.id, C_A);
  room.selectCharacter(b.id, C_B);
  room.selectCharacter(c.id, C_C);
  a.score = 50; b.score = 50; c.score = 12; // Ana & Beni TIE at the top

  const first = gm.buildCeremonyPayload();
  const tiedIds = new Set([a.id, b.id]);

  ok(tiedIds.has(first.winnerId), "(u2) winnerId is exactly ONE of the tied leaders");
  const aRow = first.standings.find((s) => s.id === a.id);
  const bRow = first.standings.find((s) => s.id === b.id);
  const cRow = first.standings.find((s) => s.id === c.id);
  ok(aRow.tie === true && bRow.tie === true, "(u2) BOTH tied leaders flagged tie:true");
  ok(cRow.tie === false, "(u2) the non-tied trailing player is NOT flagged tie");

  // RE-ENTRY: building again (a second TO_CEREMONY) must yield the SAME winner — the
  // coin flip is frozen by the room cache, so replay never re-rolls a different crown.
  const second = gm.buildCeremonyPayload();
  ok(second.winnerId === first.winnerId,
    "(u2) re-entry returns the SAME winnerId (coin-flip cached, stable on a 2nd build)");
  ok(room._nightWinnerId === first.winnerId,
    "(u2) the chosen winner is cached on room._nightWinnerId");

  // and the REAL toCeremony() path (which calls the helper + ships toTV) is also stable
  // and doesn't throw with no TV socket bound.
  let threw = false;
  let w1, w2;
  try { gm.toCeremony(); w1 = room._nightWinnerId; gm.toCeremony(); w2 = room._nightWinnerId; }
  catch { threw = true; }
  ok(!threw, "(u2) toCeremony() runs twice without throwing (no TV socket bound)");
  ok(w1 === w2 && w1 === first.winnerId, "(u2) toCeremony() re-entry keeps the same cached winner");
  stopGM(gm);
}

// ── (u3, misuse) 0 players & all-zero scores → no throw, safe winner/array ────
{
  // (a) zero players
  const { gm, rm } = makeGM();
  let threw = false, out;
  try { out = gm.buildCeremonyPayload(); } catch { threw = true; }
  ok(!threw, "(u3) 0 players: buildCeremonyPayload does NOT throw");
  ok(Array.isArray(out.standings) && out.standings.length === 0, "(u3) 0 players: standings is an empty array");
  ok(out.winnerId === null, "(u3) 0 players: winnerId is null (no one to crown)");
  // the real toCeremony() must also survive the empty room (no TV, no players)
  let threw2 = false;
  try { gm.toCeremony(); } catch { threw2 = true; }
  ok(!threw2, "(u3) 0 players: toCeremony() does not throw");
  stopGM(gm);

  // (b) all-zero scores (everyone tied at 0) → must still pick a winner, not crash
  const { gm: gm2, rm: rm2 } = makeGM();
  const room2 = rm2.room;
  const x = room2.addPlayer({ token: "t-x", name: "Xan" });
  const y = room2.addPlayer({ token: "t-y", name: "Yago" });
  // scores left at 0,0 (a night where nobody scored)
  const z = gm2.buildCeremonyPayload();
  ok(z.standings.length === 2, "(u3) all-zero: both players present in standings");
  ok(z.winnerId === x.id || z.winnerId === y.id, "(u3) all-zero: winnerId is one of the players (not null)");
  ok(z.standings.every((s) => s.tie === true), "(u3) all-zero: everyone shares the top (0) → all tie:true");
  stopGM(gm2);
}

// ── (u4) NEW_NIGHT clears the cached winner → next build recomputes ───────────
{
  const { gm, rm } = makeGM();
  const room = rm.room;
  const a = room.addPlayer({ token: "t-a", name: "Ana" });
  const b = room.addPlayer({ token: "t-b", name: "Beni" });
  a.score = 30; b.score = 5;

  const before = gm.buildCeremonyPayload();
  ok(before.winnerId === a.id, "(u4) first build crowns the leader (Ana)");
  ok(room._nightWinnerId === a.id, "(u4) winner is cached before the new night");

  gm.newNight(); // host: fresh night — must clear the cached winner

  ok(room._nightWinnerId === null, "(u4) NEW_NIGHT clears room._nightWinnerId (cache reset to null)");
  ok(a.score === 0 && b.score === 0, "(u4) NEW_NIGHT also zeroed scores (delegated to room.newNight)");

  // a subsequent build recomputes from scratch — give Beni the lead now; he must win,
  // proving last night's frozen Ana-win was discarded (cache was genuinely cleared).
  a.score = 7; b.score = 22;
  const after = gm.buildCeremonyPayload();
  ok(after.winnerId === b.id, "(u4) after NEW_NIGHT a fresh build recomputes the winner (Beni now)");
  stopGM(gm);
}

console.log(`\n=== CEREMONY: ${pass} PASS, ${fail} FAIL ===\n`);
process.exit(fail ? 1 : 0);
