// server/games/fibbage.test.mjs
// Pure-function unit tests for the Fibbage game module.
// Run: node server/games/fibbage.test.mjs
// Asserts: dup-lie merge, truth-rejection, scoring, option assembly, own-lie exclusion.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  normalizeLie,
  levenshtein,
  normalizedLevenshtein,
  areDuplicates,
  mergeLies,
  buildOptions,
  buildLikeOptions,
  sanitizeLikes,
  computeScores,
} from "./fibbage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BANK = JSON.parse(
  readFileSync(join(__dirname, "../../content/banks/fibbage.json"), "utf8")
);

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else { fail++; console.error("  FAIL:", label); }
}

console.log("\n=== Fibbage pure-function tests ===\n");

// ── normalizeLie ─────────────────────────────────────────────────────────────
console.log("-- normalizeLie --");
ok(normalizeLie("El gran tío") === "gran tio", "strips leading 'el', lowercases, removes accent");
ok(normalizeLie("  Hola,  mundo!  ") === "hola mundo", "strips punctuation, collapses spaces");
ok(normalizeLie("La cosa más rara") === "cosa mas rara", "strips 'la', normalizes accent");
ok(normalizeLie("") === "", "empty string");
ok(normalizeLie("Un mono") === "mono", "strips 'un'");

// ── levenshtein ──────────────────────────────────────────────────────────────
console.log("\n-- levenshtein --");
ok(levenshtein("", "") === 0, "empty-empty = 0");
ok(levenshtein("abc", "abc") === 0, "identical = 0");
ok(levenshtein("abc", "ab") === 1, "deletion = 1");
ok(levenshtein("abc", "xyz") === 3, "all different = 3");
ok(levenshtein("kitten", "sitting") === 3, "kitten→sitting = 3");

// ── normalizedLevenshtein ────────────────────────────────────────────────────
console.log("\n-- normalizedLevenshtein --");
ok(normalizedLevenshtein("abc", "abc") === 0, "identical → 0");
ok(normalizedLevenshtein("abc", "") === 1, "empty second → 1");
const nld = normalizedLevenshtein("hola", "cola");
ok(nld > 0 && nld < 1, `hola/cola NLD in (0,1): ${nld.toFixed(3)}`);

// ── areDuplicates ─────────────────────────────────────────────────────────────
console.log("\n-- areDuplicates --");
ok(areDuplicates("hola", "hola"), "identical");
ok(areDuplicates("hola", "holaa"), "one extra char, short word — depends on NLD");
ok(!areDuplicates("gato", "perro"), "clearly different");
ok(areDuplicates("", ""), "both empty");
// "hola" vs "holaa": NLD = 1/5 = 0.20 → ≤ 0.20 → duplicate
ok(areDuplicates("hola", "holaa"), "NLD exactly 0.20 counts as duplicate");

// ── mergeLies ─────────────────────────────────────────────────────────────────
console.log("\n-- mergeLies --");

// 1. Dup lies → merged, both authors credited
const ml1 = mergeLies(
  [
    { playerId: "p1", text: "Porque se quedó dormido en el autobús" },
    { playerId: "p2", text: "Porque se quedo dormido en el autobus" }, // slight accent diff
    { playerId: "p3", text: "Porque era muy simpático" },
  ],
  "La verdad real totalmente diferente"
);
ok(ml1.trapas.length === 0, "no trapas when lies differ from truth");
ok(ml1.groups.length === 2, `merged to 2 groups (got ${ml1.groups.length}): dup accents merged`);
const dupGroup = ml1.groups.find((g) => g.authors.length === 2);
ok(dupGroup !== undefined, "one group has 2 authors (dup merged)");
ok(dupGroup?.authors.includes("p1") && dupGroup?.authors.includes("p2"), "both dup authors credited");

// 2. Lie matching truth → trampa
const ml2 = mergeLies(
  [
    { playerId: "p1", text: "La verdad real" },  // matches truth
    { playerId: "p2", text: "Una mentira normal" },
  ],
  "La verdad real"
);
ok(ml2.trapas.includes("p1"), "p1 is trampa (lie matched truth)");
ok(ml2.groups.length === 1, "only 1 lie group (trampa excluded)");
ok(!ml2.groups[0].authors.includes("p1"), "trampa author not in lie group");

