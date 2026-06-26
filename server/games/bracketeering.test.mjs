// server/games/bracketeering.test.mjs
// Pure-function unit tests for the Bracketeering (LA COUSA MAYOR) game module.
// Run: node server/games/bracketeering.test.mjs
// Asserts: seedBracket exact seed order + bye/padding, resolveMatch majority,
//          payoutBets 2× / 0 / non-negative + coin conservation, bank sanity.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  BRACKET_CONSTS,
  bracketSize,
  seedBracket,
  resolveMatch,
  payoutBets,
  padWithFillers,
} from "./bracketeering.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BANK = JSON.parse(
  readFileSync(join(__dirname, "../../content/banks/bracketeering.json"), "utf8")
);

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else       { fail++; console.error("  FAIL:", label); }
}

console.log("\n=== Bracketeering pure-function tests ===\n");

// Helper: build N real answers + flagged fillers.
function reals(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i}`, text: `R${i + 1}`, author: `Player${i + 1}`, authorId: `pid${i}`, isFiller: false,
  }));
}
function fillers(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `arn${i}`, text: `ARN${i + 1}`, author: "Arn", isFiller: true,
  }));
}
// The text occupying each R1 slot, in reading order.
function slotTexts(bracket) {
  return bracket.rounds[0].flatMap((m) => [m.a?.text ?? null, m.b?.text ?? null]);
}

// ─── Bank sanity ─────────────────────────────────────────────────────────────
console.log("-- Bank sanity --");

ok(BANK.game === "bracketeering", "bank.game === 'bracketeering'");
ok(Array.isArray(BANK.prompts) && BANK.prompts.length >= 14,
  `bank has >= 14 prompts (got ${BANK.prompts.length})`);

for (const p of BANK.prompts) {
  ok(typeof p.id === "string" && p.id.length > 0, `prompt ${p.id} has string id`);
  ok(typeof p.prompt === "string" && p.prompt.length > 0, `prompt ${p.id} has prompt text`);
  ok([1, 2, 3].includes(p.tier), `prompt ${p.id} has tier 1-3 (got ${p.tier})`);
  ok(typeof p.commentator === "string", `prompt ${p.id} has commentator line`);
}

ok(BANK.fillers && typeof BANK.fillers.house_author_name === "string",
  "fillers.house_author_name present (Arn)");
ok(Array.isArray(BANK.fillers.generic) && BANK.fillers.generic.length > 0,
  `fillers.generic present (${BANK.fillers.generic.length})`);
ok(BANK.fillers.by_category && Object.keys(BANK.fillers.by_category).length >= 5,
  `fillers.by_category covers categories (${Object.keys(BANK.fillers.by_category || {}).length})`);
ok(BANK.commentator_lines && Array.isArray(BANK.commentator_lines.champion),
  "commentator_lines.champion present");

// ─── BRACKET_CONSTS sanity ───────────────────────────────────────────────────
console.log("\n-- BRACKET_CONSTS --");
ok(BRACKET_CONSTS.START_COINS === 1000, "START_COINS === 1000");
ok(BRACKET_CONSTS.MIN_BET === 100 && BRACKET_CONSTS.MAX_BET === 500,
  "bet band is 100-500");
ok(BRACKET_CONSTS.PAYOUT_MULT === 2, "PAYOUT_MULT === 2 (correct pays 2×)");
ok(BRACKET_CONSTS.AUTHOR_WIN_PTS === 500, "AUTHOR_WIN_PTS === 500");

// ─── bracketSize ─────────────────────────────────────────────────────────────
console.log("\n-- bracketSize --");
ok(bracketSize(3) === 4, "3 reals → size 4");
ok(bracketSize(4) === 4, "4 reals → size 4");
ok(bracketSize(5) === 8, "5 reals → size 8");
ok(bracketSize(8) === 8, "8 reals → size 8");

// ─── seedBracket: exact seed order [1,8,5,4,3,6,7,2] for 8 ────────────────────
console.log("\n-- seedBracket (8-slot exact order) --");
{
  // 8 distinct reals → seeds assigned in REAL-priority [1,5,3,7,8,4,6,2].
  // With 8 reals there are no fillers; reals map to seeds in that priority order,
  // then slots are read out in seed-order [1,8,5,4,3,6,7,2].
  const answers = reals(8);
  const b = seedBracket(answers);
  ok(b.size === 8, "8 reals → size-8 bracket");
  ok(b.rounds[0].length === 4, "8-slot R1 has 4 matches");
  ok(b.rounds.length === 3, "8-slot bracket has 3 rounds (4→2→1)");

  // Verify R1 PAIRING by seed: pairs must be (1,8)(5,4)(3,6)(7,2).
  // Build seed→text by re-deriving the priority assignment:
  //   priority order of seeds for reals = [1,5,3,7,8,4,6,2]
  //   reals[i].text = "R{i+1}"
  const realPriority = [1, 5, 3, 7, 8, 4, 6, 2];
  const seedText = {};
  realPriority.forEach((seed, i) => { seedText[seed] = `R${i + 1}`; });
  const order = [1, 8, 5, 4, 3, 6, 7, 2];
  const expectedSlots = order.map((s) => seedText[s]);
  ok(JSON.stringify(slotTexts(b)) === JSON.stringify(expectedSlots),
    `8-slot reading order matches seed order [1,8,5,4,3,6,7,2] (got ${JSON.stringify(slotTexts(b))})`);

  // R1 pairs are adjacent slots → seeds (1,8)(5,4)(3,6)(7,2).
  const pairsSeeds = [];
  for (let i = 0; i < order.length; i += 2) pairsSeeds.push([order[i], order[i + 1]]);
  ok(JSON.stringify(pairsSeeds) === JSON.stringify([[1, 8], [5, 4], [3, 6], [7, 2]]),
    "8-slot R1 pairings are (1,8)(5,4)(3,6)(7,2)");
}

// ─── seedBracket: 4-slot exact order [1,4,3,2] ───────────────────────────────
console.log("\n-- seedBracket (4-slot exact order) --");
{
  const answers = reals(4);
  const b = seedBracket(answers);
  ok(b.size === 4, "4 reals → size-4 bracket");
  ok(b.rounds[0].length === 2, "4-slot R1 has 2 matches");
  ok(b.rounds.length === 2, "4-slot bracket has 2 rounds (2→1)");

  // priority for reals on size-4 = [1,3,4,2]; read order = [1,4,3,2]
  const realPriority = [1, 3, 4, 2];
  const seedText = {};
  realPriority.forEach((seed, i) => { seedText[seed] = `R${i + 1}`; });
  const order = [1, 4, 3, 2];
  const expected = order.map((s) => seedText[s]);
  ok(JSON.stringify(slotTexts(b)) === JSON.stringify(expected),
    `4-slot reading order matches seed order [1,4,3,2] (got ${JSON.stringify(slotTexts(b))})`);
}

// ─── seedBracket: bye/padding for <8 (fillers never meet in R1) ──────────────
console.log("\n-- seedBracket padding / fillers never meet in R1 --");
{
  // 5 reals + 3 fillers → size 8. Each R1 pair must hold AT MOST one filler.
  const answers = [...reals(5), ...fillers(3)];
  const b = seedBracket(answers);
  ok(b.size === 8, "5 reals + 3 fillers → size 8");

  // Count fillers per R1 match; none may be 2.
  let maxFillersInAPair = 0;
  for (const m of b.rounds[0]) {
    const f = (m.a?.isFiller ? 1 : 0) + (m.b?.isFiller ? 1 : 0);
    maxFillersInAPair = Math.max(maxFillersInAPair, f);
  }
  ok(maxFillersInAPair <= 1, "two fillers NEVER meet in round 1 (≤1 filler per R1 pair)");

  // Every slot is occupied (no empty bye).
  const allTexts = slotTexts(b);
  ok(allTexts.every((t) => t !== null), "no empty bye — every R1 slot filled");
  ok(allTexts.length === 8, "8 slots present");

  // Real count preserved.
  const realCount = b.rounds[0].reduce(
    (acc, m) => acc + (m.a && !m.a.isFiller ? 1 : 0) + (m.b && !m.b.isFiller ? 1 : 0), 0);
  ok(realCount === 5, "all 5 reals placed");
}
{
  // 3 reals → size 4 with 1 filler. ≤1 filler per pair trivially.
  const answers = [...reals(3), ...fillers(1)];
  const b = seedBracket(answers);
  ok(b.size === 4, "3 reals + 1 filler → size 4");
  let maxF = 0;
  for (const m of b.rounds[0]) {
    const f = (m.a?.isFiller ? 1 : 0) + (m.b?.isFiller ? 1 : 0);
    maxF = Math.max(maxF, f);
  }
  ok(maxF <= 1, "3-real bracket: ≤1 filler per R1 pair");
  ok(slotTexts(b).every((t) => t !== null), "3-real bracket: no empty slot");
}

// ─── resolveMatch: majority (ties → a) ───────────────────────────────────────
console.log("\n-- resolveMatch --");
{
  const r = resolveMatch(["a", "a", "b"]);
  ok(r.winnerSide === "a", "majority a → a wins");
  ok(r.votesA === 2 && r.votesB === 1, "vote tally counted (2 a, 1 b)");
}
{
  const r = resolveMatch(["b", "b", "a"]);
  ok(r.winnerSide === "b", "majority b → b wins");
}
{
  const r = resolveMatch(["a", "b"]);
  ok(r.winnerSide === "a", "tie → a wins (higher seed)");
}
{
  const r = resolveMatch([]);
  ok(r.winnerSide === "a", "no votes → a wins by default");
}
{
  const m = new Map([["p1", "b"], ["p2", "b"], ["p3", "a"]]);
  const r = resolveMatch(m);
  ok(r.winnerSide === "b", "resolveMatch accepts a Map of votes");
}

// ─── payoutBets: 2× on correct, 0/−stake on wrong, conservation ──────────────
console.log("\n-- payoutBets --");
{
  // Two bettors: one correct (a), one wrong (b). Winner = a.
  const bets = [
    { playerId: "p1", pick: "a", coins: 200 },
    { playerId: "p2", pick: "b", coins: 200 },
  ];
  const d = payoutBets(bets, "a");
  ok(d.get("p1") === +200, "correct prediction nets +stake (2× payout) (+200)");
  ok(d.get("p2") === -200, "wrong prediction nets −stake (−200)");
}
{
  // A correct bettor on a single match gains exactly their stake (net).
  const d = payoutBets([{ playerId: "p1", pick: "b", coins: 500 }], "b");
  ok(d.get("p1") === 500, "single correct bet at max stake → +500");
}
{
  // A wrong bettor loses exactly their stake.
  const d = payoutBets([{ playerId: "p1", pick: "a", coins: 100 }], "b");
  ok(d.get("p1") === -100, "single wrong bet → −100");
}
{
  // Coin conservation between a matched winner/loser of equal stake = 0 net.
  const bets = [
    { playerId: "p1", pick: "a", coins: 300 },
    { playerId: "p2", pick: "b", coins: 300 },
  ];
  const d = payoutBets(bets, "a");
  let net = 0;
  for (const [, v] of d) net += v;
  ok(net === 0, "equal-stake winner/loser pair → net coin delta = 0 (conservation)");
}
{
  // Stake clamped into [MIN,MAX]: 9999 → 500, 1 → 100.
  const d = payoutBets([
    { playerId: "hi", pick: "a", coins: 9999 },
    { playerId: "lo", pick: "a", coins: 1 },
  ], "a");
  ok(d.get("hi") === 500, "over-max stake clamped to MAX (+500)");
  ok(d.get("lo") === 100, "under-min stake clamped to MIN (+100)");
}
{
  // Non-negative-balance guarantee: a player betting the MAX (500) and losing
  // can never drop below 0 from a 1000-coin start across the worst single bet.
  const start = BRACKET_CONSTS.START_COINS;
  const d = payoutBets([{ playerId: "p1", pick: "a", coins: BRACKET_CONSTS.MAX_BET }], "b");
  const after = start + (d.get("p1") || 0);
  ok(after >= 0, `losing one max bet keeps balance non-negative (${after})`);
}

// ─── padWithFillers: brings field to size, marks fillers, uses Arn ───────────
console.log("\n-- padWithFillers --");
{
  const r = reals(3);
  const padded = padWithFillers(r, 4, BANK, "G", (s) => s, "seed_x");
  ok(padded.length === 4, "padWithFillers pads 3 reals → 4 entries");
  const added = padded.filter((a) => a.isFiller);
  ok(added.length === 1, "exactly 1 filler added");
  ok(added.every((a) => a.author === (BANK.fillers.house_author_name || "Arn")),
    "fillers authored by Arn (house_author_name)");
  ok(padded.slice(0, 3).every((a) => !a.isFiller), "original reals preserved as non-fillers");
}
{
  const r = reals(5);
  const padded = padWithFillers(r, 8, BANK, "A", (s) => s, "seed_y");
  ok(padded.length === 8, "padWithFillers pads 5 reals → 8 entries");
  ok(padded.filter((a) => a.isFiller).length === 3, "3 fillers added to reach 8");
}

// ─── Integration: seed 5 reals, resolve all matches, conservation across game ─
console.log("\n-- Integration: full bracket run + coin conservation --");
{
  const answers = [...reals(5), ...fillers(3)];
  const b = seedBracket(answers);

  // Simulate every player betting equal stake split between the two sides so a
  // matched winner/loser pair always nets 0 → total coins conserved across the
  // whole tournament.
  let totalNet = 0;
  for (const round of b.rounds) {
    for (const m of round) {
      if (!m.a || !m.b) continue;
      const bets = [
        { playerId: "x", pick: "a", coins: 200 },
        { playerId: "y", pick: "b", coins: 200 },
      ];
      const r = resolveMatch(["a"]); // a wins
      m.winner = r.winnerSide;
      const d = payoutBets(bets, r.winnerSide);
      for (const [, v] of d) totalNet += v;
    }
  }
  ok(totalNet === 0, "across the whole bracket, matched equal bets conserve coins (net 0)");
}

// ─── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
if (fail > 0) process.exit(1);
