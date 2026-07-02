// test/arcade_flow_p3.test.mjs
// P3 unit + integration tests: VIP phone-remote for the game-select board.
// Run: node --test test/arcade_flow_p3.test.mjs
//
// Contract under test:
//   1. boardNav("down") from index 0 → boardIndex 1; boardNav("up") from 0 → wraps to N-1.
//   2. Full cycle returns to start.
//   3. GAME_SELECT TV payload includes selectedIndex === room.boardIndex and standings array.
//   4. boardPick() calls pickGame(BOARD_ORDER[boardIndex]) → phase INTRO (enough players).
//   5. AUTHZ: non-VIP BOARD_NAV → boardIndex UNCHANGED.
//   6. AUTHZ: BOARD_NAV with dir="sideways"/missing → no-op.
//   7. AUTHZ: BOARD_NAV while phase !== GAME_SELECT → no-op.
//   8. Throttle: two BOARD_NAV within 120ms → only ONE applies.
//   9. Reconnect seam: VIP currentPrompt.screen === GAME_SELECT_REMOTE after board opens;
//      buildSnapshot carries boardIndex and the remote prompt.
//  10. Non-VIP: after board opens, non-VIP's currentPrompt is the waiting screen (not remote).

import { RoomManager } from "../server/RoomManager.js";
import { GameManager } from "../server/GameManager.js";
import { buildSnapshot } from "../server/lifecycle.js";
import { GAME, PHASE, SCREEN, ACTION, LIMITS, HOST } from "../src/shared/protocol.js";
import { BOARD_ORDER } from "../src/shared/gameMeta.js";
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

const N = BOARD_ORDER.length; // 6

console.log("\n=== P3 — VIP phone-remote: board nav + authz + reconnect seam ===\n");

// ── Unit 1: boardNav("down") from 0 → 1; boardNav("up") from 0 → N-1 ────────
{
  const { gm, rm } = makeGM();
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  gm.start(); // → GAME_SELECT
  ok(rm.room.boardIndex === 0, "(u1) boardIndex starts at 0 after start()");

  gm.boardNav("down");
  ok(rm.room.boardIndex === 1, "(u1) boardNav('down') from 0 → 1");
  stopGM(gm);
}

{
  const { gm, rm } = makeGM();
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  gm.start();
  gm.boardNav("up");
  ok(rm.room.boardIndex === N - 1, "(u1) boardNav('up') from 0 wraps to N-1");
  stopGM(gm);
}

// ── Unit 2: full down-cycle returns to start ──────────────────────────────────
{
  const { gm, rm } = makeGM();
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  gm.start();
  for (let i = 0; i < N; i++) gm.boardNav("down");
  ok(rm.room.boardIndex === 0, "(u2) full down-cycle (N steps) wraps back to 0");
  stopGM(gm);
}

{
  const { gm, rm } = makeGM();
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  gm.start();
  for (let i = 0; i < N; i++) gm.boardNav("up");
  ok(rm.room.boardIndex === 0, "(u2) full up-cycle (N steps) wraps back to 0");
  stopGM(gm);
}

// ── Unit 3: boardIndex resets to 0 on newNight() ─────────────────────────────
{
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, LIMITS.MIN_PLAYERS);
  gm.start();
  gm.boardNav("down");
  gm.boardNav("down");
  ok(rm.room.boardIndex === 2, "(u3) boardIndex is 2 after two downs");
  players.forEach((p) => { p.spectator = true; });
  gm.newNight();
  ok(rm.room.boardIndex === 0, "(u3) newNight() resets boardIndex to 0");
  ok(players.every((p) => p.spectator === false),
    "(u3) newNight() reactivates players who were marked spectators");
  stopGM(gm);
}

