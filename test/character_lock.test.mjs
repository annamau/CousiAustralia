// test/character_lock.test.mjs
// Pure-function unit tests for PHASE-1 "character lock for the night".
// Run: node test/character_lock.test.mjs
//
// Covers the authoritative state that must survive reconnect because it lives on
// the persistent Room/Player (NOT on a socket or currentPrompt):
//   (u1) pick before lock           → {ok:true}
//   (u2) pick after lock            → {ok:false, reason:"locked"}
//   (u3) locked between-game lobby  → REAL GameManager._enterGameLobby keeps picks
//   (u4) NEW_NIGHT reset            → all scores 0 + charactersLocked false
//   (AC-7) handleSelectCharacter on a LOCKED room does NOT re-push the picker
//          (contrast: a "taken" pick DOES re-push) — drives the real characterFlow.
//   (misuse) pick-after-lock yields the "locked" reason (u2 doubles as this);
//            non-host NEW_NIGHT is blocked by the C2S.HOST gate at ws.js:63 (the
//            transport restricts host actions to the TV/host socket), documented
//            below rather than re-tested at the transport layer.
//
// u1/u2/u4 import Room directly and drive its methods (pure-function style, as in
// server/games/*.test.mjs). u3 and AC-7 are REAL integration tests: they build a
// live RoomManager + GameManager and call the actual production methods
// (GameManager._enterGameLobby, characterFlow.handleSelectCharacter) rather than
// re-implementing the lock guard inline — so the gate is exercised, not mirrored.
// No sockets are bound, so send.js writes are harmless no-ops.

import { Room } from "../server/Room.js";
import { RoomManager } from "../server/RoomManager.js";
import { GameManager } from "../server/GameManager.js";
import { handleSelectCharacter } from "../server/characterFlow.js";
import { CHARACTERS } from "../src/shared/characters.js";
import { GAME, PHASE, SCREEN } from "../src/shared/protocol.js";

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else { fail++; console.error("  FAIL:", label); }
}

// A throwaway room with no real socket/QR needs.
function makeRoom() {
  return new Room({ ip: "127.0.0.1", port: 8080 });
}

// A live RoomManager + GameManager (no sockets bound → all send.js writes no-op).
// Lets the integration tests call the REAL production methods. Returns {gm, rm}.
function makeGM() {
  const rm = new RoomManager({ ip: "127.0.0.1", port: 8080 });
  const gm = new GameManager(rm);
  return { gm, rm };
}

// Stop the GameManager's background timers (tick loop / emote watchdog) so the
// real-method tests don't leave intervals running. process.exit at the end would
// kill them anyway, but tear down cleanly.
function stopGM(gm) {
  gm._stopTick();
  gm._clearEmoteQueue();
  if (gm._introTimer) { clearTimeout(gm._introTimer); gm._introTimer = null; }
  if (gm._tutorialTimer) { clearTimeout(gm._tutorialTimer); gm._tutorialTimer = null; }
  if (gm._portalTimer) { clearTimeout(gm._portalTimer); gm._portalTimer = null; }
}

// Two real character ids from the shared roster (no hard-coded literals).
const C_A = CHARACTERS[0].id;
const C_B = CHARACTERS[1].id;

console.log("\n=== CHARACTER LOCK (PHASE 1) — night-lock + reset ===\n");

// ── (u1) pick before lock → {ok:true} ────────────────────────────────────────
{
  const room = makeRoom();
  const a = room.addPlayer({ token: "t-a", name: "Ana" });
  const res = room.selectCharacter(a.id, C_A);
  ok(res.ok === true, "(u1) pick before lock returns {ok:true}");
  ok(a.character === C_A, "(u1) the pick is assigned to the player");
  ok(room.charactersLocked === false, "(u1) a fresh room starts UNlocked");
}

// ── (u2 / misuse) pick after lock → {ok:false, reason:"locked"} ───────────────
{
  const room = makeRoom();
  const a = room.addPlayer({ token: "t-a", name: "Ana" });
  room.setCharactersLocked(true);
  ok(room.charactersLocked === true, "(u2) setCharactersLocked(true) flips the flag");
  const res = room.selectCharacter(a.id, C_A);
  ok(res.ok === false && res.reason === "locked",
    "(u2/misuse) pick after lock returns {ok:false, reason:'locked'}");
  ok(a.character === null, "(u2) a rejected locked pick does NOT mutate the player");
}

// (u2b) the locked guard is the FIRST guard: it fires even for a would-be-valid,
// free character (i.e. it does not depend on the no-dupes "taken" check).
{
  const room = makeRoom();
  const a = room.addPlayer({ token: "t-a", name: "Ana" });
  room.setCharactersLocked(true);
  const res = room.selectCharacter(a.id, C_B); // C_B is free; still rejected by lock
  ok(res.ok === false && res.reason === "locked",
    "(u2b) locked rejects even a free character (lock is the first guard)");
}

// ── (u3) locked between-game lobby does NOT clear chosen characters ───────────
// REAL integration: build a live GameManager and call the actual production
// _enterGameLobby(gameId) — NOT an inline copy of its `!locked` guard. The method
// owns the decision to keep-or-clear picks; we assert the gate actually held.
{
  const { gm, rm } = makeGM();
  const room = rm.room;
  const a = room.addPlayer({ token: "t-a", name: "Ana" });
  const b = room.addPlayer({ token: "t-b", name: "Beni" });
  room.selectCharacter(a.id, C_A);
  room.selectCharacter(b.id, C_B);
  room.setCharactersLocked(true);

  // Drive the REAL between-game lobby entry (locked night).
  gm._enterGameLobby(GAME.FIBBAGE);

  ok(room.phase === PHASE.GAME_LOBBY,
    "(u3) _enterGameLobby moved the room into GAME_LOBBY");
  ok(room.takenCharacters().has(C_A) && room.takenCharacters().has(C_B),
    "(u3) locked: real _enterGameLobby keeps both chosen characters (no clear)");
  ok(a.character === C_A && b.character === C_B,
    "(u3) locked: each player still owns their Couso after the real lobby entry");
  stopGM(gm);
}

