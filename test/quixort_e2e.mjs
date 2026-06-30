// E2E: Quixort / COUS-ORDEN over real sockets — TV + 3 phones.
// Runway: VIP-skip tutorial → sort (PRACTICE round) → reveal → sort (first SCORED round)
// → reveal → scoreboard (rows).
//
// Each round every phone gets screen:"quixort/reorder" with blocks[] + practice:bool. We
// submit INTENT {action:"quixort/reorder", payload:{order:[blockId...]}} echoing the dealt
// block ids (a valid permutation advances the round; close-early fires when all 3 submit).
//
// The practice→first-scored hop is clean. After the first SCORED round the game emits its
// partial scoreboard, then stalls (known platform bug: ctx.toScoreboard() tears down the
// ctx and cancels the next-round timer — surfaced as a separate task). So we drive the
// practice round + the first scored round + assert that scoreboard.
import {
  bootToGame, makeScore, awaitScoreboard, wait, C2S, S2C,
} from "./_e2e_helpers.mjs";

console.log("\n=== Quixort E2E: practice + a scored round over real sockets ===\n");

const { ok, s } = makeScore();
const { tv, phones } = await bootToGame({ game: "quixort", ok });

// Collect a fresh quixort/reorder prompt from every phone, then submit each order.
async function driveSortRound(label) {
  const sortPrompts = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 9000 && sortPrompts.length < phones.length) {
    sortPrompts.length = 0;
    for (const p of phones) {
      const m = (p.inbox || []).slice().reverse().find(
        (x) => x.t === S2C.PROMPT && x.d.screen === "quixort/reorder" && !x._consumed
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
    S2C.TV, (m) => m.d.scene === "quixort" && m.d.data?.state === "reveal", 9000
  );
  ok(reveal, `${label}: TV reveal payload`);
  return reveal;
}

// 1) PRACTICE round.
const r0 = await driveSortRound("practice");
ok(r0?.practice === true, "first sort round is the PRACTICE round");
ok(Array.isArray(r0?.blocks) && r0.blocks.length > 0, "reorder prompt carries non-empty blocks[]");
const rev0 = await awaitReveal("practice");
ok(rev0?.d.data?.practice === true, "practice reveal flagged practice:true");
ok(Array.isArray(rev0?.d.data?.correctOrder), "reveal has correctOrder[]");
ok(Array.isArray(rev0?.d.data?.perScore), "reveal has perScore[]");

// 2) First SCORED round (practice → scored hop is clean, no scoreboard between).
const r1 = await driveSortRound("scored round 1");
ok(r1 && r1.practice === false, "second sort round is a SCORED round (practice:false)");
await awaitReveal("scored round 1");

// 3) SCOREBOARD — the first scored round's scoreboard, with non-empty rows.
await awaitScoreboard(tv, ok, { label: "scored-round scoreboard" });

console.log(`\n=== RESULT: ${s.pass} passed, ${s.fail} failed ===\n`);
process.exit(s.fail ? 1 : 0);
