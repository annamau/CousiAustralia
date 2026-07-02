// E2E: a FULL Fibbage GAME over real sockets — TV + 3 phones, ALL 3 questions.
// start → pick Fibbage → [write → vote → reveal → partial scoreboard] ×2 → 3rd round
// → TERMINAL (non-partial) scoreboard.
//
// This proves the P5 stall fix: before it, the game hung at the first partial
// scoreboard (ctx.toScoreboard() tore down the ctx, cancelling the next-round
// ctx.after timer), so round 2 never started. We now assert round 2 AND round 3's
// prompts ARRIVE and the game reaches its real end-of-game scoreboard.
import WebSocket from "ws";
import { msg, parse, C2S, S2C, ROLE, HOST, ACTION } from "../src/shared/protocol.js";

const URL = process.env.E2E_URL || "ws://127.0.0.1:8080/ws";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗ FAIL:", m); } };

function client() {
  const ws = new WebSocket(URL);
  const inbox = [];
  ws.on("message", (r) => { const m = parse(r.toString()); if (m) inbox.push(m); });
  const send = (t, d) => ws.send(msg(t, d));
  const open = () => new Promise((r) => ws.on("open", r));
  // NON-destructive: poll the whole inbox; never discards. `until` returns the first
  // message of type t matching pred that has EVER arrived (idempotent — fine for our
  // monotonic phase flow). This is the approach that proved reliable in smoke tests.
  // Tolerant signature: several call sites pass an extra `() => true` before the
  // timeout — i.e. until(t, pred, () => true, 8000). If `timeout` lands as a function,
  // shift it to the real numeric timeout in `extra` so BOTH call forms work.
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

console.log("\n=== Fibbage E2E: full round over real sockets ===\n");

// TV
const tv = client(); await tv.open();
tv.send(C2S.HELLO, { role: ROLE.TV });
const tvw = await tv.until(S2C.WELCOME);
const CODE = tvw.d.roomCode;
ok(CODE, "TV welcome, code " + CODE);

// 3 phones join
const phones = [];
for (const name of ["Javi", "Marta", "Nacho"]) {
  const p = client(); await p.open();
  p.send(C2S.HELLO, { role: ROLE.PLAYER });
  await p.until(S2C.WELCOME);
  p.send(C2S.JOIN, { name, roomCode: CODE });
  const w = await p.until(S2C.WELCOME, (m) => m.d.you);
  p.id = w.d.you.id; p.name = name;
  phones.push(p);
}
ok(phones.length === 3, "3 phones joined");

// Make the first phone the VIP (Pablo) so it can SALTAR (skip) the tutorial.
// SET_PABLO is a HOST action — the TV (host socket) sends it; valid in lobby/game_select.
const vip = phones[0];
tv.send(C2S.HOST, { action: HOST.SET_PABLO, payload: { playerId: vip.id } });
const vipRoster = await tv.until(S2C.ROSTER, (m) => (m.d.players || []).some((p) => p.id === vip.id && p.isPablo), 4000);
ok(vipRoster, `${vip.name} is now VIP (isPablo)`);

// host starts the night → GAME_SELECT
tv.send(C2S.HOST, { action: HOST.START_GAME, payload: {} });
const gsPhase = await tv.until(S2C.PHASE, (m) => m.d.phase === "game_select");
ok(gsPhase, "START_GAME → phase game_select");

// host picks Fibbage → INTRO → TUTORIAL → (VIP skips) → GAME.
// The arcade flow inserts an intro sting then a tutorial hold between PICK_GAME and
// the game. The intro auto-advances (~2s); the tutorial auto-advances after 12s OR
// the VIP can SALTAR. We skip it so the round starts fast.
await wait(150);
tv.send(C2S.HOST, { action: HOST.PICK_GAME, payload: { game: "fibbage" } });
const introP = await tv.until(S2C.PHASE, (m) => m.d.phase === "intro");
ok(introP, "PICK_GAME fibbage → phase intro");
const tutP = await tv.until(S2C.PHASE, (m) => m.d.phase === "tutorial", () => true, 8000);
ok(tutP, "intro sting → phase tutorial");
// VIP phone sends SKIP_TUTORIAL as a C2S.INTENT (onIntent gate, index.js:212).
vip.send(C2S.INTENT, { action: HOST.SKIP_TUTORIAL, payload: {} });
const gamePhase = await tv.until(S2C.PHASE, (m) => m.d.phase === "game", () => true, 8000);
ok(gamePhase, "VIP SALTAR (skip tutorial) → phase game");
if (!gamePhase) {
  console.log("    DEBUG tv inbox PHASE:", tv.inbox.filter((m) => m.t === S2C.PHASE).map((m) => m.d.phase + "/" + (m.d.state || "")).join(" | "));
  console.log("    DEBUG tv inbox all types:", tv.inbox.map((m) => m.t).join(", "));
}

// Collect a FRESH (un-consumed) prompt of `screen` from every phone, marking each
// consumed so a later round's poll can't match a stale earlier-round prompt (the
// non-destructive inbox keeps every message forever). Returns [{p,m}].
async function collectFresh(screen, action, timeout = 9000) {
  const t0 = Date.now();
  let got = [];
  while (Date.now() - t0 < timeout) {
    got = [];
    for (const p of phones) {
      const m = (p.inbox || []).slice().reverse().find(
        (x) => x.t === S2C.PROMPT && x.d.screen === screen &&
               (action ? x.d.data?.action === action : true) && !x._consumed,
      );
      if (m) got.push({ p, m });
    }
    if (got.length >= phones.length) break;
    await wait(40);
  }
  return got;
}

// Wait for a scene:"scoreboard" TV payload for THIS round. `partial` picks the
// between-round board (partial:true) vs the terminal one (partial absent/false).
// We match by questionIdx so we never re-match a previous round's board.
async function awaitScoreboardTv({ partial, questionIdx = null, timeout = 12000 }) {
  return tv.until(
    S2C.TV,
    (m) => m.d.scene === "scoreboard"
        && (partial ? m.d.data?.partial === true : !m.d.data?.partial)
        && (questionIdx === null || m.d.data?.questionIdx === questionIdx),
    timeout,
  );
}

const lieBank = [
  { Javi: "Una deuda con Hacienda", Marta: "Su ex de Vigo", Nacho: "El club de pádel" },
  { Javi: "Un máster sin terminar", Marta: "Una multa de tráfico", Nacho: "Un perro imaginario" },
  { Javi: "Su primer Renault", Marta: "Una herencia secreta", Nacho: "El gimnasio del barrio" },
];

const TOTAL_QUESTIONS = 3; // fibbage QUESTIONS_PER_GAME

// Drive ONE full question: write → vote → reveal. roundNum is 1-based.
async function playRound(roundNum) {
  // WRITE — every phone must get a FRESH text_entry/submit_lie. For round >= 2 this is
  // the smoking gun the P5 stall fix unblocks (the next round actually started).
  const writePrompts = await collectFresh("text_entry", "submit_lie");
  ok(writePrompts.length >= phones.length, `round ${roundNum}: all phones got a write prompt (submit_lie)`);
  if (writePrompts.length < phones.length) return false;

  const lies = lieBank[(roundNum - 1) % lieBank.length];
  for (const { p, m } of writePrompts) {
    m._consumed = true;
    p.send(C2S.INTENT, { action: "submit_lie", payload: { text: lies[p.name] || `mentira de ${p.name}` } });
  }

  // VOTE — every phone gets a fresh vote prompt; pick the first ENABLED option.
  const votePrompts = await collectFresh("vote", "vote");
  ok(votePrompts.length >= phones.length, `round ${roundNum}: all phones got a vote prompt`);
  if (votePrompts.length < phones.length) return false;
  if (roundNum === 1) {
    const voteOpts = votePrompts[0].m.d.data.options;
    ok(Array.isArray(voteOpts) && voteOpts.length >= 3, "vote options include lies + truth (+decoy)");
    ok(votePrompts.some(({ m }) => (m.d.data.options || []).some((o) => o.disabled)),
      "a player's own lie is disabled in their options");
  }
  for (const { p, m } of votePrompts) {
    m._consumed = true;
    const pick = (m.d.data.options || []).find((o) => !o.disabled);
    if (pick) p.send(C2S.INTENT, { action: "vote", payload: { choiceId: pick.id } });
  }

  // LIKE — scoreless post-vote likes; submit one available option or empty to unblock reveal.
  const likePrompts = await collectFresh("like_options", ACTION.FIBBAGE_LIKE);
  ok(likePrompts.length >= phones.length, `round ${roundNum}: all phones got a like prompt`);
  for (const { p, m } of likePrompts) {
    m._consumed = true;
    const liked = (m.d.data.options || []).slice(0, 1).map((o) => o.id);
    p.send(C2S.INTENT, { action: ACTION.FIBBAGE_LIKE, payload: { likedIds: liked } });
  }

  // REVEAL — TV reveal payload for this round.
  const tvReveal = await tv.until(
    S2C.TV, (m) => m.d.scene === "fibbage" && m.d.data?.state === "reveal" && !m._consumedReveal, 10000,
  );
  ok(tvReveal, `round ${roundNum}: TV reveal payload`);
  if (tvReveal) {
    tvReveal._consumedReveal = true;
    ok(Array.isArray(tvReveal.d.data.reveals), `round ${roundNum}: reveal payload has reveals[]`);
  }
  return true;
}

// Round 1.
await playRound(1);
// Between rounds 1→2: a PARTIAL scoreboard, then round 2 must START (the P5 fix).
ok(await awaitScoreboardTv({ partial: true, questionIdx: 1 }),
  "after round 1: partial (between-round) scoreboard");

// Round 2 — its write prompt ARRIVING is the proof the stall is fixed.
await playRound(2);
ok(await awaitScoreboardTv({ partial: true, questionIdx: 2 }),
  "after round 2: partial (between-round) scoreboard");

// Round 3 (final).
await playRound(3);

// TERMINAL scoreboard — fibbage ends via ctx.endGame({rows}) → non-partial board.
const terminal = await awaitScoreboardTv({ partial: false, timeout: 14000 });
ok(terminal, "reached the TERMINAL (non-partial) scoreboard after all 3 questions");
ok(terminal && !terminal.d.data?.partial, "terminal scoreboard has no partial flag (real end of game)");
ok(terminal && Array.isArray(terminal.d.data?.rows) && terminal.d.data.rows.length > 0,
  `terminal scoreboard carries ${terminal?.d.data?.rows?.length ?? 0} rows`);

console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===\n`);
process.exit(fail ? 1 : 0);
