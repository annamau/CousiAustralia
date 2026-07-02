// E2E: a FULL Survive the Internet / SOBREVIVE A COUSO game over real sockets —
// TV + 3 phones, ALL rounds. Runway: VIP-skip tutorial → [answer → twist →
// showcase → vote → reveal (bestBurn) → partial scoreboard] per round → TERMINAL scoreboard.
//
//   answer  → screen:"text_entry" action:"submit_answer"   INTENT {action:"submit_answer", payload:{text}}
//   twist   → screen:"text_entry" action:"submit_caption"  (carries originalAnswer/template)
//             INTENT {action:"submit_caption", payload:{text}}
//   showcase → TV state:"showcase" with every category + zasca before voting opens
//   vote    → screen:"vote" options:[{id,label,disabled}]  INTENT {action:"vote", payload:{choiceId}}
//   reveal  → TV state:"reveal" with bestBurn
//
// survive plays PROMPTS_PER_GAME (4: 3 regular + 1 escalated Final Round — see
// GAME_FIDELITY_SOBREVIVE_A_COUSO.md §2) rounds. This proves the P5 stall fix: before
// it the game hung at the between-round scoreboard (ctx.toScoreboard() tore down the
// ctx, cancelling the next-round ctx.after timer), so round 2 never started. We assert
// EVERY round's answer prompt ARRIVES (not just round 2), that round 4 specifically
// carries a doubled TWIST_VOTE_PTS in its reveal scores, and the game reaches its real
// terminal scoreboard.
import {
  bootToGame, makeScore, awaitPartialScoreboard, awaitTerminalScoreboard,
  wait, C2S, S2C,
} from "./_e2e_helpers.mjs";

console.log("\n=== Survive the Internet E2E: a full game (all rounds) over real sockets ===\n");

const { ok, s } = makeScore();
const { tv, phones } = await bootToGame({ game: "survive_the_internet", ok });

const TOTAL_ROUNDS = 4; // survive PROMPTS_PER_GAME (3 regular + 1 escalated Final Round)
const REVEAL_SCOREBOARD_TIMEOUT = 80000;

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

// Drive ONE full round: answer → twist → showcase → vote → reveal. roundNum is 1-based.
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

  // SHOWCASE — TV must show every zasca before phones receive vote prompts.
  const showcase = await tv.until(
    S2C.TV,
    (m) => m.d.scene === "survive_the_internet" && m.d.data?.state === "showcase" && !m._consumedShowcase,
    9000,
  );
  ok(showcase, `round ${roundNum}: TV showcase payload before voting`);
  if (showcase) {
    showcase._consumedShowcase = true;
    if (roundNum === 1) {
      const item = showcase.d.data?.items?.[0] || {};
      ok("category" in item, "showcase item carries category");
      ok("templateName" in item, "showcase item carries templateName");
    }
  }

  // VOTE — pick the first ENABLED option (you can't vote your own twist).
  const vt = await collectFresh("vote", null, 30000);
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
  return reveal?.d.data || null;
}

// Rounds 1..N-1 each end in a PARTIAL (between-round) scoreboard carrying roundIdx === R.
// Track each round's reveal payload so we can compare round 4's escalated scores
// against an equivalent regular round (GAME_FIDELITY_SOBREVIVE_A_COUSO.md §3).
const revealByRound = {};
for (let r = 1; r < TOTAL_ROUNDS; r++) {
  revealByRound[r] = await playRound(r);
  await awaitPartialScoreboard(tv, ok, {
    label: `after round ${r}`,
    minRound: r,
    timeout: REVEAL_SCOREBOARD_TIMEOUT,
  });
}

// Final round → TERMINAL scoreboard (survive's last round calls ctx.toScoreboard({rows})
// with NO partial flag — the real end of game).
revealByRound[TOTAL_ROUNDS] = await playRound(TOTAL_ROUNDS);
await awaitTerminalScoreboard(tv, ok, { label: "end of game", timeout: REVEAL_SCOREBOARD_TIMEOUT });

// ── Final-round escalation: round 4's per-vote twist score must be exactly 2x a
// regular round's, and round 4's reveal payload must self-report isFinalRound/
// multiplier:2 (GAME_FIDELITY_SOBREVIVE_A_COUSO.md §2-3, survive_the_internet.js
// bankConsts). Compare PER-VOTE rate (score/voteCounts), not raw totals — different
// rounds can land different vote counts across the 3 phones.
{
  const regular = revealByRound[1];
  const final = revealByRound[TOTAL_ROUNDS];
  const perVoteRate = (payload) => {
    const item = (payload?.items || []).find((it) => (it.voteCounts || 0) > 0 && (it.scores?.twist || 0) > 0);
    return item ? item.scores.twist / item.voteCounts : null;
  };
  const regularRate = perVoteRate(regular);
  const finalRate = perVoteRate(final);
  ok(regularRate === 100, `round 1: per-vote twist score is the flat base rate (100) (got ${regularRate})`);
  ok(finalRate === 200, `round ${TOTAL_ROUNDS} (final): per-vote twist score is doubled (200) (got ${finalRate})`);
  ok(final?.isFinalRound === true, `round ${TOTAL_ROUNDS}: reveal payload self-reports isFinalRound:true`);
  ok(final?.multiplier === 2, `round ${TOTAL_ROUNDS}: reveal payload self-reports multiplier:2 (got ${final?.multiplier})`);
  ok(regular?.isFinalRound !== true, "round 1: reveal payload does NOT report isFinalRound:true");
}

console.log(`\n=== RESULT: ${s.pass} passed, ${s.fail} failed ===\n`);
process.exit(s.fail ? 1 : 0);