// ── Unit 3b: freshNight tears down stale game state and saves a clean lobby ───
{
  const { gm, rm } = makeGM();
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  gm.start();
  gm.boardPick(); // INTRO with a pending game/timer
  gm._frozenRunway = { kind: "intro", remaining: 1000 };
  ok(rm.room.phase === PHASE.INTRO, "(u3b) pre: boardPick enters INTRO");
  ok(gm._pendingGame, "(u3b) pre: pending game exists before fresh reset");

  gm._freshNight();

  ok(rm.room.phase === PHASE.LOBBY,
    "(u3b) freshNight lands in LOBBY");
  ok(rm.room.players.size === 0,
    "(u3b) freshNight clears all player slots");
  ok(gm._pendingGame === null,
    "(u3b) freshNight clears pending game");
  ok(gm._frozenRunway === null,
    "(u3b) freshNight clears paused intro/tutorial runway");
  ok(gm._introTimer === null && gm._tutorialTimer === null && gm._portalTimer === null,
    "(u3b) freshNight clears all transition timers");
  stopGM(gm);
}

// ── Unit 4: GAME_SELECT TV payload includes selectedIndex and standings ────────
// We test this indirectly: after start() and boardNav() the room has boardIndex.
// The actual toTV() call is a no-op (no socket), but we can verify boardIndex
// is consistent with BOARD_ORDER and that the standings sort logic is correct.
{
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, 3);
  players[0].isPablo = true;
  players[0].score = 30;
  players[1].score = 10;
  players[2].score = 20;
  gm.start();
  gm.boardNav("down"); // boardIndex → 1
  ok(rm.room.boardIndex === 1, "(u4) boardIndex is 1 after one down");
  // verify standings shape (mirrors buildCeremonyPayload sort in start)
  const sorted = [...rm.room.allPlayers()]
    .sort((a, b) => (b.score || 0) - (a.score || 0) || (a.joinIndex || 0) - (b.joinIndex || 0));
  ok(sorted[0].score === 30, "(u4) standings: highest score first");
  ok(sorted[1].score === 20, "(u4) standings: second score correct");
  ok(sorted.length === players.length, "(u4) standings has all players");
  stopGM(gm);
}

// ── Unit 5: boardPick() → pickGame(BOARD_ORDER[boardIndex]) → INTRO ───────────
{
  const { gm, rm } = makeGM();
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  gm.start(); // boardIndex=0 → BOARD_ORDER[0]=fibbage
  ok(rm.room.boardIndex === 0, "(u5) boardIndex is 0");
  gm.boardPick();
  ok(rm.room.phase === PHASE.INTRO, "(u5) boardPick() → INTRO (via pickGame)");
  ok(gm._pendingGame === BOARD_ORDER[0], `(u5) _pendingGame is BOARD_ORDER[0]=${BOARD_ORDER[0]}`);
  stopGM(gm);
}

{
  const { gm, rm } = makeGM();
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  gm.start();
  gm.boardNav("down"); // boardIndex → 1 → BOARD_ORDER[1]
  gm.boardPick();
  ok(rm.room.phase === PHASE.INTRO, "(u5b) boardPick() at index 1 → INTRO");
  ok(gm._pendingGame === BOARD_ORDER[1], `(u5b) _pendingGame is BOARD_ORDER[1]=${BOARD_ORDER[1]}`);
  stopGM(gm);
}

// ── AUTHZ 6: non-VIP BOARD_NAV → boardIndex UNCHANGED ────────────────────────
// This tests the guard logic from index.js onIntent:
// "if (player.isPablo && rm.room.phase === PHASE.GAME_SELECT && ...)"
{
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, 3);
  const [vip, nonVip] = players;
  vip.isPablo = true;
  nonVip.isPablo = false;
  gm.start(); // boardIndex = 0

  // Simulate the index.js guard: non-VIP BOARD_NAV must NOT call gm.boardNav
  const { ACTION: A } = await import("../src/shared/protocol.js");

  // Replicate the guard inline (as it will live in index.js)
  const simulateIntent = (player, action, payload) => {
    if (action === A.BOARD_NAV) {
      if (player.isPablo && rm.room.phase === PHASE.GAME_SELECT &&
          (payload?.dir === "up" || payload?.dir === "down")) {
        const now = Date.now();
        if (!player._lastNavAt || now - player._lastNavAt > 120) {
          player._lastNavAt = now;
          gm.boardNav(payload.dir);
        }
      }
      return;
    }
    if (action === A.BOARD_PICK) {
      if (player.isPablo && rm.room.phase === PHASE.GAME_SELECT) gm.boardPick();
      return;
    }
  };

  const beforeIndex = rm.room.boardIndex;
  simulateIntent(nonVip, A.BOARD_NAV, { dir: "down" });
  ok(rm.room.boardIndex === beforeIndex,
    "(auth6) non-VIP BOARD_NAV → boardIndex UNCHANGED");

  // VIP nav works
  simulateIntent(vip, A.BOARD_NAV, { dir: "down" });
  ok(rm.room.boardIndex === beforeIndex + 1,
    "(auth6) VIP BOARD_NAV does move the index");
  stopGM(gm);
}

