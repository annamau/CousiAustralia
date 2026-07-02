// E2E: a full Tee K.O. / COUSO K.O. (the FINALE game) over real sockets — TV + 3 phones.
// Runway: VIP-skip tutorial → 3-ROUND GAUNTLET (Jackbox 3 fidelity, not a single bracket
// pass — see docs/specs/GAME_FIDELITY_COUSO_KO.md):
//   ROUND 1 — full draw (×2/player) → slogan (×2/player) → build (×1) → gauntlet
//     → a round champion + streak winner (no crowning yet).
//   ROUND 2 — a LIGHTER rebuild (×1 draw, ×1 slogan, recycling round 1's unused
//     pieces) → build (×1) → gauntlet → another champion + streak winner.
//   ROUND 3 (FINALS) — NO new draw/slogan/build at all. Seeds directly from the
//     (≤4, deduped) round-1/round-2 champions+streak-winners → one final gauntlet
//     → the OVERALL champion (crownChampion fires exactly once, here).
//
//   draw    → screen:"teeko/draw"   INTENT {action:"teeko/draw_done", payload:{png:"data:image/png;base64,…"}}
//             (server only checks png.startsWith("data:image"); a tiny dataURL is fine)
//   slogan  → screen:"teeko/slogan" INTENT {action:"submit_text", payload:{text}}
//   build   → screen:"teeko/build" {arts:[{id,png}], slogans:[{id,text}]}
//             INTENT {action:"teeko/build", payload:{artId, sloganId}}  (echo first dealt ids)
//   gauntlet→ screen:"vote" {options:[{id:"A"|"B",label}]}  INTENT {action:"vote", payload:{choice}}
//             (§4 fidelity: self-voting is ALLOWED — options carry no `disabled` flag now)
//   finalists_reveal → TV-only beat between round 2's last match and round 3's first
//             (no player prompt; this script just lets it pass through)
//   champion→ TV state:"champion"; finishGame → scoreboard {finale:true}
//
// 3 players → round 1: 3 shirts (one pair + one bye, 2 matches). Round 2: 3 shirts
// again (lighter rebuild). Round 3 (finals): ≤4 seeded finalists (2-3 in practice
// with 3 players, since round1/round2 champion+streak can overlap) → 1-2 matches.
import {
  bootToGame, makeScore, awaitScoreboard, wait, C2S, S2C,
} from "./_e2e_helpers.mjs";

// A 1×1 transparent PNG dataURL — valid (startsWith "data:image").
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

console.log("\n=== Tee K.O. E2E: full 3-round finale game over real sockets ===\n");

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

// Drive ONE full draw→slogan→build round (works for round 1's full quota AND
// round 2's lighter quota — reads `total` off the live prompt rather than
// assuming a fixed count, so it's quota-agnostic). Returns false (and logs a
// failure) if any phase doesn't fully materialize within its timeout.
async function playDrawSloganBuild(roundLabel) {
  // DRAW — loop submitting until a phone's draw prompt stops reappearing
  // (server re-prompts for the next drawing; total comes off the live data).
  let drawSubs = 0, drawQuota = null;
  for (let i = 0; i < 5; i++) { // generous upper bound (round 1 quota is 2; round 2 is 1)
    const draws = await collectFresh("teeko/draw", 4000);
    if (draws.length === 0) break; // this round's draw phase is fully done
    if (draws.length < phones.length) {
      ok(false, `${roundLabel} draw pass ${i + 1}: all phones got a teeko/draw prompt (got ${draws.length}/${phones.length})`);
      return false;
    }
    drawQuota = draws[0]?.m.d.data?.total ?? drawQuota;
    for (const { p, m } of draws) {
      m._consumed = true;
      p.send(C2S.INTENT, { action: "teeko/draw_done", payload: { png: TINY_PNG } });
      drawSubs++;
    }
  }
  ok(drawSubs === phones.length * (drawQuota ?? drawSubs / phones.length),
    `${roundLabel}: collected ${drawSubs} drawings (quota ${drawQuota ?? "?"}/player)`);

  // SLOGAN — same loop shape.
  let slogSubs = 0, slogQuota = null;
  for (let i = 0; i < 5; i++) {
    const slogs = await collectFresh("teeko/slogan", 4000);
    if (slogs.length === 0) break;
    if (slogs.length < phones.length) {
      ok(false, `${roundLabel} slogan pass ${i + 1}: all phones got a teeko/slogan prompt (got ${slogs.length}/${phones.length})`);
      return false;
    }
    slogQuota = slogs[0]?.m.d.data?.total ?? slogQuota;
    for (const { p, m } of slogs) {
      m._consumed = true;
      p.send(C2S.INTENT, { action: "submit_text", payload: { text: `frase ${p.name} r${i + 1}` } });
      slogSubs++;
    }
  }
  ok(slogSubs === phones.length * (slogQuota ?? slogSubs / phones.length),
    `${roundLabel}: collected ${slogSubs} slogans (quota ${slogQuota ?? "?"}/player)`);

  // BUILD — each player assembles ONE shirt from their dealt hand (echo first ids).
  const builds = await collectFresh("teeko/build", 6000);
  ok(builds.length >= phones.length, `${roundLabel}: all phones got a teeko/build prompt`);
  if (builds.length < phones.length) return false;
  if (builds[0]) {
    ok(Array.isArray(builds[0].m.d.data?.arts), `${roundLabel}: build prompt carries arts[]`);
    ok(Array.isArray(builds[0].m.d.data?.slogans), `${roundLabel}: build prompt carries slogans[]`);
  }
  for (const { p, m } of builds) {
    m._consumed = true;
    const artId = (m.d.data.arts || [])[0]?.id;
    const sloganId = (m.d.data.slogans || [])[0]?.id;
    p.send(C2S.INTENT, { action: "teeko/build", payload: { artId, sloganId } });
  }
  return true;
}

