// server/awards.test.mjs — self-running tests for the night-end awards computation.
// Run: node server/awards.test.mjs  → "RESULTS: N PASS, 0 FAIL"
import { computeAwards, AWARD_CATALOG } from "./awards.js";

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; } else { fail++; console.log("  FAIL:", msg); } };
const find = (awards, key) => awards.find((a) => a.key === key);

// ── fixtures ──────────────────────────────────────────────────────────────────
const players = [
  { id: "p1", name: "Sari", joinIndex: 0 },
  { id: "p2", name: "Andre", joinIndex: 1 },
  { id: "p3", name: "Lu", joinIndex: 2 },
  { id: "p4", name: "Bra", joinIndex: 3 },
];
// 4 games, placements per player (1 = won that game)
const games = [
  { game: "fibbage", placements: { p1: 1, p2: 2, p3: 3, p4: 4 } },
  { game: "split_the_room", placements: { p1: 2, p2: 1, p3: 4, p4: 3 } },
  { game: "survive_the_internet", placements: { p1: 1, p2: 3, p3: 2, p4: 4 } },
  { game: "tee_ko", placements: { p1: 2, p2: 1, p3: 3, p4: 4 } },
];
const stats = {
  p1: { lieFools: 8, twistVotes: 6, shirtVotes: 10 },
  p2: { lieFools: 3, splitDistance: 4, trampas: 2 },
  p3: { orderError: 2, gotBuried: 3 },
  p4: { lieFools: 1, zeroVoteShirts: 2, firstRoundOuts: 2 },
};
const standings = [
  { id: "p1", name: "Sari", score: 4200 },
  { id: "p2", name: "Andre", score: 3800 },
  { id: "p3", name: "Lu", score: 2100 },
  { id: "p4", name: "Bra", score: 900 },
];
const nightStats = { players, games, stats };

const awards = computeAwards(nightStats, standings, "p1");

// ── crown awards ────────────────────────────────────────────────────────────
ok(find(awards, "champion")?.winnerId === "p1", "Campeón = the crowned winner p1");
ok(find(awards, "champion")?.kind === "crown", "Campeón kind=crown");
// p4 has the worst placements (4,3,4,4 = 15) → Farolillo
ok(find(awards, "farolillo")?.winnerId === "p4", "Farolillo Rojo = worst total placements (p4)");
ok(find(awards, "runnerup")?.winnerId === "p2", "Subcampeón = 2nd in standings (p2)");

// ── per-game good awards ──────────────────────────────────────────────────────
// best_liar: p1 has the most lieFools (8). p1 already holds champion, but no OTHER
// player should outrank her true win → the no-drop fallback keeps it with p1.
ok(find(awards, "best_liar")?.winnerId === "p1", "Best Liar = max lieFools (p1, 8) — fallback past dedupe");
ok(/8/.test(find(awards, "best_liar")?.value || ""), "Best Liar value shows the count (8)");
ok(find(awards, "troll")?.winnerId === "p1", "Troll = max twistVotes (p1)");
ok(find(awards, "bigbrain")?.winnerId === "p3", "La Mente = min orderError (p3)");

// ── funny-bad awards with thresholds ──────────────────────────────────────────
ok(find(awards, "cheater")?.winnerId === "p2", "El Tramposo = max trampas≥1 (p2, 2)");
ok(find(awards, "buried")?.winnerId === "p3", "El Enterrado = max gotBuried≥1 (p3)");
ok(find(awards, "worstshirt")?.winnerId === "p4", "Worst Shirt = max zeroVoteShirts≥1 (p4)");

// ── DROP awards nobody qualifies for ──────────────────────────────────────────
// nobody has roundsAdvanced / betWinnings / landslidePct≥80 / perfectOrders etc.
ok(!find(awards, "opinador"), "Rey de las Opiniones dropped (no roundsAdvanced)");
ok(!find(awards, "highroller"), "El Apostador dropped (no betWinnings)");
ok(!find(awards, "capitanobvio"), "Capitán Obvio dropped (no landslide ≥80)");

