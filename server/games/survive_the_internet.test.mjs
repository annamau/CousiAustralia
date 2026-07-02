// server/games/survive_the_internet.test.mjs
// Pure-function unit tests for the Survive the Internet game module.
// Run: node server/games/survive_the_internet.test.mjs
// Asserts: sattolo (no fixed point + single cycle), routeTwists (no self-route +
//          full coverage), scoreRound (100/20/150 + Gene rules), min_players=3,
//          bank sanity (prompts + 5 templates + scoring constants), PROMPTS_PER_GAME
//          === 4 (3 regular + 1 Final Round), bankConsts round-aware escalation
//          (TWIST_VOTE_PTS+AUTHOR_PITY_PTS double on the final round, BEST_BURN_PTS
//          stays flat — GAME_FIDELITY_SOBREVIVE_A_COUSO.md §2-3).

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  sattolo,
  routeTwists,
  scoreRound,
  bankConsts,
  PROMPTS_PER_GAME,
  GENE,
} from "./survive_the_internet.js";
import surviveModule from "./survive_the_internet.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BANK = JSON.parse(
  readFileSync(join(__dirname, "../../content/banks/survive_the_internet.json"), "utf8")
);

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else       { fail++; console.error("  FAIL:", label); }
}

console.log("\n=== Survive the Internet pure-function tests ===\n");

// ─── Bank sanity ─────────────────────────────────────────────────────────────
console.log("-- Bank structure --");

ok(BANK.game === "survive_the_internet", "bank.game === 'survive_the_internet'");

const promptsBlock = (BANK.items || []).find((b) => b._block === "prompts");
const templatesBlock = (BANK.items || []).find((b) => b._block === "templates");
ok(promptsBlock && Array.isArray(promptsBlock.prompts) && promptsBlock.prompts.length > 0,
  `prompts block has ${promptsBlock?.prompts?.length ?? 0} prompts`);
ok(templatesBlock && Array.isArray(templatesBlock.templates) && templatesBlock.templates.length === 5,
  `templates block has exactly 5 templates (got ${templatesBlock?.templates?.length ?? 0})`);

// The 5 template types
const typeFromId = (id) => {
  const m = (id || "").match(/template_(\w+)$/);
  if (!m) return id;
  return m[1] === "crowdfund" ? "crowdfunding" : m[1];
};
const tplTypes = (templatesBlock?.templates || []).map((t) => typeFromId(t.id)).sort();
ok(JSON.stringify(tplTypes) === JSON.stringify(["checkin", "crowdfunding", "news", "photo", "review"]),
  `template types = review/news/checkin/crowdfunding/photo (got ${JSON.stringify(tplTypes)})`);

// scoring_constants
const SC = BANK.scoring_constants || {};
ok(SC.min_players === 3, `scoring_constants.min_players === 3 (got ${SC.min_players})`);
ok(SC.TWIST_VOTE_PTS === 100, `TWIST_VOTE_PTS === 100 (got ${SC.TWIST_VOTE_PTS})`);
ok(SC.AUTHOR_PITY_PTS === 20, `AUTHOR_PITY_PTS === 20 (got ${SC.AUTHOR_PITY_PTS})`);
ok(SC.BEST_BURN_PTS === 150, `BEST_BURN_PTS === 150 (got ${SC.BEST_BURN_PTS})`);

// module minPlayers
ok(surviveModule.minPlayers === 2, `module.minPlayers === 2 (min_players enforced)`);
ok(surviveModule.id === "survive_the_internet", "module.id === 'survive_the_internet'");

// ─── Round count: 4 (3 regular + 1 Final Round) ──────────────────────────────
console.log("\n-- Round count (PROMPTS_PER_GAME) --");

ok(PROMPTS_PER_GAME === 4, `PROMPTS_PER_GAME === 4 (got ${PROMPTS_PER_GAME})`);
ok(promptsBlock.prompts.length >= PROMPTS_PER_GAME,
  `bank has enough prompts (${promptsBlock.prompts.length}) to cover ${PROMPTS_PER_GAME} rounds without repeats`);

// ─── bankConsts: round-aware Final Round escalation ──────────────────────────
console.log("\n-- bankConsts (final-round-only escalation) --");

// A ctx stub exposing only what bankConsts reads: ctx.bank().
const ctxStub = { bank: () => BANK };

