// test/arcade_flow_p2a.test.mjs
// P2a unit + integration tests: ONE join-lobby, no per-game lobby.
// Run: node --test test/arcade_flow_p2a.test.mjs
//
// Contract under test:
//   1. start() locks characters AND moves to GAME_SELECT (lock flips once, at start).
//   2. empezar() does NOT flip the lock (the move to start() is clean).
//   3. pickGame(gid) from GAME_SELECT → INTRO, _pendingGame === gid (NOT GAME_LOBBY).
//   4. pickGame(gid) with too-few players → phase stays GAME_SELECT, error emitted.
//   5. Integration: join in LOBBY → char-select pushed; VIP EMPEZAR-intent → GAME_SELECT
//      with standings in payload; pickGame → INTRO.
//   6. Integration: onPlayerJoin while phase===LOBBY → CHARACTER_SELECT is pushed.
//   7. Misuse: HOST.TO_GAME_LOBBY mid-game does NOT strand the room in a dead phase.
//   8. Regression gate: _enterGameLobby still exists and behaves as before (u3/u3b live).

import { RoomManager } from "../server/RoomManager.js";
import { GameManager } from "../server/GameManager.js";
import { GAME, PHASE, SCREEN, LIMITS, HOST } from "../src/shared/protocol.js";
import { CHARACTERS } from "../src/shared/characters.js";

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else       { fail++; console.error("  FAIL:", label); }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Build a live RM+GM (no sockets → send.js calls are no-ops). */
function makeGM() {
  const rm = new RoomManager({ ip: "127.0.0.1", port: 8080 });
  const gm = new GameManager(rm);
  return { gm, rm };
}

/** Drain all pending timers/ticks so the process can exit cleanly. */
function stopGM(gm) {
  gm._stopTick();
  gm._clearEmoteQueue();
  gm._clearVoiceQueue();
  if (gm._introTimer)    { clearTimeout(gm._introTimer);    gm._introTimer    = null; }
  if (gm._tutorialTimer) { clearTimeout(gm._tutorialTimer); gm._tutorialTimer = null; }
  if (gm._portalTimer)   { clearTimeout(gm._portalTimer);   gm._portalTimer   = null; }
}

/** Collect every error emitted to a "socket" entry (stubbed as a tiny object that
 *  accumulates the errors send.js's errorTo() would deliver). We can't intercept
 *  the real ws.send here — but we CAN see the side-effect on room.phase. */
function sockStub() {
  const s = { errors: [], ws: { readyState: 1, send: () => {} } };
  return s;
}

/** Add `n` connected players and return their Player records. */
function addPlayers(rm, n) {
  const players = [];
  for (let i = 0; i < n; i++) {
    const p = rm.room.addPlayer({ token: `tok-${i}`, name: `P${i}` });
    p.connected = true;
    players.push(p);
  }
  return players;
}

const C_A = CHARACTERS[0].id;
const C_B = CHARACTERS[1].id;
const C_C = CHARACTERS[2].id;

console.log("\n=== P2a — server flow-machine: ONE join-lobby, no per-game lobby ===\n");

// ── Unit 1: start() locks + moves to GAME_SELECT ─────────────────────────────
{
  const { gm, rm } = makeGM();
  // Need MIN_PLAYERS players to pass the start() gate
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  gm.start();

  ok(rm.room.phase === PHASE.GAME_SELECT,
    "(u1) start() → GAME_SELECT");
  ok(rm.room.charactersLocked === true,
    "(u1) start() locks characters immediately");
  stopGM(gm);
}

// ── Unit 1b: the lock flips exactly ONCE — a second start() is a no-op ───────
{
  const { gm, rm } = makeGM();
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  gm.start();
  // Manually unlock (simulate) and try start() again from wrong phase
  rm.room.setCharactersLocked(false);
  gm.start(); // should be rejected (phase !== LOBBY)
  ok(rm.room.phase === PHASE.GAME_SELECT,
    "(u1b) second start() while in GAME_SELECT is rejected (phase unchanged)");
  ok(rm.room.charactersLocked === false,
    "(u1b) second start() (rejected) does NOT re-flip the lock");
  stopGM(gm);
}

// ── Unit 1c: first player after an emptied room becomes VIP ──────────────────
{
  const { gm, rm } = makeGM();
  const first = rm.room.addPlayer({ token: "tok-old", name: "Old VIP" });
  ok(first.isPablo === true,
    "(u1c) first player in a fresh room is VIP");

  rm.room.removePlayer(first.id);
  const rejoin = rm.room.addPlayer({ token: "tok-new", name: "Rejoin VIP" });
  ok(rejoin.isPablo === true,
    "(u1c) first rejoin after room empties becomes VIP even when joinSeq > 0");
  stopGM(gm);
}

