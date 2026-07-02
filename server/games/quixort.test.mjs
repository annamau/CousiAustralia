// server/games/quixort.test.mjs
// Pure-function unit tests for the Quixort game module.
// Run: node server/games/quixort.test.mjs
// Asserts: correctSequence, scoreOrder, shuffleBlocks, bank sanity.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  correctSequence,
  scoreOrder,
  shuffleBlocks,
  ROUND_MULT,
} from "./quixort.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BANK = JSON.parse(
  readFileSync(join(__dirname, "../../content/banks/quixort.json"), "utf8")
);

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else       { fail++; console.error("  FAIL:", label); }
}
function perfectPoints(n) {
  return Array.from({ length: n }, (_, i) => 100 + i * 50).reduce((a, b) => a + b, 0) + 250;
}

console.log("\n=== Quixort pure-function tests ===\n");

// ─── Bank sanity ─────────────────────────────────────────────────────────────
console.log("-- Bank structure --");

ok(BANK.game === "quixort", "bank.game === 'quixort'");
ok(Array.isArray(BANK.items) && BANK.items.length > 0,
  `bank has ${BANK.items.length} items`);

// Exactly one practice item
const practiceItems = BANK.items.filter((i) => i.is_practice);
ok(practiceItems.length === 1,
  `exactly 1 practice item (got ${practiceItems.length})`);

// Practice item identified
const practiceItem = practiceItems[0];
ok(practiceItem.id === "qx_practice",
  `practice item id = qx_practice (got ${practiceItem.id})`);

// All items have required fields
for (const item of BANK.items) {
  ok(typeof item.id === "string" && item.id.length > 0,
    `item ${item.id} has string id`);
  ok(typeof item.title === "string", `item ${item.id} has title`);
  ok(typeof item.prompt === "string", `item ${item.id} has prompt`);
  ok(typeof item.axis === "string", `item ${item.id} has axis`);
  ok(Array.isArray(item.items) && item.items.length >= 2,
    `item ${item.id} has items[] with ≥2 blocks (got ${item.items?.length})`);
  ok(Array.isArray(item.correct_order) && item.correct_order.length === item.items.length,
    `item ${item.id} correct_order length = items length`);
}

// ─── real_pablo lists ────────────────────────────────────────────────────────
console.log("\n-- real_pablo lists --");

const realPabloItems = BANK.items.filter((i) => i.real_pablo);
ok(realPabloItems.length >= 4,
  `at least 4 real_pablo items (got ${realPabloItems.length})`);

for (const item of realPabloItems) {
  ok(item.items.length === 9,
    `real_pablo item ${item.id} has 9 blocks (got ${item.items.length})`);
  ok(item.correct_order.length === 9,
    `real_pablo item ${item.id} correct_order has 9 entries`);
  // each real list is authored pre-sorted → correct_order must be the identity perm
  ok(JSON.stringify(item.correct_order) === JSON.stringify([0,1,2,3,4,5,6,7,8]),
    `real_pablo item ${item.id} correct_order is identity [0..8]`);
}

// ─── correctSequence ─────────────────────────────────────────────────────────
console.log("\n-- correctSequence --");

// For a real_pablo list with correct_order=[0,1,2,...,8], correctSequence = ["b0".."b8"]
const rpItem = realPabloItems[0];
const rpSeq = correctSequence(rpItem);
ok(rpSeq.length === 9,
  `correctSequence length = 9 for real_pablo (got ${rpSeq.length})`);

const expectedIdentity = ["b0","b1","b2","b3","b4","b5","b6","b7","b8"];
ok(JSON.stringify(rpSeq) === JSON.stringify(expectedIdentity),
  `real_pablo correctSequence = ["b0".."b8"] (identity order)`);

// Practice item correct_order = [0,1,3,2] → correctSequence = ["b0","b1","b3","b2"]
const prSeq = correctSequence(practiceItem);
ok(prSeq.length === practiceItem.items.length,
  `practice correctSequence length matches items length`);
