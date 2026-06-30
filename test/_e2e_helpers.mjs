// Shared E2E harness helpers — extracted from the proven fibbage_e2e pattern.
// Every per-game *_e2e.mjs imports these so the boilerplate (socket client, the
// non-destructive inbox/until poller, the JOIN flow, and the corrected
// intro→tutorial→game runway with the VIP tutorial-skip) lives in ONE place.
//
// Topology each harness builds: 1 TV (host socket) + 3 phones (real Spanish names).
// The arcade flow inserts INTRO (≈2s sting) → TUTORIAL (12s hold) between
// HOST.PICK_GAME and the actual game. The VIP phone (player.isPablo) sends
// HOST.SKIP_TUTORIAL as a C2S.INTENT (index.js:212) to start the round immediately.
import WebSocket from "ws";
import { msg, parse, C2S, S2C, ROLE, HOST } from "../src/shared/protocol.js";

export const URL = process.env.E2E_URL || "ws://127.0.0.1:8080/ws";
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Tiny pass/fail tally shared by every harness.
export function makeScore() {
  const s = { pass: 0, fail: 0 };
  const ok = (c, m) => {
    if (c) { s.pass++; console.log("  ✓", m); }
    else { s.fail++; console.log("  ✗ FAIL:", m); }
  };
  return { s, ok };
}

// A single socket client with a NON-destructive inbox + `until` poller.
// `until` returns the FIRST message of type t matching pred that has EVER arrived
// (idempotent — correct for our monotonic phase flow). Tolerant signature: a few
// call sites pass an extra `() => true` before the timeout; if `timeout` lands as a
// function we shift the real numeric timeout in from `extra`.
export function client() {
  const ws = new WebSocket(URL);
  const inbox = [];
  ws.on("message", (r) => { const m = parse(r.toString()); if (m) inbox.push(m); });
  const send = (t, d) => ws.send(msg(t, d));
  const open = () => new Promise((r) => ws.on("open", r));
  const until = async (t, pred = () => true, timeout = 9000, extra) => {
    if (typeof timeout === "function") timeout = typeof extra === "number" ? extra : 9000;
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const m = inbox.find((x) => x.t === t && pred(x));
      if (m) return m;
      await wait(25);
    }
    return null;
  };
  return { ws, send, open, until, inbox };
}

/**
 * Stand up a TV + N phones, join the lobby, make phones[0] the VIP, then drive the
 * INTRO→TUTORIAL→GAME runway for `game`, skipping the tutorial via the VIP.
 *
 * @param {object}   opts
 * @param {string}   opts.game   GAME id (e.g. "split_the_room")
 * @param {string[]} opts.names  phone names (defaults to 3 Spanish names)
 * @param {(c,m)=>void} opts.ok  the harness's assert fn
 * @returns {{ tv, phones, vip, CODE }}
 */
export async function bootToGame({ game, names = ["Lucía", "Diego", "Carmen"], ok }) {
  // TV (host)
  const tv = client(); await tv.open();
  tv.send(C2S.HELLO, { role: ROLE.TV });
  const tvw = await tv.until(S2C.WELCOME);
  const CODE = tvw.d.roomCode;
  ok(CODE, "TV welcome, code " + CODE);

  // Phones join the lobby.
  const phones = [];
  for (const name of names) {
    const p = client(); await p.open();
    p.send(C2S.HELLO, { role: ROLE.PLAYER });
    await p.until(S2C.WELCOME);
    p.send(C2S.JOIN, { name, roomCode: CODE });
    const w = await p.until(S2C.WELCOME, (m) => m.d.you);
    p.id = w.d.you.id; p.name = name;
    phones.push(p);
  }
  ok(phones.length === names.length, `${phones.length} phones joined`);

  // Make phones[0] the VIP so it can SALTAR the tutorial. SET_PABLO is a HOST action
  // (TV/host socket only) — valid in lobby/game_select (index.js:129).
  const vip = phones[0];
  tv.send(C2S.HOST, { action: HOST.SET_PABLO, payload: { playerId: vip.id } });
  const vipRoster = await tv.until(
    S2C.ROSTER, (m) => (m.d.players || []).some((p) => p.id === vip.id && p.isPablo), 4000
  );
  ok(vipRoster, `${vip.name} is VIP (isPablo)`);

  // Open the board.
  tv.send(C2S.HOST, { action: HOST.START_GAME, payload: {} });
  ok(await tv.until(S2C.PHASE, (m) => m.d.phase === "game_select"), "START_GAME → phase game_select");

  // Pick the game → INTRO → TUTORIAL → (VIP skips) → GAME.
  await wait(150);
  tv.send(C2S.HOST, { action: HOST.PICK_GAME, payload: { game } });
  ok(await tv.until(S2C.PHASE, (m) => m.d.phase === "intro"), `PICK_GAME ${game} → phase intro`);
  ok(await tv.until(S2C.PHASE, (m) => m.d.phase === "tutorial", 8000), "intro sting → phase tutorial");
  // VIP sends SKIP_TUTORIAL as a C2S.INTENT (NOT C2S.HOST — onIntent gate index.js:212).
  vip.send(C2S.INTENT, { action: HOST.SKIP_TUTORIAL, payload: {} });
  const gamePhase = await tv.until(S2C.PHASE, (m) => m.d.phase === "game", 8000);
  ok(gamePhase, "VIP SALTAR (skip tutorial) → phase game");
  if (!gamePhase) {
    console.log("    DEBUG tv PHASE inbox:",
      tv.inbox.filter((m) => m.t === S2C.PHASE).map((m) => m.d.phase + "/" + (m.d.state || "")).join(" | "));
  }

  return { tv, phones, vip, CODE };
}