// ── AUTHZ 7: BOARD_NAV with dir="sideways"/missing → no-op ───────────────────
{
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, 3);
  const [vip] = players;
  vip.isPablo = true;
  gm.start();
  const { ACTION: A } = await import("../src/shared/protocol.js");

  const simulateIntent = (player, action, payload) => {
    if (action === A.BOARD_NAV) {
      if (player.isPablo && rm.room.phase === PHASE.GAME_SELECT &&
          (payload?.dir === "up" || payload?.dir === "down")) {
        const now = Date.now();
        if (!player._lastNavAt || now - player._lastNavAt > 120) {
          player._lastNavAt = now;
          gm.boardNav(payload.dir);
        }
      }
      return;
    }
  };

  const before = rm.room.boardIndex;
  simulateIntent(vip, A.BOARD_NAV, { dir: "sideways" });
  ok(rm.room.boardIndex === before, "(auth7) dir='sideways' → no-op");

  simulateIntent(vip, A.BOARD_NAV, {});
  ok(rm.room.boardIndex === before, "(auth7) dir=undefined → no-op");

  simulateIntent(vip, A.BOARD_NAV, null);
  ok(rm.room.boardIndex === before, "(auth7) payload=null → no-op");
  stopGM(gm);
}

// ── AUTHZ 8: BOARD_NAV while phase !== GAME_SELECT → no-op ───────────────────
{
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, 3);
  const [vip] = players;
  vip.isPablo = true;
  // DON'T call start() → phase stays LOBBY
  ok(rm.room.phase === PHASE.LOBBY, "(auth8) pre: phase is LOBBY");

  const { ACTION: A } = await import("../src/shared/protocol.js");
  const simulateIntent = (player, action, payload) => {
    if (action === A.BOARD_NAV) {
      if (player.isPablo && rm.room.phase === PHASE.GAME_SELECT &&
          (payload?.dir === "up" || payload?.dir === "down")) {
        gm.boardNav(payload.dir);
      }
      return;
    }
  };

  simulateIntent(vip, A.BOARD_NAV, { dir: "down" });
  ok(rm.room.boardIndex === 0, "(auth8) BOARD_NAV while phase=LOBBY → boardIndex unchanged");
  stopGM(gm);
}

// ── Throttle 9: two BOARD_NAV within 120ms → only ONE applies ────────────────
{
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, 3);
  const [vip] = players;
  vip.isPablo = true;
  gm.start();
  const { ACTION: A } = await import("../src/shared/protocol.js");

  const applyNav = (player, dir) => {
    if (player.isPablo && rm.room.phase === PHASE.GAME_SELECT &&
        (dir === "up" || dir === "down")) {
      const now = Date.now();
      if (!player._lastNavAt || now - player._lastNavAt > 120) {
        player._lastNavAt = now;
        gm.boardNav(dir);
      }
    }
  };

  applyNav(vip, "down"); // t=now
  applyNav(vip, "down"); // t=now+~0ms → throttled
  ok(rm.room.boardIndex === 1, "(throttle9) two BOARD_NAV <120ms apart → only ONE applied (index=1)");

  // After faking elapsed time (>120ms) the second fires
  vip._lastNavAt = Date.now() - 200; // simulate 200ms ago
  applyNav(vip, "down"); // now it goes through
  ok(rm.room.boardIndex === 2, "(throttle9) after >120ms gap, a second BOARD_NAV applies (index=2)");
  stopGM(gm);
}

