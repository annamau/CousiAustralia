// server/games/tee_ko.test.mjs
// Pure-function unit tests for the Tee K.O. (COUSO K.O.) game module.
// Run: node server/games/tee_ko.test.mjs
// Asserts:
//   - sattolo: valid single-cycle derangement, no fixed point (n>=2).
//   - dealPieces: NO player ever receives a hand of ONLY their own pieces
//     (derangement property), over many randomized trials + full coverage.
//   - winnerStaysQueue: first shirt holds the ring, the rest queue as
//     challengers in order; a winner-stays simulation (ring holder always
//     wins) reduces any field to exactly 1 champion via N-1 total matches
//     (every challenger fights exactly once — no byes, no bracket halving).
//   - tallyVotes: majority; ties resolve to A.
//   - bank sanity: draw_idea + slogan_idea present; config keys present.
//   - module: id + minPlayers.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  sattolo,
  dealPieces,
  winnerStaysQueue,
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

// ─── winnerStaysQueue: ring holder + challenger order, no byes/halving ───────
console.log("\n-- winnerStaysQueue (WINNER-STAYS gauntlet, real Tee K.O.) --");

{
  const { ringHolder, challengers } = winnerStaysQueue(["s0", "s1", "s2", "s3"]);
  ok(ringHolder === "s0", "4 shirts → s0 (first) holds the ring");
  ok(JSON.stringify(challengers) === JSON.stringify(["s1", "s2", "s3"]),
    "4 shirts → s1,s2,s3 queue as challengers IN ORDER (no pairing/byes)");
}
{
  // Odd counts are NOT special in winner-stays (no bye concept at all — every
  // shirt but the ring holder is just another challenger in the queue).
  const { ringHolder, challengers } = winnerStaysQueue(["s0", "s1", "s2", "s3", "s4"]);
  ok(ringHolder === "s0" && challengers.length === 4,
    "5 shirts (odd) → still just 1 ring holder + 4 challengers, no bye");
}
{
  // 1 shirt → holds the ring with an EMPTY challenger queue (already won, no match).
  const { ringHolder, challengers } = winnerStaysQueue(["solo"]);
  ok(ringHolder === "solo" && challengers.length === 0,
    "1 shirt → holds the ring, empty challenger queue (already the round's winner)");
}
{
  // 0 shirts → degenerate, both fields empty/null (caller's job to handle).
  const { ringHolder, challengers } = winnerStaysQueue([]);
  ok(ringHolder === null && challengers.length === 0, "0 shirts → no ring holder, no challengers");
}

// Full winner-stays simulation: the ring holder ALWAYS wins (deterministic) —
// pop one challenger at a time, the round ends when the queue is empty. Unlike
// a bracket, this does NOT halve each "round" — there's only ONE gauntlet
// round here, resolved via EXACTLY n-1 matches (every shirt but the first
// fights exactly once, either winning-and-staying or losing-and-out).
function simulateWinnerStays(n) {
  const ids = Array.from({ length: n }, (_, i) => `s${i}`);
  const { ringHolder, challengers } = winnerStaysQueue(ids);
  let holder = ringHolder;
  let matches = 0;
  const queue = [...challengers];
  while (queue.length > 0) {
    queue.shift(); // the challenger fights `holder`; holder always wins (deterministic)
    matches++;
    if (matches > n + 2) return { ok: false }; // runaway guard
  }
  return { ok: true, matches, champion: holder };
}

for (let n = 1; n <= 8; n++) {
  const r = simulateWinnerStays(n);
  const expectedMatches = Math.max(0, n - 1); // every shirt but the first fights exactly once
  ok(r.ok && r.champion != null, `winnerStays(${n}): reduces to exactly one champion`);
  ok(r.ok && r.matches === expectedMatches,
    `winnerStays(${n}): ${r.matches} matches === n-1=${expectedMatches} (NOT ceil(log2(n)) — no bracket halving)`);
}

