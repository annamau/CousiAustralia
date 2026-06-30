// E2E: a full Tee K.O. / COUSO K.O. (the FINALE game) over real sockets — TV + 3 phones.
// Runway: VIP-skip tutorial → draw (×2/player) → slogan (×2/player) → build (×1) →
// gauntlet (vote per match) → champion → scoreboard (finale:true).
//
//   draw    → screen:"teeko/draw"   INTENT {action:"teeko/draw_done", payload:{png:"data:image/png;base64,…"}}
//             (server only checks png.startsWith("data:image"); a tiny dataURL is fine)
//   slogan  → screen:"teeko/slogan" INTENT {action:"submit_text", payload:{text}}
//   build   → screen:"teeko/build" {arts:[{id,png}], slogans:[{id,text}]}
//             INTENT {action:"teeko/build", payload:{artId, sloganId}}  (echo first dealt ids)
//   gauntlet→ screen:"vote" {options:[{id:"A"|"B",label,disabled}]}  INTENT {action:"vote", payload:{choice}}
//   champion→ TV state:"champion"; finishGame → scoreboard {finale:true}
//
// 2 drawings + 2 slogans per player; 3 shirts → a 2-match gauntlet (one pair + one bye,
// then the final). Each submit phase closes early once the expected count is in.
import {
  bootToGame, makeScore, awaitScoreboard, wait, C2S, S2C,
} from "./_e2e_helpers.mjs";

// A 1×1 transparent PNG dataURL — valid (startsWith "data:image").
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

console.log("\n=== Tee K.O. E2E: full finale game over real sockets ===\n");

const { ok, s } = makeScore();
const { tv, phones } = await bootToGame({
  game: "tee_ko",
  names: ["Rosa", "Iker", "Noa"],
  ok,
});

// Wait until EVERY phone has a fresh (un-consumed) prompt of `screen`. Returns
// [{p,m}]. Marks none consumed (caller decides). Used for draw/slogan/build/vote.
async function collectFresh(screen, timeout = 9000) {
  const t0 = Date.now();
  let got = [];
  while (Date.now() - t0 < timeout) {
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

// ── DRAW: each player submits TWO drawings (a fresh teeko/draw prompt per drawing) ──
let drawSubs = 0;
for (let i = 0; i < 2; i++) {
  const draws = await collectFresh("teeko/draw");
  ok(draws.length >= phones.length, `draw pass ${i + 1}: all phones got a teeko/draw prompt`);
  if (draws.length < phones.length) break;
  for (const { p, m } of draws) {
    m._consumed = true;
    p.send(C2S.INTENT, { action: "teeko/draw_done", payload: { png: TINY_PNG } });
    drawSubs++;
  }
}
ok(drawSubs === phones.length * 2, `collected ${drawSubs} drawings (expected ${phones.length * 2})`);

// ── SLOGAN: each player submits TWO slogans ──
let slogSubs = 0;
for (let i = 0; i < 2; i++) {
  const slogs = await collectFresh("teeko/slogan");
  ok(slogs.length >= phones.length, `slogan pass ${i + 1}: all phones got a teeko/slogan prompt`);
  if (slogs.length < phones.length) break;
  for (const { p, m } of slogs) {
    m._consumed = true;
    p.send(C2S.INTENT, { action: "submit_text", payload: { text: `frase ${p.name} ${i + 1}` } });
    slogSubs++;
  }
}
ok(slogSubs === phones.length * 2, `collected ${slogSubs} slogans (expected ${phones.length * 2})`);

// ── BUILD: each player assembles ONE shirt from their dealt hand (echo first ids) ──
const builds = await collectFresh("teeko/build");
ok(builds.length >= phones.length, "all phones got a teeko/build prompt");
if (builds[0]) {
  ok(Array.isArray(builds[0].m.d.data?.arts), "build prompt carries arts[]");
  ok(Array.isArray(builds[0].m.d.data?.slogans), "build prompt carries slogans[]");
}
for (const { p, m } of builds) {
  m._consumed = true;
  const artId = (m.d.data.arts || [])[0]?.id;
  const sloganId = (m.d.data.slogans || [])[0]?.id;
  p.send(C2S.INTENT, { action: "teeko/build", payload: { artId, sloganId } });
}

// ── GAUNTLET: vote shirt-vs-shirt per match until the champion is crowned. Each
//    phone gets a screen:"vote" with options [{id:"A"|"B",disabled}]; pick the first
//    enabled (you can't vote your own shirt). 3 shirts → 2 matches.
let matches = 0;
let champion = null;
for (let guard = 0; guard < 6 && !champion; guard++) {
  champion = tv.inbox.find(
    (m) => m.t === S2C.TV && m.d.scene === "tee_ko" && m.d.data?.state === "champion"
  );
  if (champion) break;

  const votes = await collectFresh("vote", 9000);
  // It's possible the champion arrived before a vote round materialized (1 shirt path).
  champion = tv.inbox.find(
    (m) => m.t === S2C.TV && m.d.scene === "tee_ko" && m.d.data?.state === "champion"
  );
  if (champion) break;
  if (votes.length < phones.length) break;

  matches++;
  for (const { p, m } of votes) {
    m._consumed = true;
    const opt = (m.d.data.options || []).find((o) => !o.disabled) || (m.d.data.options || [])[0];
    if (opt) p.send(C2S.INTENT, { action: "vote", payload: { choice: opt.id } });
  }

  // Wait for this matchup to resolve before the next one.
  await tv.until(
    S2C.TV, (m) => m.d.scene === "tee_ko" && m.d.data?.state === "match_reveal", 9000
  );
}

ok(matches >= 1, `drove at least one gauntlet match (saw ${matches})`);
champion = champion || await tv.until(
  S2C.TV, (m) => m.d.scene === "tee_ko" && m.d.data?.state === "champion", 9000
);
ok(champion, "TV champion (winning shirt) payload");

// ── Final scoreboard (finale:true) ──
const sb = await awaitScoreboard(tv, ok, { label: "final scoreboard", timeout: 14000 });
if (sb && sb.d?.data) {
  ok(sb.d.data.finale === true, "scoreboard carries finale:true (Tee K.O. is the finale game)");
}

console.log(`\n=== RESULT: ${s.pass} passed, ${s.fail} failed ===\n`);
process.exit(s.fail ? 1 : 0);