{
  const regular = bankConsts(ctxStub, false);
  ok(regular.TWIST_VOTE_PTS === 100, `round 1-3: TWIST_VOTE_PTS stays flat at 100 (got ${regular.TWIST_VOTE_PTS})`);
  ok(regular.AUTHOR_PITY_PTS === 20, `round 1-3: AUTHOR_PITY_PTS stays flat at 20 (got ${regular.AUTHOR_PITY_PTS})`);
  ok(regular.BEST_BURN_PTS === 150, `round 1-3: BEST_BURN_PTS stays flat at 150 (got ${regular.BEST_BURN_PTS})`);
}
{
  // isFinalRound defaults to false when omitted — rounds 1-3 call bankConsts(ctx)
  // with no second arg in production code, so the default must also stay flat.
  const defaulted = bankConsts(ctxStub);
  ok(defaulted.TWIST_VOTE_PTS === 100, `bankConsts(ctx) with isFinalRound omitted defaults to flat 100 (got ${defaulted.TWIST_VOTE_PTS})`);
}
{
  const final = bankConsts(ctxStub, true);
  ok(final.TWIST_VOTE_PTS === 200, `final round: TWIST_VOTE_PTS doubles 100→200 (got ${final.TWIST_VOTE_PTS})`);
  ok(final.AUTHOR_PITY_PTS === 40, `final round: AUTHOR_PITY_PTS doubles 20→40 (inferred, not independently verified) (got ${final.AUTHOR_PITY_PTS})`);
  ok(final.BEST_BURN_PTS === 150, `final round: BEST_BURN_PTS stays flat at 150 (NOT documented as doubling) (got ${final.BEST_BURN_PTS})`);
}

// Integration: scoreRound fed the FINAL round's doubled consts actually pays double.
{
  const items = [{ id: "i1", originalAuthorId: "A", twistAuthorId: "B" }];
  const votes = new Map([["X", "i1"], ["Y", "i1"]]); // 2 votes
  const regularConsts = bankConsts(ctxStub, false);
  const finalConsts = bankConsts(ctxStub, true);
  const dRegular = scoreRound(items, votes, regularConsts);
  const dFinal = scoreRound(items, votes, finalConsts);
  // regular: B = 2*100 twist + 150 burn = 350; A = 2*20 pity = 40
  ok(dRegular.get("B") === 350, `regular round via bankConsts: B = 350 (got ${dRegular.get("B")})`);
  ok(dRegular.get("A") === 40, `regular round via bankConsts: A = 40 pity (got ${dRegular.get("A")})`);
  // final: B = 2*200 twist + 150 burn (flat) = 550; A = 2*40 pity = 80
  ok(dFinal.get("B") === 550, `final round via bankConsts: B = 2x twist + flat burn = 550 (got ${dFinal.get("B")})`);
  ok(dFinal.get("A") === 80, `final round via bankConsts: A = 2x pity = 80 (got ${dFinal.get("A")})`);
  ok(dFinal.get("B") > dRegular.get("B"), "final round pays strictly more than an equivalent regular round");
}

// ─── sattolo: no fixed point + single cycle ──────────────────────────────────
console.log("\n-- sattolo (single-cycle derangement) --");

function isSingleCycleNoFixedPoint(perm) {
  const n = perm.length;
  // no fixed point
  for (let i = 0; i < n; i++) {
    if (perm[i] === i) return { okFixed: false, okCycle: false };
  }
  // permutation check + single cycle: follow from 0, must visit all n before return.
  const seen = new Set();
  let cur = 0, steps = 0;
  while (!seen.has(cur)) {
    seen.add(cur);
    cur = perm[cur];
    steps++;
    if (steps > n) break; // safety
  }
  const okCycle = seen.size === n && cur === 0;
  return { okFixed: true, okCycle };
}

for (let n = 3; n <= 8; n++) {
  // Run several times to exercise randomness.
  let allGood = true, validPerm = true;
  for (let trial = 0; trial < 50; trial++) {
    const perm = sattolo(n);
    // valid permutation?
    const sorted = [...perm].sort((a, b) => a - b);
    if (JSON.stringify(sorted) !== JSON.stringify(Array.from({ length: n }, (_, i) => i))) {
      validPerm = false;
    }
    const { okFixed, okCycle } = isSingleCycleNoFixedPoint(perm);
    if (!okFixed || !okCycle) allGood = false;
  }
  ok(validPerm, `sattolo(${n}) is a valid permutation of [0..${n - 1}] (50 trials)`);
  ok(allGood, `sattolo(${n}) has no fixed point + is a single ${n}-cycle (50 trials)`);
}

// Deterministic RNG: a fixed rng → deterministic, still single cycle / no fixed point.
{
  let s = 0.123456;
  const rng = () => { s = (s * 9301 + 49297) % 233280 / 233280; return s; };
  const perm = sattolo(6, rng);
  const { okFixed, okCycle } = isSingleCycleNoFixedPoint(perm);
  ok(okFixed && okCycle, "sattolo with injected rng: still no fixed point + single cycle");
}