/** Assert a scoreboard TV payload (or PHASE) arrived with non-empty rows.
 *
 *  Accepts EITHER a partial (between-round) or a terminal scoreboard — the FIRST one
 *  a game emits. Single-elimination games (bracketeering, tee_ko) only ever emit ONE
 *  scoreboard (their terminal), so this is exactly their end-of-game proof. The
 *  multi-round harnesses instead use awaitPartialScoreboard + awaitTerminalScoreboard
 *  to prove they advance through ALL rounds (the P5 stall fix).
 */
export async function awaitScoreboard(tv, ok, { timeout = 14000, label = "scoreboard" } = {}) {
  const sbTv = await tv.until(S2C.TV, (m) => m.d.scene === "scoreboard", timeout);
  if (sbTv) {
    const rows = sbTv.d.data?.rows || [];
    const kind = sbTv.d.data?.partial ? "partial" : "terminal";
    ok(Array.isArray(rows) && rows.length > 0, `${label}: ${kind} scoreboard with ${rows.length} rows`);
    return sbTv;
  }
  // fallback: the PHASE flipped to scoreboard even if we missed the TV payload race
  const sbPhase = await tv.until(S2C.PHASE, (m) => m.d.phase === "scoreboard", 1500);
  ok(sbPhase, `${label}: reached phase scoreboard`);
  return sbPhase;
}

/** Wait for (and assert) a BETWEEN-round scoreboard: a scene:"scoreboard" TV payload
 *  carrying `partial:true`. This is the board the game shows after a non-final round,
 *  right before it schedules the next round. Used by multi-round harnesses to confirm
 *  round N finished before driving round N+1.
 *
 *  `find` is non-destructive and matches the FIRST partial board ever seen; pass a
 *  higher `minRound` (matched against the payload's roundIdx/listIdx/questionIdx) to
 *  wait for a LATER partial board when a game has several.
 */
export async function awaitPartialScoreboard(
  tv, ok, { timeout = 14000, label = "partial scoreboard", minRound = 1 } = {},
) {
  const roundOf = (d) =>
    d?.roundIdx ?? d?.listIdx ?? d?.questionIdx ?? 1; // games use different keys
  const sbTv = await tv.until(
    S2C.TV,
    (m) => m.d.scene === "scoreboard" && m.d.data?.partial === true && roundOf(m.d.data) >= minRound,
    timeout,
  );
  ok(sbTv, `${label}: got a partial (between-round) scoreboard`);
  if (sbTv) {
    const rows = sbTv.d.data?.rows || [];
    ok(Array.isArray(rows) && rows.length > 0, `${label}: partial board carries ${rows.length} rows`);
  }
  return sbTv;
}

/** Wait for (and assert) the TERMINAL scoreboard: a scene:"scoreboard" TV payload
 *  whose `partial` is absent/false — the REAL end-of-game board emitted after the LAST
 *  round (via ctx.endGame OR a non-partial ctx.toScoreboard). The poller's predicate
 *  SKIPS any partial boards that arrived first, so this only resolves once the game has
 *  driven through every round. This is the assertion the P5 stall fix unblocks: before
 *  the fix the game hung at the first partial board and this never arrived.
 */
export async function awaitTerminalScoreboard(
  tv, ok, { timeout = 16000, label = "terminal scoreboard" } = {},
) {
  const sbTv = await tv.until(
    S2C.TV,
    (m) => m.d.scene === "scoreboard" && !m.d.data?.partial,
    timeout,
  );
  ok(sbTv, `${label}: reached the TERMINAL (non-partial) scoreboard`);
  if (sbTv) {
    ok(!sbTv.d.data?.partial, `${label}: payload has no partial flag (real end of game)`);
    const rows = sbTv.d.data?.rows || [];
    ok(Array.isArray(rows) && rows.length > 0, `${label}: terminal board carries ${rows.length} rows`);
  }
  return sbTv;
}

export { C2S, S2C, ROLE, HOST };