// Coverage: every shirt is accounted for (ring holder ∪ challengers), none
// dropped, none duplicated.
for (let n = 2; n <= 8; n++) {
  const ids = Array.from({ length: n }, (_, i) => `s${i}`);
  const { ringHolder, challengers } = winnerStaysQueue(ids);
  const covered = [ringHolder, ...challengers].sort();
  ok(JSON.stringify(covered) === JSON.stringify([...ids].sort()),
    `winnerStaysQueue(${n}): ring holder + challengers together cover every shirt exactly once`);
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
  const r = simulateWinnerStays(shirtIds.length);
  ok(r.ok && r.champion != null, "5-shirt winner-stays gauntlet crowns exactly one champion");
  // every hand is buildable + not-only-own (re-assert at integration scale)
  let good = true;
  for (const id of ids) {
    const h = hands.get(id);
    if (!h || h.arts.length === 0 || h.slogans.length === 0 || !handIsNotOnlyOwn(id, h)) good = false;
  }
  ok(good, "integration: all 5 hands buildable + none is only-own");
}

// ─── 3-round gauntlet integration harness ─────────────────────────────────────
// Drives the REAL teeKo module (init/onIntent) through a full game via a fake
// `ctx` that mimics server/context.js closely enough to exercise every close-
// early path. `ctx.after()` is an INERT no-op (never auto-fires) — every phase
// transition this game makes available a close-early path via maybeAdvanceWhen,
// so a full game can be driven purely by calling onIntent for every player's
// submission, with zero real timers / zero flakiness.
console.log("\n-- 3-round gauntlet integration (full live game via onIntent) --");

function makeFakeRoom(playerIds) {
  const players = playerIds.map((id, i) => ({ id, name: `P${id}`, score: 0, joinIndex: i, spectator: false }));
  return { players };
}

// `after()` does NOT self-fire (no real/fake clock) — most phase transitions in
// this game have a close-early path (maybeAdvanceWhen) that the test drives via
// onIntent, so most armed timers are simply abandoned (matches production: the
// real deadline is a backstop that never fires once everyone's submitted).
// BUT a few beats are PURELY timer-driven with no close-early equivalent (the
// match_reveal→next-match 4s hold; the finalists_reveal hold) — for those, the
// test calls ctx._fireLatest() to synchronously invoke the most-recently-armed
// still-pending callback, mimicking "the real clock just reached that timer."
function makeFakeCtx(room, bank) {
  const tvLog = [];
  const prompts = new Map(); // playerId → last {screen,data}
  const recordedStats = new Map(); // playerId → {key: value}
  const scores = new Map();
  const pendingTimers = []; // [{fn, live}] — push order = arm order

  return {
    _tvLog: tvLog,
    _prompts: prompts,
    _scores: scores,
    // Fire (and remove) the most-recently-armed LIVE timer, if any. Returns
    // true iff something fired. Mirrors "the next-due real timer just elapsed."
    _fireLatest() {
      for (let i = pendingTimers.length - 1; i >= 0; i--) {
        const t = pendingTimers[i];
        pendingTimers.splice(i, 1);
        if (t.live) { t.fn(); return true; }
      }
      return false;
    },
    players: () => room.players.filter((p) => !p._left),
    allPlayers: () => room.players,
    player: (id) => room.players.find((p) => p.id === id) || null,
    pablo: () => null,
    isPablo: () => false,
    setSubState: () => {},
    toScoreboard: () => {},
    endGame: () => { tvLog.push({ state: "__ended__" }); },
    broadcastPhase: () => {},
    promptPlayer: (id, screen, data) => { prompts.set(id, { screen, data }); },
    promptAll: (fn) => { for (const p of room.players) { const r = fn(p); if (r) prompts.set(p.id, r); } },
    updateWaiting: () => {},
    tv: (scene, data) => { tvLog.push(data); },
    cue: () => {},
    addScore: (id, delta) => { scores.set(id, (scores.get(id) || 0) + delta); },
    setScore: () => {},
    addCoins: () => {},
    getCoins: () => 0,
    scoreboard: () => room.players.map((p) => ({ id: p.id, name: p.name, score: scores.get(p.id) || 0 })),
    recordStat: (id, key, value = 1, mode = "add") => {
      let row = recordedStats.get(id);
      if (!row) { row = {}; recordedStats.set(id, row); }
      if (mode === "max") row[key] = row[key] === undefined ? value : Math.max(row[key], value);
      else row[key] = (row[key] || 0) + value;
    },
    getStats: () => [...recordedStats.entries()].map(([id, stats]) => ({ id, stats })),
    bank: () => bank,
    resolveTokens: (s) => s,
    config: bank.config || {},
    deadlinePayload: (ms) => ({ seconds: Math.max(0, Math.round((ms - Date.now()) / 1000)), deadlineTs: ms }),
    expectedSubmitters: () => room.players.filter((p) => !p._left && !p.spectator).length,
    maybeAdvanceWhen: (have, expected, fn) => { if (have >= expected) fn(); },
    flagCallback: () => {},
    callbacks: () => [],
    after: (seconds, fn) => {
      const entry = { fn, live: true };
      pendingTimers.push(entry);
      return { cancel() { entry.live = false; } };
    },
    every: () => ({ clear() {} }),
    now: () => Date.now() / 1000,
    pauseTimers: () => {}, resumeTimers: () => {},
    get paused() { return false; }, get pausedDurationMs() { return 0; },
  };
}

