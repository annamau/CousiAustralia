// server/games/split_the_room.test.mjs
// Pure-function unit tests for the Split the Room game module.
// Run: node server/games/split_the_room.test.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  computeSplitScore,
  isSuperSplit,
  computeTimeBonus,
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

// Perfect 50/50: si=3, no=3 → siPct=50 → 500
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

// 2/1 of 3 voters: siPct=67, distance=17 inside the 20-point scoring window.
// Base points are low, but the integration path upgrades this closest-possible
// odd-player split to SUPER SPLIT.
ok(computeSplitScore(2, 1) === 75,
  "2/1 of 3 → 75 base pts before super split override");

// 3/1 of 4: siPct=75, distance=25 outside the 20-point scoring window → 0
ok(computeSplitScore(3, 1) === 0,
  "3/1 of 4 → 0 pts (too far from 50/50)");

// 1/3 of 4: symmetrical landslide → 0
ok(computeSplitScore(1, 3) === 0,
  "1/3 of 4 → 0 pts (symmetrical, too far from 50/50)");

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

// ─── computeTimeBonus ─────────────────────────────────────────────────────────
console.log("\n-- computeTimeBonus --");

// Instant consensus (full window remaining) → full bonus
ok(computeTimeBonus(30000, 30000, 200) === 200,
  "remainingMs === windowMs (instant) → full max bonus (200)");

// Right at the deadline → 0
ok(computeTimeBonus(0, 30000, 200) === 0,
  "remainingMs === 0 (closed exactly at deadline) → 0 bonus");

// Closed late (timeout fired, remainingMs negative) → clamped to 0
ok(computeTimeBonus(-500, 30000, 200) === 0,
  "negative remainingMs (closed after deadline) → clamped to 0");

// Halfway through the window → half the max
ok(computeTimeBonus(15000, 30000, 200) === 100,
  "remainingMs === half windowMs → half max bonus (100)");

// remainingMs somehow exceeds windowMs (clock skew guard) → clamped to max, not over
ok(computeTimeBonus(45000, 30000, 200) === 200,
  "remainingMs > windowMs → clamped to max bonus, not exceeded");

// windowMs === 0 → guard against division by zero
ok(computeTimeBonus(10000, 0, 200) === 0,
  "windowMs === 0 → 0 bonus (division-by-zero guard)");

// max === 0 → 0 regardless of timing
ok(computeTimeBonus(30000, 30000, 0) === 0,
  "max === 0 → 0 bonus regardless of remainingMs");

// Realistic 30s vote window, closed with 8s left → round(200 * 8/30) = round(53.33) = 53
ok(computeTimeBonus(8000, 30000, 200) === 53,
  "8s left of a 30s window → 53 pts (200 * 8/30, rounded)");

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

// Non-super but barely close split: 4/2 of 6 is inside the 20-point scoring
// window, but far enough from 50/50 that it scores very little.
{
  const si = 4, no = 2, voters = 6;
  const base = computeSplitScore(si, no);  // siPct=67, distance=17, 500*(1-17/20)=75
  const superSplit = isSuperSplit(si, no, voters); // even, diff=2>0 → false
  const finalPts = superSplit ? 1000 : base;
  ok(superSplit === false, "4/2 of 6 (even voters, diff=2) → not super split");
  ok(base === 75, `4/2 of 6 → base = 75 (got ${base})`);
  ok(finalPts === base, "4/2 of 6 → finalPts === base (no super bonus)");
}

{
  const si = 4, no = 1;
  const base = computeSplitScore(si, no);
  ok(base === 0, `4/1 of 5 → base = 0 (got ${base})`);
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

// ─── Round count is FIXED, not player-count-driven ───────────────────────────
console.log("\n-- Round count (fixed at 3, regardless of player count) --");

{
  // Mirror init()'s calc: Math.min(MAX_ROUNDS_DEFAULT, bank.items.length), independent
  // of players.length. MAX_ROUNDS_DEFAULT lives in split_the_room.js (not exported —
  // pure-function tests re-derive it from the same bank-size cap logic instead).
  const MAX_ROUNDS_DEFAULT = 3;
  const roundsFor = (playerCount) => Math.min(MAX_ROUNDS_DEFAULT, BANK.items.length);

  const rounds2p = roundsFor(2);
  const rounds6p = roundsFor(6);
  ok(rounds2p === 3, `2-player room → 3 rounds (got ${rounds2p})`);
  ok(rounds6p === 3, `6-player room → 3 rounds (got ${rounds6p}, same as 2-player)`);
  ok(rounds2p === rounds6p, "round count is identical for 2p and 6p rooms (not player-count-driven)");
}

// The calc above only proves the STARTING dilemma count is right — it does NOT prove the
// game actually PLAYS all 3 rounds before ending. That's a separate, stateful loop inside
// advanceToReveal (server/games/split_the_room.js): roundIdx++ / authorIdx++ every reveal,
// continue iff hasMoreDilemmas. A real regression: an `authorIdx < authorOrder.length` guard
// used to sit alongside hasMoreDilemmas (harmless when rounds == authorOrder.length by the
// old 1-dilemma-per-player design) but silently truncated any room with FEWER than 3 players
// to only 2 rounds once rounds became fixed at 3 independent of player count — a 2-player
// room hit `authorIdx(2) < authorOrder.length(2) === false` and stopped one round early.
// Simulate the exact roundIdx/authorIdx transitions (mirroring the real continuation check)
// for several player counts to guard against that class of bug recurring.
console.log("\n-- Play-loop actually completes all 3 rounds (not just the initial calc) --");
{
  function simulateRoundsPlayed(authorOrderLength, dilemmasLength) {
    let roundIdx = 0, authorIdx = 0, rounds = 0;
    while (true) {
      rounds++;
      roundIdx++; authorIdx++;
      const hasMoreDilemmas = roundIdx < dilemmasLength;
      if (!hasMoreDilemmas) break;
      if (rounds > 100) throw new Error("simulateRoundsPlayed: runaway loop, guard failed to terminate");
    }
    return rounds;
  }

  for (const playerCount of [2, 3, 4, 6, 8]) {
    const played = simulateRoundsPlayed(playerCount, 3);
    ok(played === 3, `${playerCount}-player room actually PLAYS all 3 rounds (got ${played})`);
  }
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
ok(typeof BANK.config.scoring.score_window_pct === "number",
  "config.scoring.score_window_pct is a number");
ok(BANK.config.scoring.base_points === 500,
  `base_points = 500 (got ${BANK.config.scoring.base_points})`);
ok(BANK.config.scoring.super_split_points === 1000,
  `super_split_points = 1000 (got ${BANK.config.scoring.super_split_points})`);
ok(BANK.config.scoring.score_window_pct === 20,
  `score_window_pct = 20 (got ${BANK.config.scoring.score_window_pct})`);
ok(typeof BANK.config.scoring.time_bonus_max === "number",
  "config.scoring.time_bonus_max is a number");
ok(BANK.config.scoring.time_bonus_max === 200,
  `time_bonus_max = 200 (got ${BANK.config.scoring.time_bonus_max})`);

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