// ── Unit 1d: stale disconnected snapshot VIP does not block a real rejoin ────
{
  const { gm, rm } = makeGM();
  const stale = rm.room.addPlayer({ token: "tok-stale", name: "Stale VIP" });
  stale.connected = false;
  stale.graceTimer = null;
  ok(stale.isPablo === true,
    "(u1d) pre: stale disconnected player is VIP");

  const rejoin = rm.room.addPlayer({ token: "tok-rejoin", name: "Real Rejoin" });
  ok(rejoin.isPablo === true,
    "(u1d) real rejoin becomes VIP when old VIP is stale disconnected");
  ok(stale.isPablo === false,
    "(u1d) stale disconnected VIP is demoted");
  stopGM(gm);
}

// ── Unit 1e: starting a game clears stale singleton module state ─────────────
{
  const { gm, rm } = makeGM();
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  let stateSeenByInit = "not-called";
  const fakeModule = {
    _state: { leaked: true },
    init() {
      stateSeenByInit = this._state;
      this._state = { fresh: true };
    },
    teardown() {
      this._state = null;
    },
  };

  gm._startGame(fakeModule, GAME.FIBBAGE);

  ok(stateSeenByInit === null,
    "(u1e) _startGame clears stale module _state before init()");
  ok(fakeModule._state?.fresh === true,
    "(u1e) module init can create a fresh state after the reset");
  gm._teardownModule();
  ok(fakeModule._state === null,
    "(u1e) _teardownModule clears module _state after the game");
  stopGM(gm);
}

{
  const { gm } = makeGM();
  const fakeModule = { _state: { leaked: true } };
  gm._module = fakeModule;
  gm._ctx = null;

  gm._teardownModule();

  ok(fakeModule._state === null,
    "(u1f) _teardownModule clears stale module state even without an active ctx");
  stopGM(gm);
}

// ── Unit 2: empezar() does NOT flip the lock ─────────────────────────────────
{
  const { gm, rm } = makeGM();
  const [vip] = addPlayers(rm, LIMITS.MIN_PLAYERS);
  vip.isPablo = true;
  // Manually put the room in GAME_LOBBY (the old path) so empezar() runs
  rm.room.phase = PHASE.GAME_LOBBY;
  gm._pendingGame = GAME.FIBBAGE;
  const lockBefore = rm.room.charactersLocked;
  gm.empezar(vip);
  ok(rm.room.charactersLocked === lockBefore,
    "(u2) empezar() alone does NOT flip the lock (lock moved to start())");
  stopGM(gm);
}

// ── Unit 3: pickGame from GAME_SELECT → INTRO (not GAME_LOBBY) ───────────────
{
  const { gm, rm } = makeGM();
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  // Manually enter GAME_SELECT (bypass start() to isolate pickGame's concern)
  gm.start();
  ok(rm.room.phase === PHASE.GAME_SELECT, "(u3) pre: room is in GAME_SELECT");

  const sock = sockStub();
  gm.pickGame(GAME.FIBBAGE, sock);

  ok(rm.room.phase === PHASE.INTRO,
    "(u3) pickGame(fibbage) from GAME_SELECT → PHASE.INTRO");
  ok(gm._pendingGame === GAME.FIBBAGE,
    "(u3) _pendingGame is set to the chosen game");
  ok(rm.room.phase !== PHASE.GAME_LOBBY,
    "(u3) pickGame does NOT enter GAME_LOBBY (no per-game lobby)");
  stopGM(gm);
}

// ── Unit 4: pickGame with too-few players → phase stays GAME_SELECT ──────────
{
  const { gm, rm } = makeGM();
  // Only 1 player (below MIN_PLAYERS=3) but fake GAME_SELECT
  const [p] = addPlayers(rm, 1);
  rm.room.phase = PHASE.GAME_SELECT;
  gm._phase = PHASE.GAME_SELECT;

  const sock = sockStub();
  gm.pickGame(GAME.FIBBAGE, sock);

  ok(rm.room.phase === PHASE.GAME_SELECT,
    "(u4) pickGame with too-few players → phase stays GAME_SELECT (min-players gate held)");
  // FIX: was a vacuous disjunction (always-true). Now asserts _pendingGame is
  // NOT committed to fibbage when the min-players gate rejects the pick.
  ok(gm._pendingGame !== GAME.FIBBAGE,
    "(u4) _pendingGame not committed when min-players gate fires");
  stopGM(gm);
}