// ── DEDUPE spreads the spotlight (soft, never drops an award) ─────────────────
// Every player gets ≥1 mention (the expert's key goal). All 4 ids appear.
const allWinners = new Set(awards.map((a) => a.winnerId));
ok(allWinners.size === players.length, "DEDUPE: every player is mentioned at least once");
// Minor awards spread: not ALL of them land on the same person.
const minorWinners = awards.filter((a) => !["champion", "farolillo", "runnerup"].includes(a.key)).map((a) => a.winnerId);
ok(new Set(minorWinners).size >= 3, "DEDUPE: minor awards spread across ≥3 players");
// 16-award catalog all fire with this rich fixture
ok(awards.length >= 14, `most awards generated with a rich fixture (got ${awards.length})`);

// ── threshold guard: empty/degenerate inputs ──────────────────────────────────
ok(Array.isArray(computeAwards(null, [], null)) && computeAwards(null, [], null).length === 0, "null nightStats → []");
ok(computeAwards({ players: [], games: [], stats: {} }, [], null).length === 0, "0 players → []");

// ── determinism: same input → same output ─────────────────────────────────────
const a2 = computeAwards(nightStats, standings, "p1");
ok(JSON.stringify(awards) === JSON.stringify(a2), "deterministic: identical re-run");

// ── tie → earliest joinIndex wins ─────────────────────────────────────────────
// Isolate the tiebreak: 2 players tie on lieFools, and NEITHER is consumed by a crown
// award (champion=pT1 via winnerId, but we tie pT2 & pT3 who are mid-pack). Use a fixture
// where the tied pair are both un-awarded when best_liar is picked.
const tiePlayers = [
  { id: "pA", name: "A", joinIndex: 0 },
  { id: "pB", name: "B", joinIndex: 1 },
  { id: "pC", name: "C", joinIndex: 2 },
];
const tieGames = [{ game: "fibbage", placements: { pA: 1, pB: 2, pC: 3 } }];
// pB and pC tie on lieFools=5; pA is champion (winnerId) + best by placement.
const tieStats = { players: tiePlayers, games: tieGames, stats: { pB: { lieFools: 5 }, pC: { lieFools: 5 } } };
const tieStandings = [{ id: "pA", score: 100 }, { id: "pB", score: 50 }, { id: "pC", score: 40 }];
const tieAwards = computeAwards(tieStats, tieStandings, "pA");
// In this 3-player/1-game fixture champion=pA, farolillo=pC, runner-up=pB → ALL three are
// crowned, so best_liar (pB & pC tied) uses the no-drop fallback → earliest joinIndex = pB.
ok(find(tieAwards, "best_liar")?.winnerId === "pB", "tie + all-crowned → fallback to earliest joinIndex (pB)");
// And the pure tiebreak (no crowns interfering): give the tied pair the TOP placements
// so neither is runner-up/farolillo, and a separate champion.
const tie2Stats = { players: tiePlayers, games: [{ game: "fibbage", placements: { pA: 3, pB: 1, pC: 2 } }],
  stats: { pB: { lieFools: 5 }, pC: { lieFools: 5 } } };
const tie2Standings = [{ id: "pB", score: 100 }, { id: "pC", score: 90 }, { id: "pA", score: 10 }];
// champion=pB, runner-up=pC → both tied players consumed by crowns → best_liar falls back
// (no-drop) to the true max; tie → earliest joinIndex = pB.
const tie2 = computeAwards(tie2Stats, tie2Standings, "pB");
ok(find(tie2, "best_liar")?.winnerId === "pB", "tie fallback → earliest joinIndex wins (pB < pC)");

// ── catalog sanity ────────────────────────────────────────────────────────────
ok(AWARD_CATALOG.length >= 16, `catalog has ≥16 awards (got ${AWARD_CATALOG.length})`);
ok(AWARD_CATALOG.every((a) => a.key && a.title && a.stat && a.dir), "every catalog entry well-formed");

console.log(`RESULTS: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