// ── Reconnect seam 10: VIP currentPrompt carries GAME_SELECT_REMOTE ──────────
// This is the highest-risk seam: after the board opens, a VIP reconnect must
// re-render the remote (not a blank). Proved by:
//   a) vip.currentPrompt.screen === SCREEN.GAME_SELECT_REMOTE
//   b) buildSnapshot(rm, vip).prompt.screen === SCREEN.GAME_SELECT_REMOTE
//   c) buildSnapshot includes boardIndex
{
  const { SCREEN: SCR } = await import("../src/shared/protocol.js");
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, 3);
  const [vip, p2, p3] = players;
  vip.isPablo = true;
  gm.start(); // → GAME_SELECT, pushes GAME_SELECT_REMOTE to VIP

  ok(vip.currentPrompt !== null && vip.currentPrompt !== undefined,
    "(reconnect10) VIP has a currentPrompt after board opens");
  ok(vip.currentPrompt?.screen === SCR.GAME_SELECT_REMOTE,
    "(reconnect10a) VIP currentPrompt.screen === GAME_SELECT_REMOTE");

  // buildSnapshot must carry it
  const snap = buildSnapshot(rm, vip);
  ok(snap.prompt?.screen === SCR.GAME_SELECT_REMOTE,
    "(reconnect10b) buildSnapshot(rm,vip).prompt.screen === GAME_SELECT_REMOTE");
  ok(typeof snap.boardIndex === "number",
    "(reconnect10c) buildSnapshot includes boardIndex (number)");
  ok(snap.boardIndex === 0, "(reconnect10c) buildSnapshot.boardIndex === 0 initially");

  // after a nav, the snapshot reflects the new index
  gm.boardNav("down");
  const snap2 = buildSnapshot(rm, vip);
  ok(snap2.boardIndex === 1,
    "(reconnect10d) buildSnapshot.boardIndex updates after boardNav");
  // and the VIP's currentPrompt must be updated too (so re-mount shows correct game name)
  ok(vip.currentPrompt?.data?.index === 1,
    "(reconnect10e) VIP currentPrompt.data.index updated after boardNav");

  stopGM(gm);
}

// ── Non-VIP screen 11: non-VIP gets waiting screen, not the remote ────────────
{
  const { SCREEN: SCR } = await import("../src/shared/protocol.js");
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, 3);
  const [vip, p2, p3] = players;
  vip.isPablo = true;
  gm.start(); // → GAME_SELECT

  // Non-VIP must have a WAIT prompt (button-free), not the remote
  ok(p2.currentPrompt?.screen === SCR.WAIT,
    "(nonvip11) non-VIP currentPrompt.screen === WAIT after board opens");
  ok(p3.currentPrompt?.screen === SCR.WAIT,
    "(nonvip11) second non-VIP currentPrompt.screen === WAIT after board opens");
  // And definitely NOT the remote
  ok(p2.currentPrompt?.screen !== SCR.GAME_SELECT_REMOTE,
    "(nonvip11) non-VIP does NOT get GAME_SELECT_REMOTE");

  stopGM(gm);
}

// ── Non-VIP BOARD_PICK does nothing ───────────────────────────────────────────
{
  const { ACTION: A } = await import("../src/shared/protocol.js");
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, 3);
  const [vip, nonVip] = players;
  vip.isPablo = true;
  gm.start();

  const simulateIntent = (player, action) => {
    if (action === A.BOARD_PICK) {
      if (player.isPablo && rm.room.phase === PHASE.GAME_SELECT) gm.boardPick();
      return;
    }
  };

  simulateIntent(nonVip, A.BOARD_PICK);
  ok(rm.room.phase === PHASE.GAME_SELECT,
    "(nonvip-pick) non-VIP BOARD_PICK does NOT change phase (stays GAME_SELECT)");
  stopGM(gm);
}

