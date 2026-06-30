// E2E: a FULL Survive the Internet / SOBREVIVE A COUSO game over real sockets —
// TV + 3 phones, ALL rounds. Runway: VIP-skip tutorial → [answer → twist → vote →
// reveal (bestBurn) → partial scoreboard] per round → TERMINAL scoreboard.
//
//   answer  → screen:"text_entry" action:"submit_answer"   INTENT {action:"submit_answer", payload:{text}}
//   twist   → screen:"text_entry" action:"submit_caption"  (carries originalAnswer/template)
//             INTENT {action:"submit_caption", payload:{text}}
//   vote    → screen:"vote" options:[{id,label,disabled}]  INTENT {action:"vote", payload:{choiceId}}
//   reveal  → TV state:"reveal" with bestBurn
//
// survive plays PROMPTS_PER_GAME (2) rounds. This proves the P5 stall fix: before it the
// game hung at the between-round scoreboard (ctx.toScoreboard() tore down the ctx,
// cancelling the next-round ctx.after timer), so round 2 never started. We now assert
// round 2's answer prompt ARRIVES and the game reaches its real terminal scoreboard.
import {
  bootToGame, makeScore, awaitPartialScoreboard, awaitTerminalScoreboard,
  wait, C2S, S2C,
} from "./_e2e_helpers.mjs";

console.log("\n=== Survive the Internet E2E: a full game (all rounds) over real sockets ===\n");

const { ok, s } = makeScore();
const { tv, phones } = await bootToGame({ game: "survive_the_internet", ok });

const TOTAL_ROUNDS = 2; // survive PROMPTS_PER_GAME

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

// Drive ONE full round: answer → twist → vote → reveal. roundNum is 1-based.
async function playRound(roundNum) {
  // ANSWER — for round >= 2 this prompt ARRIVING is the proof the stall is fixed.
  const ans = await collectFresh("text_entry", "submit_answer");
  ok(ans.length >= phones.length, `round ${roundNum}: all phones got an answer prompt (submit_answer)`);
  if (ans.length < phones.length) return false;
  for (const { p, m } of ans) {
    m._consumed = true;
    p.send(C2S.INTENT, { action: "submit_answer", payload: { text: `respuesta ${roundNum} de ${p.name}` } });
  }

  // TWIST — each phone twists SOMEONE ELSE's answer (carries originalAnswer/template).
  const tw = await collectFresh("text_entry", "submit_caption");
  ok(tw.length >= phones.length, `round ${roundNum}: all phones got a twist prompt (submit_caption)`);
  if (roundNum === 1) {
    ok("originalAnswer" in (tw[0]?.m.d.data || {}), "twist prompt carries originalAnswer");
    ok("template" in (tw[0]?.m.d.data || {}), "twist prompt carries a template");
  }
  if (tw.length < phones.length) return false;
  for (const { p, m } of tw) {
    m._consumed = true;
    p.send(C2S.INTENT, { action: "submit_caption", payload: { text: `el zasca ${roundNum} de ${p.name}` } });
  }

  // VOTE — pick the first ENABLED option (you can't vote your own twist).
  const vt = await collectFresh("vote", null);
  ok(vt.length >= phones.length, `round ${roundNum}: all phones got a vote prompt`);
  if (vt.length < phones.length) return false;
  for (const { p, m } of vt) {
    m._consumed = true;
    const opt = (m.d.data.options || []).find((o) => !o.disabled) || (m.d.data.options || [])[0];
    if (opt) p.send(C2S.INTENT, { action: "vote", payload: { choiceId: opt.id } });
  }

  // REVEAL — TV state:"reveal" carrying a bestBurn key.
  const reveal = await tv.until(
    S2C.TV,
    (m) => m.d.scene === "survive_the_internet" && m.d.data?.state === "reveal" && !m._consumedReveal,
    9000,
  );
  ok(reveal, `round ${roundNum}: TV reveal payload`);
  if (reveal) {
    reveal._consumedReveal = true;
    ok("bestBurn" in (reveal.d.data || {}), `round ${roundNum}: reveal payload carries a bestBurn key`);
  }
  return true;
}

// Rounds 1..N-1 each end in a PARTIAL (between-round) scoreboard carrying roundIdx === R.
for (let r = 1; r < TOTAL_ROUNDS; r++) {
  await playRound(r);
  await awaitPartialScoreboard(tv, ok, { label: `after round ${r}`, minRound: r });
}

// Final round → TERMINAL scoreboard (survive's last round calls ctx.toScoreboard({rows})
// with NO partial flag — the real end of game).
await playRound(TOTAL_ROUNDS);
await awaitTerminalScoreboard(tv, ok, { label: "end of game" });

console.log(`\n=== RESULT: ${s.pass} passed, ${s.fail} failed ===\n`);
process.exit(s.fail ? 1 : 0);