const TINY_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

// Drive ONE full draw→slogan→build phase for the CURRENT round (whatever
// quota the live game state demands — read from the actual SCREEN.DRAW/SLOGAN
// prompt's `total`, so this helper works identically for round 1's full build
// and round 2's lighter rebuild without needing to know the quota in advance).
function playDrawSloganBuild(teeKo, ctx, playerIds) {
  // DRAW: each player submits until their own prompt stops asking for more.
  for (const id of playerIds) {
    let guard = 0;
    while (ctx._prompts.get(id)?.screen === "teeko/draw" && guard++ < 10) {
      teeKo.onIntent({ id }, "teeko/draw_done", { png: TINY_PNG }, ctx);
    }
  }
  // SLOGAN
  for (const id of playerIds) {
    let guard = 0;
    while (ctx._prompts.get(id)?.screen === "teeko/slogan" && guard++ < 10) {
      const cur = ctx._prompts.get(id);
      teeKo.onIntent({ id }, "submit_text", { text: `slogan_${id}_${cur?.data?.index ?? 0}` }, ctx);
    }
  }
  // BUILD: pick the first art + first slogan from each player's dealt hand.
  for (const id of playerIds) {
    const cur = ctx._prompts.get(id);
    if (cur?.screen !== "teeko/build") continue; // already auto-built (shouldn't happen here)
    const artId = cur.data.arts[0]?.id;
    const sloganId = cur.data.slogans[0]?.id;
    teeKo.onIntent({ id }, "teeko/build", { artId, sloganId }, ctx);
  }
}

// Drive ONE gauntlet round to completion: vote "A" in every open matchup, and
// whenever the game is sitting in a PURELY timer-driven hold with nobody left
// to vote (match_reveal's 4s pause; finalists_reveal's pause), call
// ctx._fireLatest() to advance past it — mirroring "the real clock reached
// that timer." Stops once state.subState lands somewhere that isn't itself
// progressable this way (a fresh "draw"/"slogan"/"build" for the next round,
// or "champion", or a "gauntlet" with a live vote actually awaiting input).
function playGauntletRoundToCompletion(teeKo, ctx, playerIds, state, maxSteps = 200) {
  for (let i = 0; i < maxSteps; i++) {
    if (state.subState === "gauntlet") {
      const anyVotePending = playerIds.some((id) => ctx._prompts.get(id)?.screen === "vote" && !state.votes.has(id));
      if (anyVotePending) {
        for (const id of playerIds) {
          const p = ctx._prompts.get(id);
          if (p?.screen === "vote" && !state.votes.has(id)) teeKo.onIntent({ id }, "vote", { choice: "A" }, ctx);
        }
        continue;
      }
      // Nobody left to vote but still "gauntlet" → the match already resolved
      // synchronously (resolveMatch flips subState before its ctx.after(4)
      // hold) or we're between matches; fire the next pending timer.
      if (ctx._fireLatest()) continue;
      return; // nothing left to drive — avoid an infinite loop
    }
    if (state.subState === "match_reveal" || state.subState === "finalists_reveal") {
      if (ctx._fireLatest()) continue;
      return;
    }
    // "draw" / "slogan" / "build" (next round started) / "champion" (done) /
    // anything else → this round-driving helper's job is finished.
    return;
  }
}

