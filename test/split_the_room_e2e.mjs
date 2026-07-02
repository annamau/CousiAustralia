// E2E: a FULL Split the Room GAME over real sockets — TV + 3 phones, ALL rounds.
// Runway: VIP-skip tutorial → [fill (author writes a {{BLANK}}) → vote (others SÍ/NO)
// → reveal (needle/siPct/points) → partial scoreboard] per round → TERMINAL scoreboard.
//
// 3 players → one dilemma per author = 3 rounds (split_the_room caps at MAX_ROUNDS=4
// but is bounded by the player count). The AUTHOR rotates each round, so we detect it
// dynamically every round: the one phone that gets a FRESH text_entry/submit_fill; the
// other two get vote_binary.
//
// This proves the P5 stall fix: before it the game hung at the FIRST between-round
// scoreboard (ctx.toScoreboard() tore down the ctx, cancelling the next-round
// ctx.after timer), so round 2 never started. We now assert round 2's author/fill
// prompt ARRIVES and the game reaches its real end-of-game (non-partial) scoreboard.
import {
  bootToGame, makeScore, awaitPartialScoreboard, awaitTerminalScoreboard,
  wait, C2S, S2C,
} from "./_e2e_helpers.mjs";

console.log("\n=== Split the Room E2E: a full game (all rounds) over real sockets ===\n");

const { ok, s } = makeScore();
const { tv, phones } = await bootToGame({ game: "split_the_room", ok });

const TOTAL_ROUNDS = phones.length; // 3 players → 3 dilemmas (one author each)
const hasTemplateLeak = (value) => /\{\{|\}\}|\{[A-Z0-9_ÑÁÉÍÓÚ]+\}/.test(String(value || ""));

// Find the phone holding a FRESH (un-consumed) submit_fill prompt = this round's author.
async function findAuthor(timeout = 9000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    for (const p of phones) {
      const m = (p.inbox || []).slice().reverse().find(
        (x) => x.t === S2C.PROMPT && x.d.screen === "text_entry"
            && x.d.data?.action === "submit_fill" && !x._consumed,
      );
      if (m) { m._consumed = true; return { author: p, prompt: m }; }
    }
    await wait(40);
  }
  return { author: null, prompt: null };
}

// Drive ONE full round: fill → vote → reveal. roundNum is 1-based.
async function playRound(roundNum) {
  // FILL — the (rotating) author. For round >= 2 this prompt ARRIVING is the proof the
  // stall is fixed (the next author's turn actually started).
  const { author, prompt } = await findAuthor();
  ok(author, `round ${roundNum}: an author got a fresh submit_fill prompt`);
  if (!author) return false;
  {
    const data = prompt.d.data || {};
    ok(!hasTemplateLeak(data.prompt), `round ${roundNum}: author prompt has no unresolved tokens`);
    ok(!hasTemplateLeak(data.promptShort), `round ${roundNum}: author short prompt has no unresolved tokens`);
    ok(!hasTemplateLeak(data.placeholder), `round ${roundNum}: author placeholder has no unresolved tokens`);
  }

  const voters = phones.filter((p) => p !== author);
  author.send(C2S.INTENT, { action: "submit_fill", payload: { text: `dilema ${roundNum} de ${author.name}` } });

  // VOTE — the two non-authors get a FRESH vote_binary; split SÍ/NO to swing the needle.
  const votePrompts = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 9000 && votePrompts.length < voters.length) {
    votePrompts.length = 0;
    for (const p of voters) {
      const m = (p.inbox || []).slice().reverse().find(
        (x) => x.t === S2C.PROMPT && x.d.screen === "vote_binary" && !x._consumed,
      );
      if (m) votePrompts.push({ p, m });
    }
    if (votePrompts.length < voters.length) await wait(40);
  }
  ok(votePrompts.length >= voters.length, `round ${roundNum}: both non-authors got vote_binary`);
  if (votePrompts.length < voters.length) return false;
  if (roundNum === 1) ok(votePrompts[0].m.d.data?.action === "vote", "vote_binary prompt action is vote");
  votePrompts.forEach(({ p, m }, i) => {
    const data = m.d.data || {};
    ok(!hasTemplateLeak(data.prompt), `round ${roundNum}: vote prompt ${i + 1} has no unresolved tokens`);
    ok(!hasTemplateLeak(data.yes), `round ${roundNum}: vote yes label ${i + 1} has no unresolved tokens`);
    ok(!hasTemplateLeak(data.no), `round ${roundNum}: vote no label ${i + 1} has no unresolved tokens`);
    m._consumed = true;
    p.send(C2S.INTENT, { action: "vote", payload: { choice: i === 0 ? "si" : "no" } });
  });

  // REVEAL — TV split reveal (needle) for this round.
  const reveal = await tv.until(
    S2C.TV,
    (m) => m.d.scene === "split_the_room" && m.d.data?.state === "reveal" && !m._consumedReveal,
    9000,
  );
  ok(reveal, `round ${roundNum}: TV reveal (needle) payload`);
  if (reveal) {
    reveal._consumedReveal = true;
    ok(typeof reveal.d.data.siPct === "number", `round ${roundNum}: reveal has numeric siPct`);
    ok("points" in (reveal.d.data || {}), `round ${roundNum}: reveal has points`);
  }
  return true;
}

// Rounds 1..N-1 each end in a PARTIAL (between-round) scoreboard. The partial board
// after round R carries roundIdx === R (the module increments roundIdx before emitting).
for (let r = 1; r < TOTAL_ROUNDS; r++) {
  await playRound(r);
  await awaitPartialScoreboard(tv, ok, { label: `after round ${r}`, minRound: r });
}

// Final round → TERMINAL scoreboard (split ends via ctx.endGame → non-partial board).
await playRound(TOTAL_ROUNDS);
await awaitTerminalScoreboard(tv, ok, { label: "end of game" });

console.log(`\n=== RESULT: ${s.pass} passed, ${s.fail} failed ===\n`);
process.exit(s.fail ? 1 : 0);
