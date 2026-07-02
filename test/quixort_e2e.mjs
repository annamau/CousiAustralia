// E2E: a FULL Quixort / COUS-ORDEN game over real sockets — TV + 3 phones.
// Runway: VIP-skip tutorial → sort (PRACTICE) → reveal → [sort (SCORED) → reveal →
// partial scoreboard] per scored round → TERMINAL scoreboard.
//
// quixort plays a practice list + SCORED_LISTS (3) scored lists = 4 sort rounds. Each
// round every phone gets screen:"quixort/reorder" with blocks[] + practice:bool; we
// submit INTENT {action:"quixort/reorder", payload:{order:[blockId...]}} echoing the
// dealt block ids (a valid permutation advances; close-early fires when all 3 submit).
//
// This proves the P5 stall fix: before it the game hung at the FIRST between-scored-round
// scoreboard (ctx.toScoreboard() tore down the ctx, cancelling the next-round ctx.after
// timer), so scored round 2 never started. We now drive ALL scored rounds, assert each
// subsequent round's reorder prompt ARRIVES, and reach the real terminal scoreboard.
import {
  bootToGame, makeScore, awaitPartialScoreboard, awaitTerminalScoreboard,
  wait, C2S, S2C,
} from "./_e2e_helpers.mjs";

console.log("\n=== Quixort E2E: practice + all scored rounds over real sockets ===\n");

const { ok, s } = makeScore();
const { tv, phones } = await bootToGame({ game: "quixort", ok });

const SCORED_ROUNDS = 3; // quixort SCORED_LISTS

// Collect a fresh quixort/reorder prompt from every phone, then submit each order.
async function driveSortRound(label) {
  const sortPrompts = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 9000 && sortPrompts.length < phones.length) {
    sortPrompts.length = 0;
    for (const p of phones) {
      const m = (p.inbox || []).slice().reverse().find(
        (x) => x.t === S2C.PROMPT && x.d.screen === "quixort/reorder" && !x._consumed,
      );
      if (m) sortPrompts.push({ p, m });
    }
    if (sortPrompts.length < phones.length) await wait(40);
  }
  ok(sortPrompts.length >= phones.length, `${label}: all phones got a quixort/reorder prompt`);
  if (sortPrompts.length < phones.length) return null;

  const practice = !!sortPrompts[0].m.d.data?.practice;
  for (const { p, m } of sortPrompts) {
    m._consumed = true;
    const order = (m.d.data.blocks || []).map((b) => b.id);
    p.send(C2S.INTENT, { action: "quixort/reorder", payload: { order } });
  }
  return { practice, blocks: sortPrompts[0].m.d.data.blocks };
}

async function awaitReveal(label) {
  const reveal = await tv.until(
    S2C.TV,
    (m) => m.d.scene === "quixort" && m.d.data?.state === "reveal" && !m._consumedReveal,
    9000,
  );
  ok(reveal, `${label}: TV reveal payload`);
  if (reveal) reveal._consumedReveal = true;
  return reveal;
}

// 1) PRACTICE round (no scoring, no scoreboard before the first scored round).
const r0 = await driveSortRound("practice");
ok(r0?.practice === true, "first sort round is the PRACTICE round");
ok(Array.isArray(r0?.blocks) && r0.blocks.length > 0, "reorder prompt carries non-empty blocks[]");
const rev0 = await awaitReveal("practice");
ok(rev0?.d.data?.practice === true, "practice reveal flagged practice:true");
ok(Array.isArray(rev0?.d.data?.correctOrder), "reveal has correctOrder[]");
ok(Array.isArray(rev0?.d.data?.perScore), "reveal has perScore[]");
ok(Array.isArray(rev0?.d.data?.playerOrders), "reveal has playerOrders[] for TV per-player order inspection");

// 2) ALL scored rounds. The practice→scored1 hop is clean (no scoreboard). Between each
//    pair of SCORED rounds the game emits a PARTIAL scoreboard; after the LAST scored
//    round it emits the TERMINAL (non-partial) scoreboard. The partial board after
//    scored round k carries listIdx === k+1 (practice is list 0, scored are 1..3).
for (let k = 1; k <= SCORED_ROUNDS; k++) {
  const r = await driveSortRound(`scored round ${k}`);
  ok(r && r.practice === false, `scored round ${k} is a SCORED round (practice:false)`);
  const reveal = await awaitReveal(`scored round ${k}`);
  ok(Array.isArray(reveal?.d.data?.playerOrders) && reveal.d.data.playerOrders.length >= phones.length,
    `scored round ${k}: reveal carries each player's submitted order`);
  const firstOrder = reveal?.d.data?.playerOrders?.[0]?.order;
  ok(Array.isArray(firstOrder) && firstOrder.every((b) => typeof b.correct === "boolean"),
    `scored round ${k}: submitted-order rows carry red/blue correctness flags`);
  if (k < SCORED_ROUNDS) {
    // not the last scored round → a between-round partial scoreboard, then round k+1 starts.
    await awaitPartialScoreboard(tv, ok, { label: `after scored round ${k}`, minRound: k + 1 });
  }
}

// 3) TERMINAL scoreboard — quixort's final round calls ctx.toScoreboard({rows}) with NO
//    partial flag (the real end of game).
await awaitTerminalScoreboard(tv, ok, { label: "end of game" });

console.log(`\n=== RESULT: ${s.pass} passed, ${s.fail} failed ===\n`);
process.exit(s.fail ? 1 : 0);