// 3. Lie matching truth_alt → also trampa
const ml3 = mergeLies(
  [{ playerId: "p1", text: "variante oficial" }],
  "la verdad oficial",
  ["variante oficial"]
);
ok(ml3.trapas.includes("p1"), "lie matching truth_alt is trampa");

// ── buildOptions ──────────────────────────────────────────────────────────────
console.log("\n-- buildOptions --");

const testGroups = [
  { key: "mentira uno", label: "Mentira uno", authors: ["p1"] },
  { key: "mentira dos", label: "Mentira dos", authors: ["p2"] },
];
const opts = buildOptions(testGroups, "La verdad", "El señuelo de la casa", true, "seed_abc");
ok(opts.length === 4, `option count = 4 (2 lies + truth + decoy), got ${opts.length}`);
ok(opts.some((o) => o.isTruth), "truth is in options");
ok(opts.some((o) => o.isDecoy), "house decoy is in options");
ok(opts.filter((o) => !o.isTruth && !o.isDecoy).length === 2, "2 lie options");

// Without decoy
const optsNoDecoy = buildOptions(testGroups, "La verdad", "El señuelo", false, "seed_xyz");
ok(optsNoDecoy.length === 3, "no decoy → 3 options");
ok(!optsNoDecoy.some((o) => o.isDecoy), "no decoy option present");

// Deterministic shuffle: same seed → same order
const a = buildOptions(testGroups, "La verdad", "El señuelo", true, "fixed_seed");
const b = buildOptions(testGroups, "La verdad", "El señuelo", true, "fixed_seed");
ok(JSON.stringify(a.map((o) => o.isTruth)) === JSON.stringify(b.map((o) => o.isTruth)),
  "same seed → same shuffle order");

// Different seed → (almost certainly) different order
const c = buildOptions(testGroups, "La verdad", "El señuelo", true, "other_seed");
// Not guaranteed to differ, but very likely. We just check it's valid.
ok(c.length === 4, "different seed still produces valid list");

// ── own-lie exclusion in vote prompt ─────────────────────────────────────────
console.log("\n-- own-lie exclusion check --");
// We check that the option flagged "disabled" for a player is THEIR lie, not the truth
const exGroups = [
  { key: "mentira p1", label: "Mentira de p1", authors: ["p1"] },
  { key: "mentira p2", label: "Mentira de p2", authors: ["p2"] },
];
const exOpts = buildOptions(exGroups, "La verdad", "Decoy", true, "ex_seed");
const p1LieOpt = exOpts.find((o) => !o.isTruth && !o.isDecoy && o.authors.includes("p1"));
ok(p1LieOpt !== undefined, "p1's lie option is in the list");
ok(!p1LieOpt.isTruth, "p1's lie is not the truth option");
// In a real game, we'd set disabled=true for p1's own option. We test the lookup logic:
const p1DisabledOpts = exOpts.map((o) => ({
  ...o, disabled: p1LieOpt && o.id === p1LieOpt.id
}));
ok(p1DisabledOpts.filter((o) => o.disabled).length === 1, "exactly 1 option disabled for p1");
ok(p1DisabledOpts.find((o) => o.disabled)?.id === p1LieOpt.id, "disabled option is p1's own lie");
ok(!p1DisabledOpts.find((o) => o.isTruth)?.disabled, "truth is NOT disabled for p1");

// ── scoreless likes ──────────────────────────────────────────────────────────
console.log("\n-- scoreless likes --");
const likeOpts = buildLikeOptions(exOpts, "p1", "truth");
ok(!likeOpts.some((o) => o.id === "truth"), "like options exclude the option the player voted for");
ok(!likeOpts.some((o) => o.id === p1LieOpt.id), "like options exclude the player's own lie");
const p2LieOpt = exOpts.find((o) => !o.isTruth && !o.isDecoy && o.authors.includes("p2"));
ok(likeOpts.some((o) => o.id === p2LieOpt.id), "like options keep other players' lies");
const cleanLikes = sanitizeLikes(exOpts, "p1", "truth", [p1LieOpt.id, p2LieOpt.id, p2LieOpt.id, "missing"]);
ok(cleanLikes.length === 1 && cleanLikes[0] === p2LieOpt.id, "sanitizeLikes keeps only unique valid liked ids");

