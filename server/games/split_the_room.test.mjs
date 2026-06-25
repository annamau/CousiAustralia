// server/games/split_the_room.test.mjs
// Pure-function unit tests for the Split the Room game module.
// Run: node server/games/split_the_room.test.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  computeSplitScore,
  isSuperSplit,
  spliceFill,
} from "./split_the_room.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BANK = JSON.parse(
  readFileSync(join(__dirname, "../../content/banks/split_the_room.json"), "utf8")
);

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else       { fail++; console.error("  FAIL:", label); }
}

console.log("\n=== Split the Room pure-function tests ===\n");

// ─── computeSplitScore ────────────────────────────────────────────────────────
console.log("-- computeSplitScore --");

// Perfect 50/50: si=3, no=3 → siPct=50 → 500*(1-0/50)=500
ok(computeSplitScore(3, 3) === 500,
  "3/3 perfect split → 500 pts");

// Lopsided 0/1 → 0 pts (siPct=0, |50-0|/50 = 1 → 500*(1-1)=0)
ok(computeSplitScore(0, 1) === 0,
  "0 SÍ, 1 NO → 0 pts (100% NO)");

// Lopsided 4/0 → siPct=100 → |50-100|/50=1 → 0 pts
ok(computeSplitScore(4, 0) === 0,
  "4 SÍ, 0 NO → 0 pts (100% SÍ)");

// All SÍ with multiple voters
ok(computeSplitScore(6, 0) === 0,
  "6/0 → 0 pts");

// No voters → 0 pts (guard against division by zero)
ok(computeSplitScore(0, 0) === 0,
  "0 voters → 0 pts");

// 1/1 → siPct=50 → 500
ok(computeSplitScore(1, 1) === 500,
  "1/1 → 500 pts");

// 2/1 of 3 voters: siPct=round(100*2/3)=67, |50-67|/50=17/50=0.34, 500*(1-0.34)=330
ok(computeSplitScore(2, 1) === 330,
  "2/1 of 3 → 330 pts (si=67%)");

// 3/1 of 4: siPct=75, |50-75|/50=0.5, 500*0.5=250
ok(computeSplitScore(3, 1) === 250,
  "3/1 of 4 → 250 pts");

// 1/3 of 4: siPct=25, |50-25|/50=0.5, 500*0.5=250
ok(computeSplitScore(1, 3) === 250,
  "1/3 of 4 → 250 pts (symmetrical)");

// 2/2 → 500
ok(computeSplitScore(2, 2) === 500,
  "2/2 → 500 pts");

// 5/5 → 500
ok(computeSplitScore(5, 5) === 500,
  "5/5 → 500 pts");

// ─── isSuperSplit ─────────────────────────────────────────────────────────────
console.log("\n-- isSuperSplit --");

// Even voters — exact tie required
ok(isSuperSplit(3, 3, 6) === true,
  "3/3 of 6 (even voters) → super split");

ok(isSuperSplit(4, 2, 6) === false,
  "4/2 of 6 (even voters, off by 2) → not super split");

ok(isSuperSplit(4, 2, 6) === false,
  "4/2 of 6 (even voters, diff=2>0) → not super split");

// Odd voters — off by 1 is the closest possible even split
ok(isSuperSplit(2, 1, 3) === true,
  "2/1 of 3 (odd voters, diff=1) → super split (closest even)");

ok(isSuperSplit(1, 1, 2) === true,
  "1/1 of 2 (even voters, exact tie) → super split");

ok(isSuperSplit(3, 2, 5) === true,
  "3/2 of 5 (odd voters, diff=1) → super split (closest even)");

ok(isSuperSplit(4, 1, 5) === false,
  "4/1 of 5 (odd voters, diff=3) → not super split");

ok(isSuperSplit(0, 0, 0) === false,
  "0 voters → not super split");

// 1 voter: odd → allowedDiff=1, diff=|1-0|=1 ≤ 1 → formula says super split.
// Degenerate case; minPlayers=3 means ≥2 voters in a real game, but the formula is consistent.
ok(isSuperSplit(1, 0, 1) === true,
  "1/0 of 1 voter (odd, allowedDiff=1, diff=1) → formula says super (degenerate edge)");

// Confirm 4/4 = super (even, exact tie)
ok(isSuperSplit(4, 4, 8) === true,
  "4/4 of 8 → super split");

// 5/3 of 8 (even, diff=2) → not super
ok(isSuperSplit(5, 3, 8) === false,
  "5/3 of 8 (even, diff=2) → not super split");

// ─── spliceFill ───────────────────────────────────────────────────────────────
console.log("\n-- spliceFill --");

ok(
  spliceFill("¿Invitarías a Pablo a tu boda sabiendo que va a {{BLANK}}?", "vomitar en la tarta") ===
  "¿Invitarías a Pablo a tu boda sabiendo que va a vomitar en la tarta?",
  "replaces {{BLANK}} with fill text"
);

ok(
  spliceFill("Antes o después de {{BLANK}}", "  esto  ") ===
  "Antes o después de esto",
  "trims the fill before splicing"
);

ok(
  spliceFill("Sin hueco aquí", "algo") === "Sin hueco aquí",
  "no {{BLANK}} in template → template returned unchanged"
);