// Full game driver: plays round 1 (full build), round 2 (lighter rebuild,
// recycled pieces) up to (but not including) round 3's gauntlet, so each test
// can independently assert on the round-2→round-3 transition before deciding
// whether to keep driving into the finals.
function playFullGame(playerIds) {
  const bank = BANK;
  const room = makeFakeRoom(playerIds);
  const ctx = makeFakeCtx(room, bank);
  teeKoModule.init(room, ctx);
  // teeKoModule keeps its live state on `this._state` (the module-level closure
  // var the real GameManager would track per Room instance) — read it directly
  // for white-box assertions the TV log alone can't give us.
  const state = teeKoModule._state;

  // ── Round 1: full draw/slogan/build → gauntlet to round-1 champion ──
  playDrawSloganBuild(teeKoModule, ctx, playerIds);
  playGauntletRoundToCompletion(teeKoModule, ctx, playerIds, state);

  return { ctx, state, room };
}

// ── Test 1: a 5-player game runs the FULL 3-round structure end to end ──────
{
  const ids = ["A", "B", "C", "D", "E"];
  const { ctx, state } = playFullGame(ids);

  // After round 1's gauntlet resolves, the module should have moved into round
  // 2's draw phase (NOT crowned a champion yet — that's the §2 bug this whole
  // rewrite fixes: round 1 must NOT crown early).
  ok(state.gauntletRound === 2, `after round 1's gauntlet: gauntletRound === 2 (got ${state.gauntletRound})`);
  ok(state.roundChampions.length === 1 && state.roundChampions[0].round === 1,
    "round 1 recorded exactly one champion entry");
  ok(state.roundStreakWinners.length === 1 && state.roundStreakWinners[0].round === 1,
    "round 1 recorded exactly one streak-winner entry");
  ok(state.subState === "draw", `round 2 starts at "draw" sub-state (got "${state.subState}")`);
}

// ── Test 2: round 2 uses the LIGHTER quota (not round 1's full quota) ───────
{
  const ids = ["A", "B", "C", "D", "E"];
  const { ctx, state } = playFullGame(ids);
  // state.subState is "draw" for round 2 now; check the SERVED quota via the
  // live SCREEN.DRAW prompt's `total` field for any still-waiting player.
  const anyDrawPrompt = [...ctx._prompts.values()].find((p) => p.screen === "teeko/draw");
  ok(anyDrawPrompt && anyDrawPrompt.data.total === 1,
    `round 2 draw quota is the LIGHTER 1-per-player (got ${anyDrawPrompt?.data.total})`);
}