// n<2 must throw.
{
  let threw = false;
  try { sattolo(1); } catch { threw = true; }
  ok(threw, "sattolo(1) throws (n must be >= 2)");
}

// ─── routeTwists: no self-route + full coverage ──────────────────────────────
console.log("\n-- routeTwists (derangement routing) --");

for (let n = 3; n <= 8; n++) {
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  let noSelf = true, fullCoverageAuthors = true, fullCoverageTwisters = true, oneEach = true;
  for (let trial = 0; trial < 30; trial++) {
    const map = routeTwists(ids);
    // size = n: every author appears once.
    if (map.size !== n) fullCoverageAuthors = false;
    // no self route
    for (const [author, twister] of map) {
      if (author === twister) noSelf = false;
    }
    // every author is twisted exactly once (keys cover all ids)
    const keySet = new Set(map.keys());
    if (keySet.size !== n || !ids.every((id) => keySet.has(id))) fullCoverageAuthors = false;
    // every player twists exactly one answer (values are a permutation of ids)
    const vals = [...map.values()].sort();
    if (JSON.stringify(vals) !== JSON.stringify([...ids].sort())) fullCoverageTwisters = false;
    // each twister appears exactly once
    const valSet = new Set(map.values());
    if (valSet.size !== n) oneEach = false;
  }
  ok(noSelf, `routeTwists(${n}): nobody twists their own answer (30 trials)`);
  ok(fullCoverageAuthors, `routeTwists(${n}): every answer twisted exactly once (30 trials)`);
  ok(fullCoverageTwisters && oneEach, `routeTwists(${n}): every player twists exactly one (30 trials)`);
}

// n=1 → empty map (cannot derange a single author)
{
  const map = routeTwists(["solo"]);
  ok(map.size === 0, "routeTwists(1) → empty map (cannot self-derange)");
}

// ─── scoreRound: 100/20/150 + Gene rules ─────────────────────────────────────
console.log("\n-- scoreRound (scoring + Gene rules) --");

// Helper to build a votes Map.
const votesMap = (pairs) => new Map(pairs);

// Basic: twist author gets 100/vote, original author gets 20/vote pity, best-burn +150.
{
  // item i1: original by A, twisted by B. item i2: original by B, twisted by A.
  const items = [
    { id: "i1", originalAuthorId: "A", twistAuthorId: "B" },
    { id: "i2", originalAuthorId: "B", twistAuthorId: "A" },
  ];
  // i1 gets 2 votes, i2 gets 1 vote → i1 is best-burn.
  const votes = votesMap([["X", "i1"], ["Y", "i1"], ["Z", "i2"]]);
  const d = scoreRound(items, votes);
  // B: twist 2*100=200 + best-burn 150 = 350; pity for B (original of i2, 1 vote) +20 = 370
  // A: twist 1*100=100; pity for A (original of i1, 2 votes) +40 = 140
  ok(d.get("B") === 370, `B = 200 twist + 150 burn + 20 pity = 370 (got ${d.get("B")})`);
  ok(d.get("A") === 140, `A = 100 twist + 40 pity = 140 (got ${d.get("A")})`);
}

// Pure per-vote check: twist author gets exactly 100/vote.
{
  const items = [{ id: "i1", originalAuthorId: "A", twistAuthorId: "B" }];
  const votes = votesMap([["X", "i1"], ["Y", "i1"], ["Z", "i1"]]); // 3 votes
  const d = scoreRound(items, votes);
  // B: 3*100=300 twist + 150 best-burn = 450; A: 3*20=60 pity
  ok(d.get("B") === 450, `single item, 3 votes: B = 300 twist + 150 burn = 450 (got ${d.get("B")})`);
  ok(d.get("A") === 60, `original author A = 3*20 = 60 pity (got ${d.get("A")})`);
}

// Best-burn goes to the TOP twist only.
{
  const items = [
    { id: "i1", originalAuthorId: "A", twistAuthorId: "B" },
    { id: "i2", originalAuthorId: "B", twistAuthorId: "C" },
  ];
  const votes = votesMap([["X", "i2"], ["Y", "i2"], ["Z", "i1"]]); // i2 wins (2 vs 1)
  const d = scoreRound(items, votes);
  // C: 2*100 + 150 = 350; B: 1*100 twist + 2*20 pity(orig of i2) = 100 + 40 = 140
  // A: pity orig of i1, 1 vote = 20
  ok(d.get("C") === 350, `best-burn to top twist C = 200 + 150 = 350 (got ${d.get("C")})`);
  ok(d.get("B") === 140, `B = 100 twist + 40 pity = 140 (got ${d.get("B")})`);
  ok(d.get("A") === 20, `A = 20 pity (got ${d.get("A")})`);
}