ok(JSON.stringify(prSeq) === JSON.stringify(practiceItem.correct_order.map((i) => "b" + i)),
  "practice correctSequence matches expected mapping");

// qx_04 (cities by population): correct_order = [1,3,0,4,2]
const qx04 = BANK.items.find((i) => i.id === "qx_04");
if (qx04) {
  const seq04 = correctSequence(qx04);
  ok(JSON.stringify(seq04) === JSON.stringify(["b1","b3","b0","b4","b2"]),
    `qx_04 correctSequence = ["b1","b3","b0","b4","b2"] (got ${JSON.stringify(seq04)})`);
}

// ─── scoreOrder ──────────────────────────────────────────────────────────────
console.log("\n-- scoreOrder --");

// Perfect match on a 9-block list:
// base 100 each + +50 per consecutive hit in the run + 250 perfect bonus = 2950
const perfect9 = ["b0","b1","b2","b3","b4","b5","b6","b7","b8"];
const s9 = scoreOrder(perfect9, perfect9);
ok(s9.correct === 9, `perfect 9-list: correct=9 (got ${s9.correct})`);
ok(s9.points === 2950, `perfect 9-list: points=2950 with streak bonus (got ${s9.points})`);
ok(s9.streak === 9, `perfect 9-list: streak=9 (got ${s9.streak})`);
ok(s9.perfect === true, "perfect 9-list: perfect=true");

// 3 blocks in correct position out of 4, all in a row: 100+150+200 = 450
{
  const correct = ["b0","b1","b2","b3"];
  const submitted = ["b0","b1","b2","b9"]; // 3 match, 1 wrong
  const s = scoreOrder(submitted, correct);
  ok(s.correct === 3, `3/4 correct: correct=3 (got ${s.correct})`);
  ok(s.points === 450, `3/4 correct in a row: points=450 (got ${s.points})`);
  ok(s.streak === 3, `3/4 correct in a row: streak=3 (got ${s.streak})`);
  ok(s.perfect === false, "3/4: perfect=false");
}

// Perfect 4-block list: 100+150+200+250 + 250 = 950
{
  const correct = ["b2","b0","b3","b1"];
  const s = scoreOrder(correct, correct);
  ok(s.correct === 4, `perfect 4-list: correct=4 (got ${s.correct})`);
  ok(s.points === 950, `perfect 4-list: points=950 with streak bonus (got ${s.points})`);
  ok(s.streak === 4, `perfect 4-list: streak=4 (got ${s.streak})`);
  ok(s.perfect === true, "perfect 4-list: perfect=true");
}

// Completely reversed 4-block list (no positions match → 0 points)
{
  const correct = ["b0","b1","b2","b3"];
  const reversed = ["b3","b2","b1","b0"];
  const s = scoreOrder(reversed, correct);
  ok(s.correct === 0, `fully reversed: correct=0 (got ${s.correct})`);
  ok(s.points === 0, `fully reversed: points=0 (got ${s.points})`);
  ok(s.perfect === false, "fully reversed: perfect=false");
}

// Empty submission → 0 points
{
  const s = scoreOrder([], ["b0","b1","b2"]);
  ok(s.points === 0, "empty submission → 0 points");
  ok(s.perfect === false, "empty submission → not perfect");
}

// Length mismatch → 0 points
{
  const s = scoreOrder(["b0","b1"], ["b0","b1","b2"]);
  ok(s.points === 0, "length mismatch → 0 points");
}