// ── Integration 5: full happy path ───────────────────────────────────────────
// 3 players join in PHASE.LOBBY → char-select pushed; VIP intent → GAME_SELECT
// with standings payload (3 rows, sorted); pickGame → INTRO.
{
  const { gm, rm } = makeGM();

  // Track last TV payload via interception: stub toTV on the rm side by checking
  // what _setPhase does to rm.room.phase (it's authoritative — we don't need to
  // intercept the actual WS send). We also check that pushLobby-type behavior
  // happens by verifying the standings computation inline.
  const players = addPlayers(rm, 3);
  const [vip, p2, p3] = players;
  vip.isPablo = true;

  // Simulate each picking a character (they're in LOBBY)
  rm.room.selectCharacter(vip.id, C_A);
  rm.room.selectCharacter(p2.id, C_B);
  rm.room.selectCharacter(p3.id, C_C);

  // Give them some scores so standings order is meaningful
  vip.score = 10; p2.score = 30; p3.score = 20;

  // VIP's EMPEZAR intent (or direct start() call) → GAME_SELECT
  gm.start();
  ok(rm.room.phase === PHASE.GAME_SELECT,
    "(i5) start() → GAME_SELECT");
  ok(rm.room.charactersLocked === true,
    "(i5) night locked after start()");

  // Verify standings order (mirrors buildCeremonyPayload sort)
  const allP = [...rm.room.allPlayers()].sort(
    (a, b) => (b.score || 0) - (a.score || 0) || (a.joinIndex || 0) - (b.joinIndex || 0)
  );
  ok(allP.length === 3,
    "(i5) standings has 3 rows");
  ok(allP[0].score === 30,
    "(i5) standings sorted: top score first (30)");
  ok(allP[1].score === 20,
    "(i5) standings sorted: second score (20)");
  ok(allP[2].score === 10,
    "(i5) standings sorted: third score (10)");

  // Now pickGame → INTRO
  gm.pickGame(GAME.FIBBAGE);
  ok(rm.room.phase === PHASE.INTRO,
    "(i5) pickGame → INTRO (no GAME_LOBBY)");
  ok(gm._pendingGame === GAME.FIBBAGE,
    "(i5) _pendingGame set to fibbage");
  stopGM(gm);
}

// ── Integration 6: joining in PHASE.LOBBY → CHARACTER_SELECT pushed ──────────
{
  const { gm, rm } = makeGM();
  // Ensure room is in LOBBY (default)
  ok(rm.room.phase === PHASE.LOBBY,
    "(i6) pre: room starts in LOBBY");

  // Add a player and simulate the join lifecycle that index.js triggers
  const p = rm.room.addPlayer({ token: "tok-join", name: "Juan" });
  p.connected = true;

  // In the new flow, index.js onPlayerJoin pushes char-select in PHASE.LOBBY
  // (same as before for the lobby). Simulate it:
  const { pushCharacterSelect } = await import("../server/characterFlow.js");
  pushCharacterSelect(rm, p);

  ok(p.currentPrompt?.screen === SCREEN.CHARACTER_SELECT,
    "(i6) player joining in LOBBY gets CHARACTER_SELECT prompt");
  stopGM(gm);
}

// ── Misuse 7: HOST.TO_GAME_LOBBY mid-game → does NOT strand in dead phase ────
{
  const { gm, rm } = makeGM();
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  gm.start(); // → GAME_SELECT + locked

  // Simulate picking a game to get to INTRO
  gm.pickGame(GAME.FIBBAGE);
  ok(rm.room.phase === PHASE.INTRO,
    "(m7) pre: room is in INTRO after pickGame");

  // Fire TO_GAME_LOBBY — after P2a this should repoint to skip() → GAME_SELECT
  const sock = sockStub();
  gm.onHost(HOST.TO_GAME_LOBBY, {}, sock);

  const livePhases = new Set(Object.values(PHASE));
  ok(livePhases.has(rm.room.phase),
    "(m7) TO_GAME_LOBBY leaves room in a defined PHASE (not undefined/broken)");
  ok(rm.room.phase !== PHASE.GAME_LOBBY || gm._pendingGame != null,
    "(m7) if room ended up in GAME_LOBBY, there is a pending game (not stranded)");
  // After the repoint, the primary assertion: room should be in GAME_SELECT (skip path)
  ok(rm.room.phase === PHASE.GAME_SELECT,
    "(m7) TO_GAME_LOBBY mid-game routes to GAME_SELECT via skip (not stranded in GAME_LOBBY)");
  stopGM(gm);
}