// Drive every gauntlet match until EITHER a champion appears OR the server
// moves on to something that isn't a vote (a fresh draw prompt = next round
// started; a finalists_reveal beat has no player prompt at all). Returns
// { champion, sawNextDrawPrompt } so the caller knows which branch happened.
async function playGauntletUntilStuck(maxMatches = 8) {
  let matches = 0;
  let champion = null;
  for (let guard = 0; guard < maxMatches && !champion; guard++) {
    champion = tv.inbox.find(
      (m) => m.t === S2C.TV && m.d.scene === "tee_ko" && m.d.data?.state === "champion"
    );
    if (champion) break;

    const votes = await collectFresh("vote", 5000);
    champion = tv.inbox.find(
      (m) => m.t === S2C.TV && m.d.scene === "tee_ko" && m.d.data?.state === "champion"
    );
    if (champion) break;
    if (votes.length < phones.length) break; // no more votes this stretch — round's gauntlet is over

    matches++;
    for (const { p, m } of votes) {
      m._consumed = true;
      // §4 fidelity: self-voting is allowed now — just take the first option.
      const opt = (m.d.data.options || [])[0];
      if (opt) p.send(C2S.INTENT, { action: "vote", payload: { choice: opt.id } });
    }

    // Wait for this matchup to resolve before the next one.
    await tv.until(
      S2C.TV, (m) => m.d.scene === "tee_ko" && m.d.data?.state === "match_reveal", 9000
    );
  }
  return { matches, champion };
}

// ── ROUND 1: full draw/slogan/build → gauntlet ───────────────────────────────
const r1Built = await playDrawSloganBuild("round 1");
ok(r1Built, "round 1: draw/slogan/build phase completed");

let { matches: r1Matches, champion } = await playGauntletUntilStuck();
ok(r1Matches >= 1, `round 1 gauntlet: drove at least one match (saw ${r1Matches})`);
ok(!champion, "round 1 gauntlet does NOT crown a champion early (the §2 structural fix this whole rewrite is about)");

// ── ROUND 2: a LIGHTER rebuild (recycled pieces) → gauntlet ──────────────────
if (!champion) {
  const r2Built = await playDrawSloganBuild("round 2");
  ok(r2Built, "round 2: lighter draw/slogan/build phase completed (recycling round 1's unused pieces)");

  const r2 = await playGauntletUntilStuck();
  champion = r2.champion;
  ok(r2.matches >= 1, `round 2 gauntlet: drove at least one match (saw ${r2.matches})`);
  ok(!champion, "round 2 gauntlet does NOT crown a champion either — finals (round 3) still need to run");
}

// ── ROUND 3 (FINALS): no draw/slogan/build — wait past the finalists_reveal
//    beat (TV-only, no player prompt to drive) straight into its gauntlet ────
if (!champion) {
  // finalists_reveal is a brief TV-only hold; no player action needed — just
  // let playGauntletUntilStuck's vote-collection loop ride past it (it'll
  // simply find no "vote" prompts yet and the await/poll naturally waits).
  const finalistsBeat = await tv.until(
    S2C.TV, (m) => m.d.scene === "tee_ko" && m.d.data?.state === "finalists_reveal", 9000
  );
  ok(finalistsBeat, "round 3: TV pushed the finalists_reveal beat (§7) before finals matches began");
  if (finalistsBeat) {
    ok(Array.isArray(finalistsBeat.d.data?.finalists) && finalistsBeat.d.data.finalists.length >= 1,
      `finalists_reveal carries a non-empty finalists[] (got ${finalistsBeat.d.data?.finalists?.length ?? 0})`);
    ok(finalistsBeat.d.data.finalists.length <= 4,
      `finalists_reveal seeds from AT MOST 4 finalists (got ${finalistsBeat.d.data.finalists.length})`);
  }

  const r3 = await playGauntletUntilStuck();
  champion = r3.champion;
  ok(r3.matches >= 1 || champion, `round 3 (finals) gauntlet: drove at least one match or already crowned (saw ${r3.matches} matches)`);
}

champion = champion || await tv.until(
  S2C.TV, (m) => m.d.scene === "tee_ko" && m.d.data?.state === "champion", 9000
);
ok(champion, "TV champion (the OVERALL winning shirt, crowned at the TRUE end of round 3) payload");

// crownChampion must fire EXACTLY ONCE across the whole 3-round game — scan the
// WHOLE inbox (not just the latest) for every "champion" TV push the harness saw.
const allChampionPushes = tv.inbox.filter(
  (m) => m.t === S2C.TV && m.d.scene === "tee_ko" && m.d.data?.state === "champion"
);
ok(allChampionPushes.length === 1, `EXACTLY ONE "champion" TV push seen across the entire 3-round game (got ${allChampionPushes.length})`);

// ── Final scoreboard (finale:true) ──
const sb = await awaitScoreboard(tv, ok, { label: "final scoreboard", timeout: 14000 });
if (sb && sb.d?.data) {
  ok(sb.d.data.finale === true, "scoreboard carries finale:true (Tee K.O. is the finale game)");
}

console.log(`\n=== RESULT: ${s.pass} passed, ${s.fail} failed ===\n`);
process.exit(s.fail ? 1 : 0);
