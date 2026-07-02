// E2E: a full Bracketeering / LA COUSA MAYOR game over real sockets — TV + 3 phones.
// Runway: VIP-skip tutorial → three independent sets:
//   answer → bracket overview → predict/bet → vote → match reveal → set champion
// then final scoreboard.
//
//   answer  → screen:"text_entry" action:"submit_text"   INTENT {action:"submit_text", payload:{text}}
//   bracket → TV state:"bracket" with rounds[]
//   predict → screen:"bracket/bet" for the rotating prediction table only
//             INTENT {action:"bracket/bet", payload:{matchId, pick, coins}}
//   vote    → screen:"vote" for non-predictors
//             INTENT {action:"vote", payload:{choice:"a"|"b"}}
//   champion→ TV state:"set_champion"
// 3 reals → a 4-slot bracket → 2 round-1 matches + 1 final per set.
import {
  bootToGame, makeScore, awaitScoreboard, wait, C2S, S2C,
} from "./_e2e_helpers.mjs";

console.log("\n=== Bracketeering E2E: full game over real sockets ===\n");

const { ok, s } = makeScore();
const { tv, phones } = await bootToGame({ game: "bracketeering", ok });

async function collectFresh(screen, { min = phones.length, timeout = 9000, pred = () => true } = {}) {
  const t0 = Date.now();
  let got = [];
  while (Date.now() - t0 < timeout) {
    got = [];
    for (const p of phones) {
      const m = (p.inbox || []).slice().reverse().find(
        (x) => x.t === S2C.PROMPT && x.d.screen === screen && !x._consumed && pred(x, p)
      );
      if (m) got.push({ p, m });
    }
    if (got.length >= min) break;
    await wait(40);
  }
  return got;
}

async function submitAnswers(setNum) {
  const ans = await collectFresh("text_entry");
  ok(ans.length >= phones.length, `set ${setNum}: all phones got an answer prompt`);
  if (ans[0] && setNum === 1) ok(ans[0].m.d.data?.action === "submit_text", "answer prompt action is submit_text");
  for (const { p, m } of ans) {
    m._consumed = true;
    p.send(C2S.INTENT, { action: "submit_text", payload: { text: `respuesta ${setNum} ${p.name}` } });
  }
  return ans.length >= phones.length;
}

async function waitBracket(setNum) {
  const bracket = await tv.until(
    S2C.TV,
    (m) => m.d.scene === "bracketeering" && m.d.data?.state === "bracket" && m.d.data?.setIdx === setNum - 1,
    12000,
  );
  ok(bracket, `set ${setNum}: TV bracket overview payload`);
  ok(Array.isArray(bracket?.d.data.rounds) && bracket.d.data.rounds.length >= 1, `set ${setNum}: bracket payload has rounds[]`);
  return bracket;
}

async function collectBetForNewMatch(seenMatchIds) {
  const t0 = Date.now();
  while (Date.now() - t0 < 18000) {
    const byMatch = new Map();
    for (const p of phones) {
      const m = (p.inbox || []).slice().reverse().find(
        (x) => x.t === S2C.PROMPT && x.d.screen === "bracket/bet" &&
               x.d.data?.match?.id && !seenMatchIds.has(x.d.data.match.id) && !x._consumed
      );
      if (!m) continue;
      const matchId = m.d.data.match.id;
      if (!byMatch.has(matchId)) byMatch.set(matchId, []);
      byMatch.get(matchId).push({ p, m });
    }
    for (const [matchId, bets] of byMatch) {
      if (bets.length > 0) return { matchId, bets };
    }
    await wait(40);
  }
  return { matchId: null, bets: [] };
}

async function collectVotesForMatch(matchId, predictorCount) {
  const expectedVoters = Math.max(1, phones.length - predictorCount);
  return collectFresh("vote", {
    min: expectedVoters,
    timeout: 12000,
    pred: (x) => x.d.data?.action === "vote",
  });
}

async function driveSet(setNum) {
  if (!(await submitAnswers(setNum))) return false;
  await waitBracket(setNum);

  let matchRounds = 0;
  const seenMatchIds = new Set();
  let setChampion = null;

  for (let guard = 0; guard < 8 && !setChampion; guard++) {
    setChampion = tv.inbox.find(
      (m) => m.t === S2C.TV && m.d.scene === "bracketeering" &&
             m.d.data?.state === "set_champion" && m.d.data?.setIdx === setNum - 1
    );
    if (setChampion) break;

    const { matchId, bets } = await collectBetForNewMatch(seenMatchIds);
    if (!matchId || bets.length === 0) break;
    seenMatchIds.add(matchId);
    matchRounds++;

    if (setNum === 1 && matchRounds === 1) {
      ok("coins" in (bets[0].m.d.data || {}), "bet prompt carries coins");
      ok("minBet" in (bets[0].m.d.data || {}), "bet prompt carries minBet");
    }

    for (const { p, m } of bets) {
      m._consumed = true;
      const minBet = m.d.data.minBet ?? 100;
      p.send(C2S.INTENT, { action: "bracket/bet", payload: { matchId, pick: "a", coins: minBet } });
    }

    const votes = await collectVotesForMatch(matchId, bets.length);
    ok(votes.length >= Math.max(1, phones.length - bets.length), `set ${setNum} match ${matchRounds}: voters got vote prompts`);
    if (votes.length === 0) break;
    for (const { p, m } of votes) {
      m._consumed = true;
      p.send(C2S.INTENT, { action: "vote", payload: { choice: "a" } });
    }

    const reveal = await tv.until(
      S2C.TV,
      (m) => m.d.scene === "bracketeering" && m.d.data?.state === "match_reveal" &&
             m.d.data?.match?.id === matchId,
      12000,
    );
    ok(reveal, `set ${setNum} match ${matchRounds}: TV match reveal`);
  }

  ok(matchRounds >= 1, `set ${setNum}: drove at least one predict/vote match (saw ${matchRounds})`);
  setChampion = setChampion || await tv.until(
    S2C.TV,
    (m) => m.d.scene === "bracketeering" &&
           m.d.data?.state === "set_champion" && m.d.data?.setIdx === setNum - 1,
    16000,
  );
  ok(setChampion, `set ${setNum}: TV set_champion payload`);
  ok(setChampion && "author" in (setChampion.d.data || {}), `set ${setNum}: champion payload names an author`);
  return !!setChampion;
}

for (let setNum = 1; setNum <= 3; setNum++) {
  const okSet = await driveSet(setNum);
  if (!okSet) break;
}

// Final scoreboard (coins folded into score).
await awaitScoreboard(tv, ok, { label: "final scoreboard" });

console.log(`\n=== RESULT: ${s.pass} passed, ${s.fail} failed ===\n`);
process.exit(s.fail ? 1 : 0);
