// E2E: Survive the Internet / SOBREVIVE A COUSO over real sockets — TV + 3 phones.
// Runway: VIP-skip tutorial → answer → twist → vote → reveal (bestBurn) → scoreboard (rows).
//
//   answer  → screen:"text_entry" action:"submit_answer"   INTENT {action:"submit_answer", payload:{text}}
//   twist   → screen:"text_entry" action:"submit_caption"  (carries originalAnswer/template)
//             INTENT {action:"submit_caption", payload:{text}}
//   vote    → screen:"vote" options:[{id,label,disabled}]  INTENT {action:"vote", payload:{choiceId}}
//   reveal  → TV state:"reveal" with bestBurn
//
// One full round + the first scoreboard. The game stalls after the first between-round
// scoreboard on `main` (known platform bug surfaced as a separate task), so we assert
// the round-1 phase path + that scoreboard.
import {
  bootToGame, makeScore, awaitScoreboard, wait, C2S, S2C,
} from "./_e2e_helpers.mjs";

console.log("\n=== Survive the Internet E2E: a full round over real sockets ===\n");

const { ok, s } = makeScore();
const { tv, phones } = await bootToGame({ game: "survive_the_internet", ok });

async function collectFresh(screen, action, timeout = 9000) {
  const t0 = Date.now();
  let got = [];
  while (Date.now() - t0 < timeout) {
    got = [];
    for (const p of phones) {
      const m = (p.inbox || []).slice().reverse().find(
        (x) => x.t === S2C.PROMPT && x.d.screen === screen &&
               (action ? x.d.data?.action === action : true) && !x._consumed
      );
      if (m) got.push({ p, m });
    }
    if (got.length >= phones.length) break;
    await wait(40);
  }
  return got;
}

// 1) ANSWER
const ans = await collectFresh("text_entry", "submit_answer");
ok(ans.length >= phones.length, "all phones got an answer prompt (submit_answer)");
for (const { p, m } of ans) {
  m._consumed = true;
  p.send(C2S.INTENT, { action: "submit_answer", payload: { text: `respuesta de ${p.name}` } });
}

// 2) TWIST — each phone twists SOMEONE ELSE's answer (prompt carries originalAnswer/template).
const tw = await collectFresh("text_entry", "submit_caption");
ok(tw.length >= phones.length, "all phones got a twist prompt (submit_caption)");
ok("originalAnswer" in (tw[0]?.m.d.data || {}), "twist prompt carries originalAnswer");
ok("template" in (tw[0]?.m.d.data || {}), "twist prompt carries a template");
for (const { p, m } of tw) {
  m._consumed = true;
  p.send(C2S.INTENT, { action: "submit_caption", payload: { text: `el zasca de ${p.name}` } });
}

// 3) VOTE — pick the first ENABLED option (you can't vote your own twist).
const vt = await collectFresh("vote", null);
ok(vt.length >= phones.length, "all phones got a vote prompt");
for (const { p, m } of vt) {
  m._consumed = true;
  const opt = (m.d.data.options || []).find((o) => !o.disabled) || (m.d.data.options || [])[0];
  if (opt) p.send(C2S.INTENT, { action: "vote", payload: { choiceId: opt.id } });
}

// 4) REVEAL — TV state:"reveal" carrying a bestBurn key.
const reveal = await tv.until(
  S2C.TV, (m) => m.d.scene === "survive_the_internet" && m.d.data?.state === "reveal", 9000
);
ok(reveal, "TV reveal payload");
ok("bestBurn" in (reveal?.d.data || {}), "reveal payload carries a bestBurn key");

// 5) SCOREBOARD — first scoreboard after the round, with non-empty rows.
await awaitScoreboard(tv, ok, { label: "round scoreboard" });

console.log(`\n=== RESULT: ${s.pass} passed, ${s.fail} failed ===\n`);
process.exit(s.fail ? 1 : 0);