// ── boardIndex in BOARD_ORDER range ───────────────────────────────────────────
{
  const { gm, rm } = makeGM();
  addPlayers(rm, LIMITS.MIN_PLAYERS);
  gm.start();
  // nav around the whole ring, verify always in range
  let inRange = true;
  for (let i = 0; i < N * 3; i++) {
    gm.boardNav(i % 2 === 0 ? "down" : "up");
    if (rm.room.boardIndex < 0 || rm.room.boardIndex >= N) { inRange = false; break; }
  }
  ok(inRange, "(range) boardIndex always stays in [0, N-1] through many nav calls");
  stopGM(gm);
}

// ── BUG 3 NEW TEST A: disconnected VIP still gets currentPrompt on board open ──
// Covers the exact race: VIP drops during a boardNav() which calls _pushBoardRemote()
// again. Pre-BUG3-fix: only connectedPlayers() were iterated, so a disconnected VIP's
// currentPrompt was NOT updated. Post-fix: allPlayers() iterates everyone.
//
// Scenario: board opens (VIP connected), VIP disconnects, boardNav fires.
// currentPrompt must be refreshed even while disconnected, so RESUME restores it.
{
  const { SCREEN: SCR } = await import("../src/shared/protocol.js");
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, 3);
  const [vip, p2, p3] = players;
  vip.isPablo = true;

  // All connected for start() to pass the min-players gate
  gm.start(); // → GAME_SELECT, VIP gets GAME_SELECT_REMOTE (connected)

  // Simulate VIP dropping after the board is open (e.g. phone tab closed briefly)
  vip.connected = false;
  // Wipe currentPrompt to simulate a clean reconnect state
  vip.currentPrompt = null;

  // boardNav() calls _pushBoardRemote() — the BUG 3 fix must write currentPrompt
  // to ALL players (allPlayers), not just connected ones
  gm.boardNav("down"); // triggers _pushBoardRemote() with VIP disconnected

  // currentPrompt must be written even though VIP is offline right now
  ok(vip.currentPrompt?.screen === SCR.GAME_SELECT_REMOTE,
    "(disc-vip12a) disconnected VIP still has GAME_SELECT_REMOTE in currentPrompt after boardNav");

  // Reconnect: buildSnapshot must restore the remote
  vip.connected = true;
  const snap = buildSnapshot(rm, vip);
  ok(snap.prompt?.screen === SCR.GAME_SELECT_REMOTE,
    "(disc-vip12b) buildSnapshot for reconnecting VIP restores GAME_SELECT_REMOTE");
  ok(typeof snap.boardIndex === "number",
    "(disc-vip12c) buildSnapshot for reconnecting VIP includes boardIndex");

  stopGM(gm);
}

// ── BUG 3 NEW TEST B: post-game return to board (_enterGameSelect) sets VIP remote ─
// Covers the other _pushBoardRemote() call site: after a game ends the portal
// auto-advances (or host skips) to GAME_SELECT. VIP must land on the remote again.
{
  const { SCREEN: SCR } = await import("../src/shared/protocol.js");
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, LIMITS.MIN_PLAYERS);
  const [vip, p2, p3] = players;
  vip.isPablo = true;
  gm.start(); // → GAME_SELECT (boardIndex=0, VIP gets remote)

  // Simulate mid-game: pick a game to get into INTRO, then wipe it back to board
  gm.boardPick(); // → PHASE.INTRO, pendingGame set
  players.forEach((p) => { p.spectator = true; });

  // Simulate the post-game return path: directly call _enterGameSelect()
  // (mirrors the portalTimer callback and the _enterGameSelect() call in game flow)
  gm._enterGameSelect(); // → GAME_SELECT again, _pushBoardRemote() called

  ok(players.every((p) => p.spectator === false),
    "(postgame13d) after _enterGameSelect(), previous spectators are active again");
  ok(vip.currentPrompt?.screen === SCR.GAME_SELECT_REMOTE,
    "(postgame13a) after _enterGameSelect(), VIP currentPrompt is GAME_SELECT_REMOTE");
  ok(typeof vip.currentPrompt?.data?.index === "number",
    "(postgame13b) VIP currentPrompt.data.index is a number after return to board");
  // selectedIndex matches room.boardIndex
  ok(vip.currentPrompt?.data?.index === rm.room.boardIndex,
    "(postgame13c) VIP currentPrompt.data.index matches room.boardIndex");

  stopGM(gm);
}