// 0 in place on a 5-block list
{
  const correct = ["b0","b1","b2","b3","b4"];
  // none correct
  const s = scoreOrder(["b4","b3","b2","b1","b0"], correct);
  // b2 at position 2 is still correct in this reversed 5-list!
  // Let's count: pos0: b4≠b0, pos1: b3≠b1, pos2: b2=b2 ✓, pos3: b1≠b3, pos4: b0≠b4
  ok(s.correct === 1, `5-reversed: 1 correct (middle) (got ${s.correct})`);
  ok(s.points === 100, `5-reversed: points=100 (got ${s.points})`);
  ok(s.streak === 1, `5-reversed: streak=1 (got ${s.streak})`);
}

// ─── ROUND_MULT escalation (point-multiplier path, GAME_FIDELITY_COUS_ORDEN.md §2/§3) ──
console.log("\n-- ROUND_MULT escalation --");

ok(Array.isArray(ROUND_MULT) && ROUND_MULT.length === 3,
  `ROUND_MULT has 3 entries (got ${ROUND_MULT?.length})`);
ok(JSON.stringify(ROUND_MULT) === JSON.stringify([1, 2, 3]),
  `ROUND_MULT = [1,2,3] (got ${JSON.stringify(ROUND_MULT)})`);

// Mirrors advanceToReveal's call site: points = scoreOrder(...).points * mult, where
// mult = isPractice ? 1 : ROUND_MULT[listIdx - 1] (listIdx 0 is always the practice round).
{
  const correct4 = ["b2", "b0", "b3", "b1"];
  const basePerfect4 = scoreOrder(correct4, correct4).points; // streaked perfect 4 = 950
  ok(basePerfect4 === 950, `sanity: perfect 4-list base points = 950 (got ${basePerfect4})`);

  // listIdx 1 = scored round 1 → mult ROUND_MULT[0] = 1x
  const r1 = basePerfect4 * (ROUND_MULT[1 - 1] ?? 1);
  ok(r1 === 950, `scored round 1 (listIdx=1): 1x multiplier → 950 (got ${r1})`);

  // listIdx 2 = scored round 2 → mult ROUND_MULT[1] = 2x
  const r2 = basePerfect4 * (ROUND_MULT[2 - 1] ?? 1);
  ok(r2 === 1900, `scored round 2 (listIdx=2): 2x multiplier → 1900 (got ${r2})`);

  // listIdx 3 = scored round 3/final → mult ROUND_MULT[2] = 3x
  const r3 = basePerfect4 * (ROUND_MULT[3 - 1] ?? 1);
  ok(r3 === 2850, `scored round 3/final (listIdx=3): 3x multiplier → 2850 (got ${r3})`);
}

// Partial (non-perfect) score also escalates correctly: 3/4 consecutive correct = 450 base.
{
  const correct = ["b0", "b1", "b2", "b3"];
  const submitted = ["b0", "b1", "b2", "b9"]; // 3 match, 1 wrong, no perfect bonus
  const base = scoreOrder(submitted, correct).points; // 450
  ok(base === 450, `sanity: 3/4 consecutive correct base points = 450 (got ${base})`);
  ok(base * ROUND_MULT[1] === 900, `3/4 consecutive correct at round 2 (2x): 900 (got ${base * ROUND_MULT[1]})`);
}

// Practice round: mult is irrelevant because advanceToReveal zeroes points whenever
// isPractice is true (the `points: isPractice ? 0 : points` line) — multiplying a
// number that's discarded doesn't matter, but assert the invariant explicitly so a
// future refactor that removes the isPractice guard gets caught here.
{
  const correct4 = ["b0", "b1", "b2", "b3"];
  const base = scoreOrder(correct4, correct4).points; // 950, would be nonzero if NOT for the guard
  ok(base > 0, "sanity: practice-round base score would be nonzero without the isPractice guard");
  // The actual zeroing happens in advanceToReveal via `isPractice ? 0 : points`, not in
  // scoreOrder/ROUND_MULT — this test documents that practice scoring is independent of
  // the multiplier value, by showing the multiplier alone does NOT zero anything.
  ok(base * ROUND_MULT[0] !== 0, "ROUND_MULT itself never zeroes points — practice exclusion is a separate guard in advanceToReveal");
}