// ── computeScores ─────────────────────────────────────────────────────────────
console.log("\n-- computeScores --");

const scoreOpts = [
  { id: "lie_p1", isTruth: false, isDecoy: false, authors: ["p1"] },
  { id: "lie_p2", isTruth: false, isDecoy: false, authors: ["p2"] },
  { id: "truth",  isTruth: true,  isDecoy: false, authors: [] },
  { id: "decoy",  isTruth: false, isDecoy: true,  authors: [] },
];

// p3 voted lie_p1, p4 voted lie_p1, p5 voted truth, p6 voted decoy
const scoreVotes = new Map([
  ["p3", "lie_p1"],
  ["p4", "lie_p1"],
  ["p5", "truth"],
  ["p6", "decoy"],
]);

const scores = computeScores(scoreOpts, scoreVotes, 500, 1000, 500, 4);

// p1: 2 votes on their lie → 2×500 = 1000 fool
const p1Score = scores.get("p1");
ok(p1Score !== undefined, "p1 has a score entry");
ok(p1Score?.fool === 1000, `p1 fool = 1000 (got ${p1Score?.fool})`);
ok(p1Score?.truth === 0, "p1 truth = 0 (didn't pick truth)");

// p2: 0 votes on their lie → 0 fool
const p2Score = scores.get("p2");
ok((p2Score?.fool ?? 0) === 0, "p2 fool = 0 (no votes on p2's lie)");

// p5: picked truth first → 1000 + speed_bonus
// rank=0, speedMax=500, totalPlayers=4: bonus = floor(500*(1-0/4)) = 500
const p5Score = scores.get("p5");
ok(p5Score !== undefined, "p5 has a score entry");
ok(p5Score?.truth === 1000, `p5 truth = 1000 (got ${p5Score?.truth})`);
ok(p5Score?.speed === 500, `p5 speed bonus = 500 (rank 0, got ${p5Score?.speed})`);
ok(p5Score.fool + p5Score.truth + p5Score.speed === 1500, `p5 total = 1500 (got ${p5Score.fool + p5Score.truth + p5Score.speed})`);

// p6: voted decoy → no points
const p6Score = scores.get("p6");
ok(!p6Score || (p6Score.fool === 0 && p6Score.truth === 0), "p6 gets nothing (voted decoy)");

// Speed bonus decay: add a second truth voter
const scoreVotes2 = new Map([
  ["p3", "truth"],
  ["p4", "truth"],
]);
const scores2 = computeScores(scoreOpts, scoreVotes2, 500, 1000, 500, 4);
const p3s = scores2.get("p3");
const p4s = scores2.get("p4");
ok(p3s?.truth === 1000, "p3 truth = 1000");
ok(p4s?.truth === 1000, "p4 truth = 1000");
// rank 0 → bonus floor(500*(1-0/4)) = 500; rank 1 → floor(500*(1-1/4)) = 375
ok(p3s?.speed === 500, `p3 speed (first truth voter) = 500, got ${p3s?.speed}`);
ok(p4s?.speed === 375, `p4 speed (second truth voter) = 375, got ${p4s?.speed}`);

// ── round-multiplier escalation (spec §2: round 2 ×2, round 3/Final ×3) ────────
// advanceToReveal scales foolPts/truthPts by ROUND_MULT[questionIdx] BEFORE calling
// computeScores; truthSpeedMax is passed through UNSCALED (a CousiAustralia-original
// bonus, kept flat on purpose). These tests exercise computeScores with the same
// pre-multiplied inputs advanceToReveal would pass for each round index.
console.log("\n-- round-multiplier escalation --");