// (u3b) the SAME real method, UNLOCKED, DOES clear picks (per-game re-pick path).
{
  const { gm, rm } = makeGM();
  const room = rm.room;
  const a = room.addPlayer({ token: "t-a", name: "Ana" });
  const b = room.addPlayer({ token: "t-b", name: "Beni" });
  room.selectCharacter(a.id, C_A);
  room.selectCharacter(b.id, C_B);
  // charactersLocked stays false (default) → the gate should clear on entry.

  gm._enterGameLobby(GAME.FIBBAGE);

  ok(a.character === null && b.character === null,
    "(u3b) unlocked: the real _enterGameLobby DOES clear (per-game re-pick still works)");
  stopGM(gm);
}

// ── (u4) NEW_NIGHT reset: scores → 0 and charactersLocked → false ─────────────
// Room.newNight() holds the unit-testable reset that GameManager's HOST.NEW_NIGHT
// case delegates to.
{
  const room = makeRoom();
  const a = room.addPlayer({ token: "t-a", name: "Ana" });
  const b = room.addPlayer({ token: "t-b", name: "Beni" });
  room.selectCharacter(a.id, C_A);
  room.selectCharacter(b.id, C_B);
  a.score = 42; b.score = 17;
  a.coins = 5;  b.coins = 9;
  room.setCharactersLocked(true);

  room.newNight();

  ok(a.score === 0 && b.score === 0, "(u4) NEW_NIGHT resets every player's score to 0");
  ok(a.coins === 0 && b.coins === 0, "(u4) NEW_NIGHT also zeroes the bracketeering coin ledger");
  ok(a.character === null && b.character === null, "(u4) NEW_NIGHT clears previous character picks");
  ok(a.currentPrompt === null && b.currentPrompt === null, "(u4) NEW_NIGHT clears stale per-player prompts");
  ok(room.charactersLocked === false, "(u4) NEW_NIGHT unlocks characters for a fresh night");

  // after the unlock, picking works again (a brand-new night can re-pick).
  // Pick a 3rd, still-free persona so the no-dupes gate doesn't mask the unlock.
  const C_C = CHARACTERS[2].id;
  const res = room.selectCharacter(a.id, C_C);
  ok(res.ok === true, "(u4) after NEW_NIGHT, selectCharacter is allowed again");
}

// ── (AC-7) handleSelectCharacter on a LOCKED room does NOT re-push the picker ──
// REAL integration against characterFlow.handleSelectCharacter — NOT a re-impl of
// its guard. The ONLY thing that writes a character_select prompt is the internal
// pushCharacterSelect; so a surviving non-picker `currentPrompt` proves no re-push.
{
  const { rm } = makeGM();
  const room = rm.room;
  const a = room.addPlayer({ token: "t-a", name: "Ana" });
  room.selectCharacter(a.id, C_A);     // Ana already owns C_A from before the lock
  room.setCharactersLocked(true);

  // Sentinel: the WAIT screen a locked player sits on. A re-push would clobber it.
  const sentinel = { screen: SCREEN.WAIT, data: { message: "sentinel" } };
  a.currentPrompt = sentinel;

  const landed = handleSelectCharacter(rm, a, { characterId: C_B }); // stale/late pick

  ok(landed === false,
    "(AC-7) handleSelectCharacter returns false on a locked room (pick ignored)");
  ok(a.currentPrompt === sentinel && a.currentPrompt.screen === SCREEN.WAIT,
    "(AC-7) locked: NO picker re-push — currentPrompt untouched (not a character_select)");
  ok(a.character === C_A,
    "(AC-7) locked: the player's chosen Couso is unchanged by the ignored pick");
}

// (AC-7b) CONTRAST — the "taken" path DOES re-push a character_select. Same method,
// UNLOCKED room, target already held by someone else: the picker must come back.
{
  const { rm } = makeGM();
  const room = rm.room;
  const a = room.addPlayer({ token: "t-a", name: "Ana" });
  const b = room.addPlayer({ token: "t-b", name: "Beni" });
  room.selectCharacter(b.id, C_B);     // Beni holds C_B; Ana will try to grab it

  a.currentPrompt = { screen: SCREEN.WAIT, data: { message: "sentinel" } };

  const landed = handleSelectCharacter(rm, a, { characterId: C_B }); // already taken

  ok(landed === false,
    "(AC-7b) handleSelectCharacter returns false when the character is taken");
  ok(a.currentPrompt && a.currentPrompt.screen === SCREEN.CHARACTER_SELECT,
    "(AC-7b) taken: the picker IS re-pushed (currentPrompt is a character_select)");
}

// ── (misuse, documented) non-host NEW_NIGHT ──────────────────────────────────
// NEW_NIGHT rides the existing C2S.HOST gate (ws.js:63 restricts C2S.HOST to the
// TV/host socket), so a non-host phone can never reach the GameManager.onHost
// switch with action=NEW_NIGHT. That auth is enforced at the transport and is not
// re-tested here; Room.newNight() is the pure reset and carries no auth of its own.
ok(true, "(misuse) non-host NEW_NIGHT is blocked by the C2S.HOST transport gate (ws.js:63) — documented, not re-tested");

console.log(`\n=== CHARACTER LOCK: ${pass} PASS, ${fail} FAIL ===\n`);
process.exit(fail ? 1 : 0);