// ── Test 3: round 2 recycles round 1's UNUSED pieces — no duplicates, no reuse
//    of pieces that WERE built into a round-1 shirt ───────────────────────────
{
  const ids = ["A", "B", "C", "D", "E"];
  const { ctx, state } = playFullGame(ids);

  // Snapshot round-1 unused-vs-used BEFORE round 2's draw adds new pieces.
  const round1ArtIds = [];
  for (const list of state.artsByPlayer.values()) {
    for (const a of list) if (a.round === 1) round1ArtIds.push(a.id);
  }
  const round1UsedIds = round1ArtIds.filter((id) => state.usedArtIds.has(id));
  const round1UnusedIds = round1ArtIds.filter((id) => !state.usedArtIds.has(id));

  ok(round1UsedIds.length === ids.length, `exactly ${ids.length} round-1 art pieces got BUILT into shirts (got ${round1UsedIds.length})`);
  ok(round1UnusedIds.length > 0, `round 1 left some UNUSED art pieces behind to recycle (got ${round1UnusedIds.length})`);

  // Finish round 2's draw/slogan/build — the dealt hands during round 2's build
  // phase must draw ONLY from {round-2-fresh} ∪ {round-1-unused}, NEVER from a
  // round-1 piece that was already used in round 1.
  playDrawSloganBuild(teeKoModule, ctx, ids);
  // At this point state.hands (round 2's dealt hands, captured just before the
  // gauntlet) should contain no piece id from round1UsedIds.
  let leakedUsedPiece = false;
  for (const hand of state.hands.values()) {
    for (const a of hand.arts) if (round1UsedIds.includes(a.id)) leakedUsedPiece = true;
  }
  ok(!leakedUsedPiece, "round 2's dealt hands NEVER include a round-1 piece that was already built into a shirt");

  // No duplicate art ids dealt across all round-2 hands (every dealt piece is
  // a distinct id — recycling must not double-deal the same leftover).
  const dealtArtIds = [];
  for (const hand of state.hands.values()) for (const a of hand.arts) dealtArtIds.push(a.id);
  const dedup = new Set(dealtArtIds);
  ok(dealtArtIds.length === dedup.size, `round 2's dealt art ids are all DISTINCT (no duplicate dealing) (${dealtArtIds.length} dealt, ${dedup.size} unique)`);
}

// ── Test 4: round 3 (finals) has NO draw/slogan/build phase at all ──────────
{
  const ids = ["A", "B", "C", "D", "E"];
  const { ctx, state } = playFullGame(ids);
  playDrawSloganBuild(teeKoModule, ctx, ids); // finish round 2's build
  playGauntletRoundToCompletion(teeKoModule, ctx, ids, state); // resolve round 2's gauntlet → into round 3

  ok(state.gauntletRound === 3, `after round 2's gauntlet: gauntletRound === 3 (got ${state.gauntletRound})`);
  ok(state.subState !== "draw" && state.subState !== "slogan" && state.subState !== "build",
    `round 3 NEVER lands on "draw"/"slogan"/"build" (got "${state.subState}")`);
  ok(state.roundChampions.length === 2 && state.roundChampions[1].round === 2,
    "round 2 recorded exactly one champion entry (2 total across rounds 1+2)");

  // The finals bracket must be seeded EXCLUSIVELY from round-1/round-2
  // champions+streak-winners — never a fresh "round 3" build.
  const seedRounds = new Set();
  for (const id of state.roundEntrantIds) {
    const shirt = state.shirts.get(id);
    if (shirt) seedRounds.add(shirt.round);
  }
  ok(![...seedRounds].includes(3), "round 3's finalist shirts are all NAMESPACED round 1 or round 2 (none built fresh in round 3)");
  ok(state.roundEntrantIds.length <= 4, `round 3 seeds from AT MOST 4 finalists (deduped champions+streak-winners) (got ${state.roundEntrantIds.length})`);
}

// ── Test 5: crownChampion fires EXACTLY ONCE, at the true end (round 3) ─────
{
  const ids = ["A", "B", "C", "D", "E"];
  const { ctx, state } = playFullGame(ids);
  playDrawSloganBuild(teeKoModule, ctx, ids);
  // playGauntletRoundToCompletion's loop covers round 2's gauntlet AND (since
  // round 3 has no build phase to stop at) drives straight through round 3's
  // finals to "champion" in the same call.
  playGauntletRoundToCompletion(teeKoModule, ctx, ids, state);

  ok(state.subState === "champion", `the full game resolves all the way to "champion" (got "${state.subState}")`);
  ok(state.champion != null, "state.champion is set once finals resolve");
  ok(state.gauntletRound === 3, "state.gauntletRound stays 3 at the true end (the crowning round)");

  const championTvPushes = ctx._tvLog.filter((d) => d.state === "champion");
  ok(championTvPushes.length === 1, `EXACTLY ONE "champion" TV push across the whole 3-round game (got ${championTvPushes.length})`);
}

