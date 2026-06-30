// server/games/tee_ko.test.mjs
// Pure-function unit tests for the Tee K.O. (COUSO K.O.) game module.
// Run: node server/games/tee_ko.test.mjs
// Asserts:
//   - sattolo: valid single-cycle derangement, no fixed point (n>=2).
//   - dealPieces: NO player ever receives a hand of ONLY their own pieces
//     (derangement property), over many randomized trials + full coverage.
//   - gauntletPairing: even → perfect pairs no bye; odd → exactly one bye; the
//     count of advancing shirts halves (rounded up) each round → exactly 1 champion.
//   - tallyVotes: majority; ties resolve to A.
//   - bank sanity: draw_idea + slogan_idea present; config keys present.
//   - module: id + minPlayers.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  sattolo,
  dealPieces,
  gauntletPairing,
  tallyVotes,
} from "./tee_ko.js";
import teeKoModule from "./tee_ko.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BANK = JSON.parse(
  readFileSync(join(__dirname, "../../content/banks/tee_ko.json"), "utf8")
);

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else      { fail++; console.error("  FAIL:", label); }
}

console.log("\n=== Tee K.O. pure-function tests ===\n");

// ─── Bank sanity ─────────────────────────────────────────────────────────────
console.log("-- Bank structure --");

ok(BANK.game === "tee_ko", "bank.game === 'tee_ko'");

const drawIdeas = (BANK.items || []).filter((it) => it.kind === "draw_idea");
const sloganIdeas = (BANK.items || []).filter((it) => it.kind === "slogan_idea");
const houseShirts = (BANK.items || []).filter((it) => it.kind === "house_shirt");

ok(drawIdeas.length > 0, `bank has draw_idea items (${drawIdeas.length})`);
ok(sloganIdeas.length > 0, `bank has slogan_idea items (${sloganIdeas.length})`);
ok(houseShirts.length > 0, `bank has house_shirt top-up items (${houseShirts.length})`);
ok(drawIdeas.every((it) => typeof it.text === "string" && it.text.length > 0),
  "every draw_idea has non-empty text");
ok(sloganIdeas.every((it) => typeof it.text === "string" && it.text.length > 0),
  "every slogan_idea has non-empty text");

const CFG = BANK.config || {};
ok(CFG.draw_seconds === 150, `config.draw_seconds === 150 (got ${CFG.draw_seconds})`);
ok(CFG.slogan_seconds === 60, `config.slogan_seconds === 60 (got ${CFG.slogan_seconds})`);
ok(CFG.build_seconds === 90, `config.build_seconds === 90 (got ${CFG.build_seconds})`);
ok(CFG.vote_style === "gauntlet", `config.vote_style === 'gauntlet' (got ${CFG.vote_style})`);
ok(CFG.is_finale_game === true, `config.is_finale_game === true (got ${CFG.is_finale_game})`);

ok(teeKoModule.id === "tee_ko", "module.id === 'tee_ko'");
ok(teeKoModule.minPlayers === 2, `module.minPlayers === 2 (got ${teeKoModule.minPlayers})`);

// ─── sattolo: single-cycle derangement ───────────────────────────────────────
console.log("\n-- sattolo (single-cycle derangement) --");

function isSingleCycleNoFixedPoint(perm) {
  const n = perm.length;
  for (let i = 0; i < n; i++) {
    if (perm[i] === i) return { okFixed: false, okCycle: false };
  }
  const seen = new Set();
  let cur = 0, steps = 0;
  while (!seen.has(cur)) {
    seen.add(cur);
    cur = perm[cur];
    steps++;
    if (steps > n) break;
  }
  return { okFixed: true, okCycle: seen.size === n && cur === 0 };
}

for (let n = 2; n <= 8; n++) {
  let validPerm = true, allGood = true;
  for (let trial = 0; trial < 50; trial++) {
    const perm = sattolo(n);
    const sorted = [...perm].sort((a, b) => a - b);
    if (JSON.stringify(sorted) !== JSON.stringify(Array.from({ length: n }, (_, i) => i))) validPerm = false;
    const { okFixed, okCycle } = isSingleCycleNoFixedPoint(perm);
    if (!okFixed || !okCycle) allGood = false;
  }
  ok(validPerm, `sattolo(${n}) is a valid permutation of [0..${n - 1}] (50 trials)`);
  ok(allGood, `sattolo(${n}) has no fixed point + is a single ${n}-cycle (50 trials)`);
}
{
  let threw = false;
  try { sattolo(1); } catch { threw = true; }
  ok(threw, "sattolo(1) throws (n must be >= 2)");
}

// ─── dealPieces: derangement property + coverage ─────────────────────────────
console.log("\n-- dealPieces (no player gets ONLY their own pieces) --");

// Build per-player art/slogan pools where each player has 2 of each.
function makePools(ids, artsEach = 2, slogansEach = 2) {
  const arts = new Map();
  const slogans = new Map();
  for (const id of ids) {
    arts.set(id, Array.from({ length: artsEach }, (_, k) => ({ id: `${id}_art${k}`, png: `data:image/png;base64,AAAA${id}${k}` })));
    slogans.set(id, Array.from({ length: slogansEach }, (_, k) => ({ id: `${id}_slog${k}`, text: `frase ${id} ${k}` })));
  }
  return { arts, slogans };
}