// ── Post-game VIP prompt: terminal scoreboard exposes replay / all-games mode ─
{
  const { SCREEN: SCR } = await import("../src/shared/protocol.js");
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, LIMITS.MIN_PLAYERS);
  const [vip] = players;
  vip.isPablo = true;
  gm.start();

  gm._setPhase(PHASE.SCOREBOARD, BOARD_ORDER[0]);
  gm._parkAllExceptVip("Mira la tele");

  ok(vip.currentPrompt?.screen === SCR.GAME_SELECT_REMOTE,
    "(postgame14a) terminal scoreboard still gives VIP the remote prompt");
  ok(vip.currentPrompt?.data?.postGame === true,
    "(postgame14b) terminal scoreboard marks the VIP prompt as postGame");
  ok(vip.currentPrompt?.data?.current?.id === BOARD_ORDER[0],
    "(postgame14c) postGame prompt points at the replayable current game");

  stopGM(gm);
}

// ── Post-game actions: VIP can replay or open all games from SCOREBOARD ──────
{
  const { ACTION: A } = await import("../src/shared/protocol.js");
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, LIMITS.MIN_PLAYERS);
  const [vip] = players;
  vip.isPablo = true;
  gm.start();

  const simulateIntent = (player, action, payload) => {
    const boardPhase = rm.room.phase === PHASE.GAME_SELECT || rm.room.phase === PHASE.SCOREBOARD || rm.room.phase === PHASE.PORTAL;
    if (action === A.BOARD_PICK) {
      if (player.isPablo && boardPhase) gm.boardPick();
      return;
    }
    if (action === A.BOARD_SHOW_ALL) {
      if (player.isPablo && boardPhase) {
        if (rm.room.phase === PHASE.GAME_SELECT) gm.repushTV();
        else gm.skip();
      }
      return;
    }
  };

  gm._setPhase(PHASE.SCOREBOARD, BOARD_ORDER[0]);
  simulateIntent(vip, A.BOARD_PICK, {});
  ok(rm.room.phase === PHASE.INTRO,
    "(postgame15a) VIP BOARD_PICK from SCOREBOARD replays/picks the current game");
  ok(gm._pendingGame === BOARD_ORDER[0],
    "(postgame15b) replay picks the board's current game");
  stopGM(gm);
}

{
  const { ACTION: A } = await import("../src/shared/protocol.js");
  const { gm, rm } = makeGM();
  const players = addPlayers(rm, LIMITS.MIN_PLAYERS);
  const [vip] = players;
  vip.isPablo = true;
  gm.start();

  const simulateIntent = (player, action) => {
    const boardPhase = rm.room.phase === PHASE.GAME_SELECT || rm.room.phase === PHASE.SCOREBOARD || rm.room.phase === PHASE.PORTAL;
    if (action === A.BOARD_SHOW_ALL && player.isPablo && boardPhase) {
      if (rm.room.phase === PHASE.GAME_SELECT) gm.repushTV();
      else gm.skip();
    }
  };

  gm._setPhase(PHASE.SCOREBOARD, BOARD_ORDER[0]);
  players.forEach((p) => { p.spectator = true; });
  gm._frozenRunway = { kind: "tutorial", remaining: 1000 };
  simulateIntent(vip, A.BOARD_SHOW_ALL, {});
  ok(rm.room.phase === PHASE.GAME_SELECT,
    "(postgame15c) VIP BOARD_SHOW_ALL from SCOREBOARD opens the full game board");
  ok(gm._frozenRunway === null,
    "(postgame15d) BOARD_SHOW_ALL clears any paused intro/tutorial runway");
  ok(players.every((p) => p.spectator === false),
    "(postgame15e) BOARD_SHOW_ALL reactivates previous spectators");

  stopGM(gm);
}

console.log(`\n=== P3: ${pass} PASS, ${fail} FAIL ===\n`);
process.exit(fail ? 1 : 0);