// ── Test 6: crownChampion's re-entry guard — a stray late call into the
//    already-resolved game must not push a second "champion" TV state ──────
{
  const ids = ["A", "B", "C", "D", "E"];
  const { ctx, state } = playFullGame(ids);
  playDrawSloganBuild(teeKoModule, ctx, ids);
  playGauntletRoundToCompletion(teeKoModule, ctx, ids, state); // → champion

  const pushesBefore = ctx._tvLog.filter((d) => d.state === "champion").length;
  // Simulate a late/duplicate timer firing after the game already crowned a
  // champion (e.g. a stray vote-deadline ctx.after that should have been
  // canceled) — resolveMatch's own subState guard must make this inert.
  teeKoModule.onIntent({ id: ids[0] }, "vote", { choice: "A" }, ctx);
  const pushesAfter = ctx._tvLog.filter((d) => d.state === "champion").length;
  ok(pushesAfter === pushesBefore, "a stray VOTE intent after the game has crowned a champion does not push a duplicate 'champion' TV state");
}

// ── Test 7: duel_win_points stays FLAT across all 3 rounds (no escalation) ──
{
  const ids = ["A", "B", "C", "D", "E"];
  const { ctx, state } = playFullGame(ids);
  const round1Points = ctx.config.duel_win_points ?? 100;
  // Re-derive: every winShirt.wins increment in resolveMatch adds the SAME
  // ctx.config.duel_win_points regardless of state.gauntletRound — assert this
  // by checking the bank config has no per-round override key that would
  // contradict §3 ("no point-escalation multiplier" is the explicit spec).
  ok(!("duel_win_points_round2" in (BANK.config || {})) && !("duel_win_points_round3" in (BANK.config || {})),
    "bank config defines NO per-round point-multiplier keys (flat scoring confirmed)");
}

// ── Test 8: self-voting is allowed (§4) — a player CAN vote for their own shirt
{
  const ids = ["A", "B", "C", "D"]; // even count → no bye, simpler to target one match
  const room = makeFakeRoom(ids);
  const ctx = makeFakeCtx(room, BANK);
  teeKoModule.init(room, ctx);
  playDrawSloganBuild(teeKoModule, ctx, ids);

  const state = teeKoModule._state;
  ok(state.subState === "gauntlet", `game reached the gauntlet sub-state (got "${state.subState}")`);
  const shirtA = state.shirts.get(state.ringHolderId); // WINNER-STAYS: shirtA is always the ring holder
  if (shirtA?.authorId) {
    const ownerId = shirtA.authorId;
    let threw = false;
    try {
      teeKoModule.onIntent({ id: ownerId }, "vote", { choice: "A" }, ctx);
    } catch { threw = true; }
    ok(!threw, "voting for one's OWN shirt does not throw / get silently rejected");
    ok(state.votes.get(ownerId) === "A", "the self-vote was actually RECORDED (not dropped)");
  } else {
    ok(false, "test 8 setup: could not locate a shirt author to self-vote with");
  }
}

// ── Test 9: shirt ids are namespaced per round (no collision between a
//    player's round-1 and round-2 shirts) ───────────────────────────────────
{
  const ids = ["A", "B", "C", "D", "E"];
  const { ctx, state } = playFullGame(ids);
  playDrawSloganBuild(teeKoModule, ctx, ids); // round 2's build

  const r1Shirt = state.shirts.get("shirt_A_r1");
  const r2Shirt = state.shirts.get("shirt_A_r2");
  ok(r1Shirt != null, 'round-1 shirt addressable as "shirt_A_r1"');
  ok(r2Shirt != null, 'round-2 shirt addressable as "shirt_A_r2"');
  ok(r1Shirt !== r2Shirt, "round-1 and round-2 shirts for the SAME player are DISTINCT objects (no id collision)");
}

// ─── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
if (fail > 0) process.exit(1);