// Property: for every builder, the union of owners across dealt arts+slogans must
// include at least one owner that is NOT the builder. (Nobody builds with ONLY
// their own pieces.)
function handIsNotOnlyOwn(builder, hand) {
  const owners = new Set();
  for (const a of hand.arts) owners.add(a.owner);
  for (const s of hand.slogans) owners.add(s.owner);
  if (owners.size === 0) return false;          // empty hand can't build → fail
  // not-only-own = there exists at least one owner !== builder
  for (const o of owners) if (o !== builder) return true;
  return false;
}

const HOUSE = BANK.items.filter((it) => it.kind === "house_shirt");

for (let n = 3; n <= 8; n++) {
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const { arts, slogans } = makePools(ids);
  let allNotOnlyOwn = true, fullCoverage = true, everyHandHasBoth = true;
  const TRIALS = 200;
  for (let t = 0; t < TRIALS; t++) {
    const hands = dealPieces(ids, arts, slogans, HOUSE);
    if (hands.size !== n) fullCoverage = false;
    for (const id of ids) {
      const hand = hands.get(id);
      if (!hand) { fullCoverage = false; continue; }
      if (hand.arts.length === 0 || hand.slogans.length === 0) everyHandHasBoth = false;
      if (!handIsNotOnlyOwn(id, hand)) allNotOnlyOwn = false;
    }
  }
  ok(fullCoverage, `dealPieces(${n}): every player gets a hand (${TRIALS} trials)`);
  ok(everyHandHasBoth, `dealPieces(${n}): every hand has >=1 art AND >=1 slogan (${TRIALS} trials)`);
  ok(allNotOnlyOwn, `dealPieces(${n}): NO player ever gets a hand of ONLY their own pieces (${TRIALS} trials)`);
}

// 3-player game with TOO FEW pieces (each player drew/wrote nothing for some) →
// house top-up must still produce buildable, not-only-own hands.
{
  const ids = ["p0", "p1", "p2"];
  // Only p0 produced pieces; p1, p2 produced nothing.
  const arts = new Map([["p0", [{ id: "p0_art0", png: "data:image/png;base64,Z" }]]]);
  const slogans = new Map([["p0", [{ id: "p0_slog0", text: "solo p0" }]]]);
  let allBuildable = true, allNotOnlyOwn = true;
  for (let t = 0; t < 200; t++) {
    const hands = dealPieces(ids, arts, slogans, HOUSE);
    for (const id of ids) {
      const hand = hands.get(id);
      if (!hand || hand.arts.length === 0 || hand.slogans.length === 0) allBuildable = false;
      if (hand && !handIsNotOnlyOwn(id, hand)) allNotOnlyOwn = false;
    }
  }
  ok(allBuildable, "dealPieces: 3-player sparse game tops up from house_shirt → every hand buildable");
  ok(allNotOnlyOwn, "dealPieces: 3-player sparse game → still no hand is ONLY-own (house owner != builder)");
}

// Owner tagging: pieces a builder receives must come from a DIFFERENT owner (or HOUSE).
{
  const ids = ["a", "b", "c", "d"];
  const { arts, slogans } = makePools(ids);
  let noOwnArt = true, noOwnSlogan = true;
  for (let t = 0; t < 200; t++) {
    const hands = dealPieces(ids, arts, slogans, HOUSE);
    for (const id of ids) {
      const hand = hands.get(id);
      // Because two independent Sattolo derangements drive art-owner and slogan-owner,
      // and both are fixed-point-free, the builder is never the owner of any dealt piece.
      for (const a of hand.arts) if (a.owner === id) noOwnArt = false;
      for (const s of hand.slogans) if (s.owner === id) noOwnSlogan = false;
    }
  }
  ok(noOwnArt, "dealPieces: a builder never receives their OWN art (Sattolo no-fixed-point)");
  ok(noOwnSlogan, "dealPieces: a builder never receives their OWN slogan (Sattolo no-fixed-point)");
}

// ─── gauntletPairing: even/odd (bye) + halving to a single champion ──────────
console.log("\n-- gauntletPairing (single-elim, bye, halving) --");

{
  // Even: 4 shirts → 2 pairs, no bye.
  const { pairs, bye } = gauntletPairing(["s0", "s1", "s2", "s3"]);
  ok(pairs.length === 2 && bye === null, "4 shirts → 2 pairs, no bye");
  ok(pairs.flat().sort().join(",") === "s0,s1,s2,s3", "4 shirts → all paired, no shirt dropped");
}
{
  // Odd: 5 shirts → 2 pairs + 1 bye.
  const { pairs, bye } = gauntletPairing(["s0", "s1", "s2", "s3", "s4"]);
  ok(pairs.length === 2 && bye === "s4", "5 shirts → 2 pairs + exactly one bye (s4)");
  const covered = [...pairs.flat(), bye].sort().join(",");
  ok(covered === "s0,s1,s2,s3,s4", "5 shirts → every shirt accounted for (paired or bye)");
}
{
  // Odd: 3 shirts → 1 pair + 1 bye.
  const { pairs, bye } = gauntletPairing(["s0", "s1", "s2"]);
  ok(pairs.length === 1 && bye === "s2", "3 shirts → 1 pair + 1 bye");
}
{
  // 1 shirt → no pairs, it IS the bye (champion).
  const { pairs, bye } = gauntletPairing(["solo"]);
  ok(pairs.length === 0 && bye === "solo", "1 shirt → no pairs, lone shirt is the bye");
}