ok(
  spliceFill("{{BLANK}} al principio", "Algo") === "Algo al principio",
  "{{BLANK}} at start of template"
);

ok(
  spliceFill("Con {{BLANK}} el hueco", "") === "Con ______ el hueco",
  "empty fill → replaced with '______'"
);

ok(
  spliceFill("Con {{BLANK}} el hueco", "   ") === "Con ______ el hueco",
  "whitespace-only fill → replaced with '______'"
);

ok(
  spliceFill("", "algo") === "",
  "empty template → empty string"
);

// ─── Scoring + super-split integration ───────────────────────────────────────
console.log("\n-- Scoring + super-split integration --");

// Perfect even split → 500 base, isSuperSplit → award 1000
{
  const si = 3, no = 3, voters = 6;
  const base = computeSplitScore(si, no);
  const superSplit = isSuperSplit(si, no, voters);
  const finalPts = superSplit ? 1000 : base;
  ok(base === 500, `3/3 base = 500 (got ${base})`);
  ok(superSplit === true, "3/3 isSuperSplit = true");
  ok(finalPts === 1000, "3/3 → final pts = 1000 (super split bonus)");
}

// 100% one side → 0 pts, not a super split
{
  const si = 5, no = 0, voters = 5;
  const base = computeSplitScore(si, no);
  const superSplit = isSuperSplit(si, no, voters);
  ok(base === 0, `5/0 base = 0 (got ${base})`);
  ok(superSplit === false, "5/0 not super split");
}

// Odd voters (3): 2/1 → super-split, awards 1000
{
  const si = 2, no = 1, voters = 3;
  const base = computeSplitScore(si, no);
  const superSplit = isSuperSplit(si, no, voters);
  const finalPts = superSplit ? 1000 : base;
  ok(superSplit === true, "2/1 of 3 → super split (closest even for odd voters)");
  ok(finalPts === 1000, "2/1 of 3 → final pts = 1000 (super split)");
}

// Non-super but decent split: 3/2 → NOT a super split (voters=5, odd, diff=1 → actually IS)
// Wait: 3/2 of 5 voters (odd) → diff=1, allowedDiff=1 → super split
// Let's use 4/2 of 6 instead:
{
  const si = 4, no = 2, voters = 6;
  const base = computeSplitScore(si, no);  // siPct=67, |50-67|/50=0.34, 500*0.66≈330
  const superSplit = isSuperSplit(si, no, voters); // even, diff=2>0 → false
  const finalPts = superSplit ? 1000 : base;
  ok(superSplit === false, "4/2 of 6 (even voters, diff=2) → not super split");
  ok(base === 330, `4/2 of 6 → base = 330 (got ${base})`);
  ok(finalPts === base, "4/2 of 6 → finalPts === base (no super bonus)");
}

// ─── siPct math ───────────────────────────────────────────────────────────────
console.log("\n-- siPct math --");

{
  // siPct = round(100 * si / voters)
  const si = 2, voters = 3;
  const siPct = Math.round((100 * si) / voters); // round(66.67) = 67
  ok(siPct === 67, `2/3 → siPct = 67 (got ${siPct})`);
}
{
  const si = 1, voters = 3;
  const siPct = Math.round((100 * si) / voters); // round(33.33) = 33
  ok(siPct === 33, `1/3 → siPct = 33 (got ${siPct})`);
}
{
  const si = 0, voters = 4;
  const siPct = Math.round((100 * si) / voters);
  ok(siPct === 0, "0/4 → siPct = 0");
}
{
  const si = 4, voters = 4;
  const siPct = Math.round((100 * si) / voters);
  ok(siPct === 100, "4/4 (all SÍ) → siPct = 100");
}

// ─── Bank sanity ──────────────────────────────────────────────────────────────
console.log("\n-- Bank structure --");

ok(BANK.game === "split_the_room", "bank.game === 'split_the_room'");
ok(Array.isArray(BANK.items) && BANK.items.length > 0,
  `bank has ${BANK.items.length} dilemma items`);
ok(typeof BANK.config.blank_char_limit === "number",
  "config.blank_char_limit is a number");
ok(typeof BANK.config.write_seconds === "number" || typeof BANK.config.vote_seconds === "number",
  "config has timing values");
ok(typeof BANK.config.scoring.base_points === "number",
  "config.scoring.base_points is a number");
ok(typeof BANK.config.scoring.super_split_points === "number",
  "config.scoring.super_split_points is a number");
ok(BANK.config.scoring.base_points === 500,
  `base_points = 500 (got ${BANK.config.scoring.base_points})`);
ok(BANK.config.scoring.super_split_points === 1000,
  `super_split_points = 1000 (got ${BANK.config.scoring.super_split_points})`);

for (const item of BANK.items) {
  ok(typeof item.id === "string" && item.id.length > 0,
    `item ${item.id} has string id`);
  ok(typeof item.dilemma === "string" && item.dilemma.includes("{{BLANK}}"),
    `item ${item.id} dilemma has {{BLANK}}`);
  ok([1, 2, 3].includes(item.tier),
    `item ${item.id} tier is 1/2/3 (got ${item.tier})`);
}

// ─── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
if (fail > 0) process.exit(1);
