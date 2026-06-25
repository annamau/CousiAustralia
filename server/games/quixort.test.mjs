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

// Perfect match on a 9-block list: 9*100 + 250 = 1150
const perfect9 = ["b0","b1","b2","b3","b4","b5","b6","b7","b8"];
const s9 = scoreOrder(perfect9, perfect9);
ok(s9.correct === 9, `perfect 9-list: correct=9 (got ${s9.correct})`);
ok(s9.points === 1150, `perfect 9-list: points=1150 (got ${s9.points})`);
ok(s9.perfect === true, "perfect 9-list: perfect=true");

// 3 blocks in correct position out of 4 (no perfect bonus)
{
  const correct = ["b0","b1","b2","b3"];
  const submitted = ["b0","b1","b2","b9"]; // 3 match, 1 wrong
  const s = scoreOrder(submitted, correct);
  ok(s.correct === 3, `3/4 correct: correct=3 (got ${s.correct})`);
  ok(s.points === 300, `3/4 correct: points=300 (no perfect bonus) (got ${s.points})`);
  ok(s.perfect === false, "3/4: perfect=false");
}

// Perfect 4-block list: 4*100 + 250 = 650
{
  const correct = ["b2","b0","b3","b1"];
  const s = scoreOrder(correct, correct);
  ok(s.correct === 4, `perfect 4-list: correct=4 (got ${s.correct})`);
  ok(s.points === 650, `perfect 4-list: points=650 (got ${s.points})`);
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
    ok(result.points === item.items.length * 100 + 250,
      `qx_04: perfect score = ${item.items.length * 100 + 250} (got ${result.points})`);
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
  ok(result.points >= 0 && result.points <= item.items.length * 100 + 250,
    `scoreOrder with shuffled submission: points in valid range (got ${result.points})`);
}

// ─── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
if (fail > 0) process.exit(1);