// Full single-elim simulation: each round, winner of each pair (pick A) + bye
// advance. The bracket must reduce to exactly ONE champion, and round count is
// ceil(log2(N)).
function simulateGauntlet(n) {
  let alive = Array.from({ length: n }, (_, i) => `s${i}`);
  let rounds = 0;
  const sizes = [alive.length];
  while (alive.length > 1) {
    const { pairs, bye } = gauntletPairing(alive);
    const winners = pairs.map(([a]) => a); // A always wins (deterministic)
    if (bye) winners.push(bye);
    // each round must shrink the field
    if (winners.length >= alive.length) return { ok: false };
    alive = winners;
    sizes.push(alive.length);
    rounds++;
    if (rounds > n + 2) return { ok: false }; // runaway guard
  }
  return { ok: true, rounds, champion: alive[0], sizes };
}

for (let n = 2; n <= 8; n++) {
  const r = simulateGauntlet(n);
  const expectedRounds = Math.ceil(Math.log2(n));
  ok(r.ok && r.champion != null, `gauntlet(${n}): reduces to exactly one champion`);
  ok(r.ok && r.rounds === expectedRounds,
    `gauntlet(${n}): ${r.rounds} rounds === ceil(log2(${n}))=${expectedRounds}`);
}

// Halving property: each round roughly halves (ceil) the field.
{
  const r = simulateGauntlet(7);
  // 7 → 4 → 2 → 1
  ok(JSON.stringify(r.sizes) === JSON.stringify([7, 4, 2, 1]),
    `gauntlet(7) field sizes 7→4→2→1 (got ${JSON.stringify(r.sizes)})`);
}
{
  const r = simulateGauntlet(8);
  ok(JSON.stringify(r.sizes) === JSON.stringify([8, 4, 2, 1]),
    `gauntlet(8) field sizes 8→4→2→1 (got ${JSON.stringify(r.sizes)})`);
}

// ─── tallyVotes: majority + tie-break ────────────────────────────────────────
console.log("\n-- tallyVotes (majority, tie → A) --");

const vm = (pairs) => new Map(pairs);

{
  const r = tallyVotes(vm([["x", "A"], ["y", "A"], ["z", "B"]]));
  ok(r.winner === "A" && r.votesA === 2 && r.votesB === 1, "A wins 2-1");
}
{
  const r = tallyVotes(vm([["x", "B"], ["y", "B"], ["z", "A"]]));
  ok(r.winner === "B" && r.votesA === 1 && r.votesB === 2, "B wins 2-1");
}
{
  const r = tallyVotes(vm([["x", "A"], ["y", "B"]]));
  ok(r.winner === "A" && r.votesA === 1 && r.votesB === 1, "tie 1-1 → A (deterministic tie-break)");
}
{
  const r = tallyVotes(vm([]));
  ok(r.winner === "A" && r.votesA === 0 && r.votesB === 0, "no votes → A wins by default (0-0)");
}
{
  // Garbage votes are ignored.
  const r = tallyVotes(vm([["x", "A"], ["y", "C"], ["z", "B"], ["w", "B"]]));
  ok(r.winner === "B" && r.votesA === 1 && r.votesB === 2, "invalid 'C' vote ignored → B wins 2-1");
}

// ─── Integration: deal → build shirts → gauntlet → one champion ──────────────
console.log("\n-- Integration: deal → gauntlet → champion --");

{
  const ids = ["A", "B", "C", "D", "E"]; // 5 players (odd) → tests bye too
  const { arts, slogans } = makePools(ids);
  const hands = dealPieces(ids, arts, slogans, HOUSE);
  // Each player builds one shirt from their hand (pick first art + first slogan).
  const shirtIds = ids.map((id) => `shirt_${id}`);
  ok(shirtIds.length === 5, "5 players → 5 shirts to enter the gauntlet");
  const r = simulateGauntlet(shirtIds.length);
  ok(r.ok && r.champion != null, "5-shirt gauntlet crowns exactly one champion");
  // every hand is buildable + not-only-own (re-assert at integration scale)
  let good = true;
  for (const id of ids) {
    const h = hands.get(id);
    if (!h || h.arts.length === 0 || h.slogans.length === 0 || !handIsNotOnlyOwn(id, h)) good = false;
  }
  ok(good, "integration: all 5 hands buildable + none is only-own");
}

// ─── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
if (fail > 0) process.exit(1);