// GENE rule (1): votes on a Gene-AUTHORED TWIST pay nobody (no twist pts, no pity,
//   no best-burn) — even if that item has the most votes.
{
  const items = [
    { id: "i1", originalAuthorId: "A", twistAuthorId: GENE }, // Gene twisted A's answer
    { id: "i2", originalAuthorId: "B", twistAuthorId: "C" },
  ];
  // i1 has the MOST votes but is Gene-authored → discarded entirely.
  const votes = votesMap([["X", "i1"], ["Y", "i1"], ["Z", "i1"], ["W", "i2"]]);
  const d = scoreRound(items, votes);
  ok(!d.has(GENE), "Gene never appears in score deltas");
  ok(d.get("A") === undefined, "no pity to A: votes on Gene-authored twist of A's answer are discarded");
  // C still gets paid for i2 (1 vote). best-burn cannot go to Gene's item → goes to C.
  ok(d.get("C") === 250, `C = 100 twist + 150 best-burn = 250 (Gene item can't win burn) (got ${d.get("C")})`);
  ok(d.get("B") === 20, `B = 20 pity (orig of i2) (got ${d.get("B")})`);
}

// GENE rule (2): a GENE-AUTHORED ORIGINAL gives NO pity (but the human twister IS paid).
{
  const items = [
    { id: "i1", originalAuthorId: GENE, twistAuthorId: "B" }, // B twisted a Gene answer
  ];
  const votes = votesMap([["X", "i1"], ["Y", "i1"]]); // 2 votes
  const d = scoreRound(items, votes);
  ok(!d.has(GENE), "Gene original: Gene gets no pity (never in deltas)");
  // B is human: 2*100 twist + 150 best-burn = 350
  ok(d.get("B") === 350, `B (human twist of Gene original) = 200 + 150 = 350 (got ${d.get("B")})`);
}

// No votes anywhere → no deltas, no best-burn.
{
  const items = [{ id: "i1", originalAuthorId: "A", twistAuthorId: "B" }];
  const d = scoreRound(items, new Map());
  ok(d.size === 0, "no votes → no score deltas (no best-burn awarded)");
}

// Best-burn requires at least one human-authored voted item; if only Gene item is
// voted, nobody wins best-burn.
{
  const items = [
    { id: "i1", originalAuthorId: "A", twistAuthorId: GENE },
    { id: "i2", originalAuthorId: "B", twistAuthorId: "C" }, // zero votes
  ];
  const votes = votesMap([["X", "i1"], ["Y", "i1"]]); // only Gene item voted
  const d = scoreRound(items, votes);
  ok(d.size === 0, "only Gene item voted → nobody scores, no best-burn");
}

// Constants override are honored.
{
  const items = [{ id: "i1", originalAuthorId: "A", twistAuthorId: "B" }];
  const votes = votesMap([["X", "i1"]]);
  const d = scoreRound(items, votes, { TWIST_VOTE_PTS: 10, AUTHOR_PITY_PTS: 1, BEST_BURN_PTS: 5 });
  ok(d.get("B") === 15, `override consts: B = 10 twist + 5 burn = 15 (got ${d.get("B")})`);
  ok(d.get("A") === 1, `override consts: A = 1 pity (got ${d.get("A")})`);
}

// ─── Integration: routeTwists feeds scoreRound shape ─────────────────────────
console.log("\n-- Integration: routing → items → scoreRound --");

{
  const ids = ["A", "B", "C", "D"];
  const routing = routeTwists(ids); // author → twister
  // Build one item per author (twisted by routing).
  const items = [...routing].map(([author, twister], i) => ({
    id: `it${i}`, originalAuthorId: author, twistAuthorId: twister,
  }));
  ok(items.length === 4, "4 items built from a 4-author routing");
  // Each twister is unique → a valid round.
  const twisterSet = new Set(items.map((it) => it.twistAuthorId));
  ok(twisterSet.size === 4, "each item has a distinct twist author (single-cycle coverage)");
  // No item is self-twisted.
  ok(items.every((it) => it.originalAuthorId !== it.twistAuthorId),
    "no item is twisted by its own author");
  // Score a round where every item gets one vote.
  const votes = votesMap(items.map((it, i) => [`v${i}`, it.id]));
  const d = scoreRound(items, votes);
  // Each twister gets 100 (1 vote); each author gets 20 pity; one gets +150 burn.
  let total = 0;
  for (const v of d.values()) total += v;
  // 4*100 (twist) + 4*20 (pity) + 150 (one burn) = 400 + 80 + 150 = 630
  ok(total === 630, `integration total points = 630 (got ${total})`);
}

// ─── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
if (fail > 0) process.exit(1);