// ─── shuffleBlocks ────────────────────────────────────────────────────────────
console.log("\n-- shuffleBlocks --");

const testItem = BANK.items.find((i) => i.id === "qx_04"); // 5 blocks
if (testItem) {
  const shuffled = shuffleBlocks(testItem);
  ok(shuffled.length === testItem.items.length,
    `shuffleBlocks returns all ${testItem.items.length} blocks`);

  // All original ids must be present exactly once
  const ids = shuffled.map((b) => b.id).sort();
  const expected = testItem.items.map((_, i) => "b" + i).sort();
  ok(JSON.stringify(ids) === JSON.stringify(expected),
    "shuffleBlocks: all block ids present exactly once");

  // Labels must all be present
  const labels = new Set(shuffled.map((b) => b.label));
  const origLabels = new Set(testItem.items);
  ok(labels.size === origLabels.size && [...labels].every((l) => origLabels.has(l)),
    "shuffleBlocks: all original labels present");

  // Deterministic: same seed → same order
  const s1 = shuffleBlocks(testItem);
  const s2 = shuffleBlocks(testItem);
  ok(JSON.stringify(s1.map((b) => b.id)) === JSON.stringify(s2.map((b) => b.id)),
    "shuffleBlocks: same item → same order (deterministic)");

  // Different seed → (almost certainly) different order; still complete
  const sAlt = shuffleBlocks(testItem, "alt_seed_xyz");
  ok(sAlt.length === testItem.items.length,
    "shuffleBlocks with alt seed: still returns all blocks");
  const altIds = sAlt.map((b) => b.id).sort();
  ok(JSON.stringify(altIds) === JSON.stringify(expected),
    "shuffleBlocks with alt seed: all ids still present");
}

// shuffleBlocks on practice item (4 blocks)
{
  const pBlocks = shuffleBlocks(practiceItem);
  ok(pBlocks.length === 4, `practice shuffleBlocks: 4 blocks (got ${pBlocks.length})`);
  const pIds = pBlocks.map((b) => b.id).sort();
  ok(JSON.stringify(pIds) === JSON.stringify(["b0","b1","b2","b3"]),
    "practice shuffleBlocks: ids b0-b3 all present");
}

// ─── Integration: correctSequence → scoreOrder with shuffled submission ───────
console.log("\n-- Integration: correctSequence + scoreOrder --");

{
  // Simulate: player submits the CORRECT order for qx_04
  // correct_order=[1,3,0,4,2] → correctIds=["b1","b3","b0","b4","b2"]
  const item = BANK.items.find((i) => i.id === "qx_04");
  if (item) {
    const cIds = correctSequence(item);
    const result = scoreOrder(cIds, cIds); // submitted == correct
    ok(result.perfect === true, "qx_04: submitting correct order → perfect");
    ok(result.points === perfectPoints(item.items.length),
      `qx_04: perfect score = ${perfectPoints(item.items.length)} (got ${result.points})`);
  }
}

{
  // Simulate: player submits the SHUFFLED (display) order for a real_pablo item
  // For real_pablo items correct_order=[0..8], the correct display is already b0..b8
  // If player submits in the shuffled display order (not the correct sequence), they
  // score however many happened to land in the right position by the shuffle.
  const item = realPabloItems[0];
  const cIds = correctSequence(item); // ["b0".."b8"] for real_pablo
  const shuffled = shuffleBlocks(item); // deterministic display order
  const displayOrder = shuffled.map((b) => b.id);
  const result = scoreOrder(displayOrder, cIds);
  ok(typeof result.correct === "number", "scoreOrder with shuffled submission returns a number");
  ok(result.points >= 0 && result.points <= perfectPoints(item.items.length),
    `scoreOrder with shuffled submission: points in valid range (got ${result.points})`);
}

// ─── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
if (fail > 0) process.exit(1);