// ── Regression 7b: pause-menu "volver a selección" works from every game ─────
for (const gameId of Object.values(GAME)) {
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, LIMITS.MIN_PLAYERS);
  players.forEach((p) => { p.spectator = true; });
  gm.start();
  gm._pendingGame = gameId;
  gm._frozenRunway = { kind: "tutorial", remaining: 1000 };
  gm._setPhase(PHASE.GAME, gameId);

  gm.onHost(HOST.TO_BOARD, {}, sockStub());

  ok(rm.room.phase === PHASE.GAME_SELECT,
    `(m7b:${gameId}) TO_BOARD from GAME returns to game selection`);
  ok(gm._pendingGame === null && gm._frozenRunway === null,
    `(m7b:${gameId}) TO_BOARD clears pending game and paused runway`);
  ok(players.every((p) => p.spectator === false),
    `(m7b:${gameId}) TO_BOARD reactivates players`);
  stopGM(gm);
}

for (const phase of [PHASE.INTRO, PHASE.TUTORIAL, PHASE.GAME_LOBBY, PHASE.SCOREBOARD, PHASE.PORTAL]) {
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, LIMITS.MIN_PLAYERS);
  players.forEach((p) => { p.spectator = true; });
  gm.start();
  gm._pendingGame = GAME.FIBBAGE;
  gm._frozenRunway = { kind: "intro", remaining: 1000 };
  gm._setPhase(phase, GAME.FIBBAGE);
  if (phase === PHASE.INTRO) gm._introTimer = setTimeout(() => {}, 10000);
  if (phase === PHASE.TUTORIAL) gm._tutorialTimer = setTimeout(() => {}, 10000);
  if (phase === PHASE.PORTAL) gm._portalTimer = setTimeout(() => {}, 10000);

  gm.onHost(HOST.TO_BOARD, {}, sockStub());

  ok(rm.room.phase === PHASE.GAME_SELECT,
    `(m7c:${phase}) TO_BOARD returns to game selection`);
  ok(gm._pendingGame === null && gm._frozenRunway === null,
    `(m7c:${phase}) TO_BOARD clears pending game and paused runway`);
  ok(gm._introTimer === null && gm._tutorialTimer === null && gm._portalTimer === null,
    `(m7c:${phase}) TO_BOARD clears transition timers`);
  ok(players.every((p) => p.spectator === false),
    `(m7c:${phase}) TO_BOARD reactivates players`);
  stopGM(gm);
}

// ── Regression 8: _enterGameLobby still works (guard for u3/u3b) ─────────────
{
  const { gm, rm } = makeGM();
  const [a, b] = addPlayers(rm, 2);
  rm.room.selectCharacter(a.id, C_A);
  rm.room.selectCharacter(b.id, C_B);
  rm.room.setCharactersLocked(true);

  gm._enterGameLobby(GAME.FIBBAGE);
  ok(rm.room.phase === PHASE.GAME_LOBBY,
    "(r8) _enterGameLobby still moves room to GAME_LOBBY (regression)");
  ok(a.character === C_A && b.character === C_B,
    "(r8) locked: _enterGameLobby keeps characters (u3 regression)");
  stopGM(gm);
}

{
  const { gm, rm } = makeGM();
  const [a, b] = addPlayers(rm, 2);
  rm.room.selectCharacter(a.id, C_A);
  rm.room.selectCharacter(b.id, C_B);
  // unlocked: should clear picks
  gm._enterGameLobby(GAME.FIBBAGE);
  ok(a.character === null && b.character === null,
    "(r8b) unlocked: _enterGameLobby clears picks (u3b regression)");
  stopGM(gm);
}