const ROUND_MULT = [1, 2, 3];
const BASE_FOOL = 500, BASE_TRUTH = 1000, BASE_SPEED_MAX = 500;

for (const idx of [0, 1, 2]) {
  const mult = ROUND_MULT[idx];
  const foolPts = BASE_FOOL * mult;
  const truthPts = BASE_TRUTH * mult;
  // truthSpeedMax intentionally NOT multiplied — flat across all rounds.
  const roundScores = computeScores(scoreOpts, scoreVotes, foolPts, truthPts, BASE_SPEED_MAX, 4);

  const p1r = roundScores.get("p1"); // 2 votes on their lie
  ok(p1r?.fool === 1000 * mult, `round${idx + 1} (×${mult}): p1 fool = ${1000 * mult} (got ${p1r?.fool})`);

  const p5r = roundScores.get("p5"); // picked truth, rank 0
  ok(p5r?.truth === 1000 * mult, `round${idx + 1} (×${mult}): p5 truth = ${1000 * mult} (got ${p5r?.truth})`);
  ok(p5r?.speed === 500, `round${idx + 1} (×${mult}): p5 speed bonus stays flat at 500 (got ${p5r?.speed})`);
  ok(p5r.fool + p5r.truth + p5r.speed === 1000 * mult + 500,
    `round${idx + 1} (×${mult}): p5 total = ${1000 * mult + 500} (got ${p5r.fool + p5r.truth + p5r.speed})`);
}

// Round 2 is exactly 2× round 1; round 3 is exactly 3× round 1 (truth component only —
// the flat speed bonus is excluded from this ratio check by construction).
const r1 = computeScores(scoreOpts, scoreVotes, BASE_FOOL * 1, BASE_TRUTH * 1, BASE_SPEED_MAX, 4);
const r2 = computeScores(scoreOpts, scoreVotes, BASE_FOOL * 2, BASE_TRUTH * 2, BASE_SPEED_MAX, 4);
const r3 = computeScores(scoreOpts, scoreVotes, BASE_FOOL * 3, BASE_TRUTH * 3, BASE_SPEED_MAX, 4);
ok(r2.get("p1").fool === r1.get("p1").fool * 2, "round 2 fool total is exactly 2× round 1");
ok(r3.get("p1").fool === r1.get("p1").fool * 3, "round 3 fool total is exactly 3× round 1");
ok(r2.get("p5").truth === r1.get("p5").truth * 2, "round 2 truth total is exactly 2× round 1");
ok(r3.get("p5").truth === r1.get("p5").truth * 3, "round 3 truth total is exactly 3× round 1");

// ── Bank sanity ───────────────────────────────────────────────────────────────
console.log("\n-- Bank structure --");
ok(BANK.game === "fibbage", "bank.game === 'fibbage'");
ok(Array.isArray(BANK.items) && BANK.items.length > 0, `bank has ${BANK.items.length} items`);
ok(typeof BANK.config.lie_char_limit === "number", "config.lie_char_limit is a number");
ok(typeof BANK.config.write_seconds === "number", "config.write_seconds is a number");
ok(typeof BANK.config.vote_seconds === "number", "config.vote_seconds is a number");
ok(BANK.config.house_decoy_always_on === true, "house_decoy_always_on is true");
ok(typeof BANK.config.scoring.fool_points_per_vote === "number", "fool_points_per_vote is a number");
ok(typeof BANK.config.scoring.truth_points === "number", "truth_points is a number");
ok(typeof BANK.config.scoring.truth_speed_bonus_max === "number", "truth_speed_bonus_max is a number");
for (const item of BANK.items) {
  ok(typeof item.id === "string" && item.id.length > 0, `item ${item.id} has string id`);
  ok(typeof item.prompt === "string", `item ${item.id} has prompt`);
  ok(typeof item.true_answer === "string", `item ${item.id} has true_answer`);
  ok(typeof item.house_decoy === "string", `item ${item.id} has house_decoy`);
}

// ── Summary ───────────────────────────────────────────────────────────────────
console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
if (fail > 0) process.exit(1);
