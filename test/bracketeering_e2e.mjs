// E2E: a full Bracketeering / LA COUSA MAYOR game over real sockets — TV + 3 phones.
// Runway: VIP-skip tutorial → answer → bracket overview → bet (per match) → champion → scoreboard.
//
//   answer  → screen:"text_entry" action:"submit_text"   INTENT {action:"submit_text", payload:{text}}
//   bracket → TV state:"bracket" with rounds[]
//   bet     → screen:"bracket/bet" {match:{a,b},coins,minBet,...}
//             INTENT {action:"bracket/bet", payload:{matchId, pick, coins}}  (per match)
//   champion→ TV state:"champion"
// 3 reals → a 4-slot bracket → 2 round-1 matches + 1 final = 3 bet rounds.
import {
  bootToGame, makeScore, awaitScoreboard, wait, C2S, S2C,
} from "./_e2e_helpers.mjs";

console.log("\n=== Bracketeering E2E: full game over real sockets ===\n");

const { ok, s } = makeScore();
const { tv, phones } = await bootToGame({ game: "bracketeering", ok });

// 1) ANSWER — every phone submits one answer.
async function collectFresh(screen) {
  const t0 = Date.now();
  let got = [];
  while (Date.now() - t0 < 9000) {
    got = [];
    for (const p of phones) {
      const m = (p.inbox || []).slice().reverse().find(
        (x) => x.t === S2C.PROMPT && x.d.screen === screen && !x._consumed
      );
      if (m) got.push({ p, m });
    }
    if (got.length >= phones.length) break;
    await wait(40);
  }
  return got;
}

const ans = await collectFresh("text_entry");
ok(ans.length >= phones.length, "all phones got an answer prompt");
if (ans[0]) ok(ans[0].m.d.data?.action === "submit_text", "answer prompt action is submit_text");
for (const { p, m } of ans) {
  m._consumed = true;
  p.send(C2S.INTENT, { action: "submit_text", payload: { text: `respuesta ${p.name}` } });
}

// 2) BRACKET overview — TV state:"bracket" with rounds[].
const bracket = await tv.until(
  S2C.TV, (m) => m.d.scene === "bracketeering" && m.d.data?.state === "bracket", 9000
);
ok(bracket, "TV bracket overview payload");
ok(Array.isArray(bracket?.d.data.rounds) && bracket.d.data.rounds.length >= 1, "bracket payload has rounds[]");

// 3) BET — drive every match's bet round until the champion is crowned. We bet by
//    reading each phone's bracket/bet prompt (carries match.id, coins, minBet) and
//    backing side "a" (a valid pick), wagering minBet. Track matchIds already bet.
let betRounds = 0;
let champion = null;
const betMatchIds = new Set();

for (let guard = 0; guard < 8 && !champion; guard++) {
  // Did the champion arrive (any match resolved into the final winner)?
  champion = tv.inbox.find(
    (m) => m.t === S2C.TV && m.d.scene === "bracketeering" && m.d.data?.state === "champion"
  );
  if (champion) break;

  // Wait for a bet prompt for a NEW match on all phones. Allow a generous window:
  // between rounds the game shows a ~4s bracket overview before the next bet opens.
  const t0 = Date.now();
  let bets = [];
  let matchId = null;
  while (Date.now() - t0 < 16000 && !champion) {
    bets = [];
    for (const p of phones) {
      const m = (p.inbox || []).slice().reverse().find(
        (x) => x.t === S2C.PROMPT && x.d.screen === "bracket/bet" &&
               x.d.data?.match?.id && !betMatchIds.has(x.d.data.match.id) && !x._consumed
      );
      if (m) bets.push({ p, m });
    }
    // all three phones must be looking at the SAME open match
    if (bets.length >= phones.length) {
      const ids = new Set(bets.map((b) => b.m.d.data.match.id));
      if (ids.size === 1) { matchId = [...ids][0]; break; }
    }
    champion = tv.inbox.find(
      (m) => m.t === S2C.TV && m.d.scene === "bracketeering" && m.d.data?.state === "champion"
    );
    await wait(40);
  }
  if (champion) break;
  if (!matchId || bets.length < phones.length) break;

  betRounds++;
  if (betRounds === 1) {
    ok("coins" in (bets[0].m.d.data || {}), "bet prompt carries coins");
    ok("minBet" in (bets[0].m.d.data || {}), "bet prompt carries minBet");
  }
  betMatchIds.add(matchId);
  for (const { p, m } of bets) {
    m._consumed = true;
    const minBet = m.d.data.minBet ?? 100;
    p.send(C2S.INTENT, { action: "bracket/bet", payload: { matchId, pick: "a", coins: minBet } });
  }

  // Wait for THIS match to resolve (match_reveal) before looping to the next match.
  await tv.until(
    S2C.TV, (m) => m.d.scene === "bracketeering" && m.d.data?.state === "match_reveal", 9000
  );
}

ok(betRounds >= 1, `drove at least one bet/match round (saw ${betRounds})`);
champion = champion || await tv.until(
  S2C.TV, (m) => m.d.scene === "bracketeering" && m.d.data?.state === "champion", 14000
);
ok(champion, "TV champion payload");
ok(champion && "author" in (champion.d.data || {}), "champion payload names an author");

// 4) Final scoreboard (coins folded into score).
await awaitScoreboard(tv, ok, { label: "final scoreboard" });

console.log(`\n=== RESULT: ${s.pass} passed, ${s.fail} failed ===\n`);
process.exit(s.fail ? 1 : 0);