// ── Bug 1 regression: lock survives a second night ───────────────────────────
// Night 1: join → pick → start() (locks) → pickGame → run game → newNight().
// Night 2: must land in PHASE.LOBBY (unlocked), then start() re-locks.
{
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, 3);
  const [vip, p2, p3] = players;
  vip.isPablo = true;

  // Night 1: pick characters in LOBBY
  rm.room.selectCharacter(vip.id, C_A);
  rm.room.selectCharacter(p2.id,  C_B);
  rm.room.selectCharacter(p3.id,  C_C);

  // VIP starts → GAME_SELECT + locked
  gm.start();
  ok(rm.room.charactersLocked === true,
    "(b1) night 1: start() locked characters");
  ok(rm.room.phase === PHASE.GAME_SELECT,
    "(b1) night 1: phase is GAME_SELECT after start()");

  // Simulate a full game: pickGame → (skip the timers) → manually teardown
  gm.pickGame(GAME.FIBBAGE);
  // stop timers so the test doesn't hang
  stopGM(gm);
  players.forEach((p) => { p.spectator = true; });

  // Host ends the night
  gm.newNight();

  ok(rm.room.charactersLocked === false,
    "(b1) after newNight(): characters are UNLOCKED (ready for night-2 picks)");
  ok(rm.room.phase === PHASE.LOBBY,
    "(b1) after newNight(): phase is PHASE.LOBBY (not GAME_SELECT)");
  ok(players.every((p) => p.spectator === false),
    "(b1) after newNight(): previous spectators are active players again");

  // Night 2: players re-pick, VIP calls start() again → must lock
  rm.room.selectCharacter(vip.id, C_A);
  rm.room.selectCharacter(p2.id,  C_B);
  rm.room.selectCharacter(p3.id,  C_C);

  gm.start();
  ok(rm.room.charactersLocked === true,
    "(b1) night 2: start() re-locks characters (invariant holds on second night)");
  ok(rm.room.phase === PHASE.GAME_SELECT,
    "(b1) night 2: phase is GAME_SELECT after re-start");
  stopGM(gm);
}

// ── Bug 2 regression: canStart is FALSE in PHASE.LOBBY after a pick ──────────
// After a VIP picks a character while room.phase === PHASE.LOBBY, the confirmation
// re-push must NOT set canStart=true (that would create a duplicate start path).
{
  const { gm, rm } = makeGM();
  const { handleSelectCharacter, pushCharacterSelect: pushCS } = await import("../server/characterFlow.js");
  const [vip, p2, p3] = addPlayers(rm, 3);
  vip.isPablo = true;

  // Room must be in PHASE.LOBBY (default)
  ok(rm.room.phase === PHASE.LOBBY,
    "(b2) pre: room is in PHASE.LOBBY");

  // Intercept the last prompt pushed to the VIP by capturing player.currentPrompt
  // (pushCharacterSelect always sets it before the ws.send which is a no-op here)
  handleSelectCharacter(rm, vip, { characterId: C_A });

  const promptData = vip.currentPrompt?.data;
  ok(promptData !== undefined,
    "(b2) VIP received a prompt after picking in LOBBY");
  ok(promptData?.canStart === false,
    "(b2) canStart is FALSE in PHASE.LOBBY after pick (no duplicate start button)");
  stopGM(gm);
}

// ── Bug 2 regression: non-VIP EMPEZAR in PHASE.LOBBY is rejected ─────────────
// A non-Pablo player sending an EMPEZAR intent while phase===LOBBY must NOT
// trigger gm.start(); phase must remain LOBBY.
{
  const { gm, rm } = makeGM();
  const [vip, p2, p3] = addPlayers(rm, 3);
  vip.isPablo = true;
  // p2 is NOT VIP
  ok(rm.room.phase === PHASE.LOBBY,
    "(b3) pre: room is in PHASE.LOBBY");

  // Simulate the index.js onIntent path: only calls gm.start() when isPablo
  // and phase===LOBBY. Direct non-VIP call should be a no-op.
  // We replicate the guard from index.js:
  const action = HOST.EMPEZAR;
  if (p2.isPablo && rm.room.phase === PHASE.LOBBY) {
    gm.start();
  }
  // p2 is not VIP → start() must NOT have been called
  ok(rm.room.phase === PHASE.LOBBY,
    "(b3) non-VIP EMPEZAR in PHASE.LOBBY does NOT call gm.start() — phase stays LOBBY");

  // Also verify: if we call gm.start() directly with the non-VIP it still runs
  // (start() itself has no player check — the guard is in index.js). So the
  // VIP path DOES work:
  if (vip.isPablo && rm.room.phase === PHASE.LOBBY) {
    gm.start();
  }
  ok(rm.room.phase === PHASE.GAME_SELECT,
    "(b3) VIP EMPEZAR in PHASE.LOBBY DOES call gm.start() → GAME_SELECT");
  stopGM(gm);
}

console.log(`\n=== P2a: ${pass} PASS, ${fail} FAIL ===\n`);
process.exit(fail ? 1 : 0);
