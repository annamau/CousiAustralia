// server/games/bracketeering.js
// Bracketeering / LA COUSA MAYOR — verified against the real game (The Jackbox
// Party Pack 4; the engine's earlier "Quiplash 3" framing was a documentation
// error, not a code dependency, and has no bearing on this module):
//
//   THREE complete, independent brackets ("sets") are played back to back —
//   each is its own full answer→bracket→matches→champion cycle, NOT one
//   bracket re-judged three ways:
//     SET 1 "Cuadro normal"        — players see the real prompt, write an answer.
//     SET 2 "Cuadro Ciego"         — players see a VAGUE decoy prompt, write a NEW
//                                    answer; the real prompt is revealed only
//                                    AFTER answers lock, then the whole set plays
//                                    under that one real prompt.
//     SET 3 "Cuadro Triple Ciego"  — same blind write-up, but the real prompt
//                                    changes AGAIN before EVERY match-up as the
//                                    bracket plays out (one reveal per match).
//   (RESEARCH, multi-source corroborated: official jackboxgames.com + Wikipedia
//   + 2 independent review outlets with concrete before/after example prompts.)
//
//   Per match-up, two SEPARATE player actions, not one combined action
//   (RESEARCH: provable via the real game's "Cinderella Story" achievement —
//   losing BOTH predictions but winning BOTH votes on the same answer is only
//   possible if they're independently tallied):
//     1. PREDICT (SCREEN.BET/ACTION.BET)   — a rotating table of players wager
//        coins on who WILL win. Coins only; does NOT influence the outcome.
//        Correct predictions earn a vote-share-scaled profit.
//     2. VOTE (SCREEN.VOTE/ACTION.VOTE)    — the rest of the room picks the
//        funnier/better answer. Majority decides who actually advances.
//   The same player never predicts and votes on the same match-up: predictors
//   have to convince the voters instead of voting for their own wallet.
//
//   Each SET crowns its own champion (3 crowning moments total, each flagged
//   for the ceremony callback harvest). There is no 4th "grand final" between
//   set champions — the overall night winner is whoever has the most
//   accumulated score+coins when the game ends, same mechanism as every other
//   game in the rotation.
//
//   Filler padding (house author "Arn"), seeding, payouts, and the
//   final-round-only score multiplier are UNCHANGED from the single-bracket
//   version — each set runs that same machinery independently.
//
// Sub-state machine (repeats 3× — once per SET):
//   "answer" → [reveal if blind set] → "bracket" (between rounds)
//            → ["predict" → "vote" → "match_reveal"]×(matches)
//            → ... → "set_champion" → next set, or → finishGame
//
// ── Wire shapes emitted ──────────────────────────────────────────────────────
//
//   S2C.TV "bracketeering" payload (by data.state):
//     state:"answer"       → { state, prompt, subtitle, count, total, seconds, commentator,
//                               setIdx, setName, isBlind }
//     state:"reveal"       → { state, realPrompt, commentator, setIdx, setName }
//                               — blind/triple-blind only: the real prompt drops.
//     state:"bracket"      → { state, prompt, rounds:[[{a,b,winner}...]...], roundIdx,
//                               commentator, isFinalRound, setIdx, setName }
//     state:"predict"      → { state, prompt, match:{id,a,b}, roundIdx, matchNo, matchTotal,
//                               pot, seconds, commentator, setIdx, setName }
//     state:"vote"         → { state, prompt, match:{id,a,b}, roundIdx, matchNo, matchTotal,
//                               seconds, setIdx, setName }
//     state:"match_reveal" → { state, match:{id,a,b}, winnerSide, winner, votesA, votesB,
//                               upset, arnWin, commentator, winPts, correctPredictors,
//                               wrongPredictors, setIdx, setName }
//     state:"set_champion" → { state, answer, author, isArn, isPablo, commentator,
//                               setIdx, setName, isLastSet }
//
//   S2C.PROMPT per player:
//     screen:"text_entry" (answer)  → { prompt, placeholder, maxLen, seconds, action:ACTION.SUBMIT_TEXT }
//     screen:"bracket/bet" (predict)→ { match:{a,b}, coins, minBet, maxBet, seconds, action:ACTION.BET }
//     screen:"vote"                 → { prompt, options:[{id,label}], seconds, action:"vote" }
//     screen:"wait"                 → { message }
//
// ── Pure functions exported for tests ────────────────────────────────────────
//   seedBracket(answers)              → { rounds, slots } single-elim tree, exact seed order.
//   resolveMatch(votes)               → { winnerSide:"a"|"b", votesA, votesB } majority (a wins ties).
//   payoutBets(bets, winnerSide, c, voteShare) → Map<playerId, coinDelta>
//                                   (+scaled stake correct, −stake wrong).
//   authorWinPoints(roundIdx, total)  → author points for a round (final round doubled).
//
// Seeding (RESEARCH_FINDINGS §D, VERIFIED):
//   8 slots, order [1,8,5,4,3,6,7,2] → R1 pairs (1,8)(5,4)(3,6)(7,2).
//   Reals into seeds {1,5,3,7} first; Arn fillers into {8,4,6,2} (one per pair).
//   4 slots, order [1,4,3,2]        → R1 pairs (1,4)(3,2). Reals {1,3}; fillers {4,2}.
//   Players are clamped to 8 (MAX_PLAYERS); 3-8 reals → 4 or 8 slots.
//
// Coin economy (RESEARCH_FINDINGS §D DECISION, locked as BRACKET_CONSTS below):
//   start 1000 coins/player; bet 100-500/match; correct predictions win a
//   profit scaled by the winner's vote share (landslides pay more; lose −stake);
//   winning answer's author +500 author pts/match
//   (doubled on each SET's final round); set champion author +1000 bonus;
//   Arn never scores. Coins fold into final score once, after all 3 sets.

import { GAME, SCREEN, SCENE, CUE, ACTION } from "../../src/shared/protocol.js";
import { filterUnused, markUsed } from "../contentHistory.js";

// ─── Economy + scoring constants (documented; single source of truth) ────────

export const BRACKET_CONSTS = Object.freeze({
  START_COINS: 1000,      // every player begins with this many coins (once, for the whole game)
  MIN_BET: 100,           // smallest legal wager per match
  MAX_BET: 500,           // largest legal wager per match
  PAYOUT_MULT: 2,         // correct prediction pays 2× the stake (net +stake)
  AUTHOR_WIN_PTS: 500,    // author points for each match a real answer WINS
  FINAL_ROUND_MULT: 2,    // the LAST round of EACH set: author-win points are doubled
  CHAMPION_BONUS: 1000,   // extra author points for each set champion's author (flat, NOT multiplied)
});

// The 3 sets, in play order. Each entry names how startAnswer/buildBracketAndStart
// pick content and what's shown on TV ("Cuadro normal" / "Cuadro Ciego" / "Cuadro
// Triple Ciego" — matches the real game's Standard / Blind / Triple Blind framing).
const SETS = Object.freeze([
  { kind: "normal", name: "Cuadro Normal" },
  { kind: "blind", name: "Cuadro Ciego" },
  { kind: "triple_blind", name: "Cuadro Triple Ciego" },
]);

const DEFAULT_TIE_BREAKER_SECONDS = 6;
const DEFAULT_MATCH_INTRO_SECONDS = 1.8;

// ─── mulberry32 PRNG (same helper as fibbage.js / quixort.js / survive) ──────

function mulberry32(seedStr) {
  let h = 0x12345678;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 0x9e3779b9);
    h ^= h >>> 16;
  }
  let state = h >>> 0;
  return () => {
    state |= 0;
    state = state + 0x6D2B79F5 | 0;
    let z = Math.imul(state ^ (state >>> 15), 1 | state);
    z = z + Math.imul(z ^ (z >>> 7), 61 | z) ^ z;
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle(arr, seed) {
  const a = [...arr];
  const rand = mulberry32(seed || "bracketeering");
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ─── Pure-function helpers (exported for tests) ──────────────────────────────

// Standard single-elim seed orders. Each entry is a 1-based SEED number; its
// position in the array is the SLOT index (0-based). R1 pairs adjacent slots:
// (slot0,slot1)(slot2,slot3)... The orders below are the bracket-standard
// "snake" so that seed 1 and 2 can only meet in the final, etc.
const SEED_ORDER = Object.freeze({
  4: [1, 4, 3, 2],
  8: [1, 8, 5, 4, 3, 6, 7, 2],
  16: [1, 16, 9, 8, 5, 12, 13, 4, 3, 14, 11, 6, 7, 10, 15, 2],
});

// Which seeds are the STRONG (real-answer) seeds vs the FILLER (Arn) seeds, so
// that two fillers never collide in round 1. For each R1 pair we put one real
// and (when needed) one filler. Reals fill the low seeds of each pair first.
const REAL_SEEDS = Object.freeze({
  4: [1, 3],          // pairs (1,4)(3,2) → reals 1,3 ; fillers 4,2
  8: [1, 5, 3, 7],    // pairs (1,8)(5,4)(3,6)(7,2) → reals 1,5,3,7 ; fillers 8,4,6,2
  16: [1, 8, 5, 4, 3, 6, 7, 2], // low seed of each R1 pair of the 16-snake above
});
const FILLER_SEEDS = Object.freeze({
  4: [4, 2],
  8: [8, 4, 6, 2],
  16: [16, 9, 12, 13, 14, 11, 10, 15], // high seed of each R1 pair
});

/**
 * Choose the bracket size (4, 8 or 16) for a given number of REAL answers.
 * 1-4 reals → 4-slot; 5-8 → 8-slot; 9-16 → 16-slot. With MAX_PLAYERS=9 the
 * 16-slot bracket carries 9 reals + 7 Arn fillers (a real never faces another
 * real in R1 because reals take one seed of each pair).
 *
 * @param {number} realCount
 * @returns {4|8|16}
 */
export function bracketSize(realCount) {
  if (realCount <= 4) return 4;
  if (realCount <= 8) return 8;
  return 16;
}

/**
 * Seed a list of answers into a full single-elimination bracket.
 *
 * Each answer is an object { id, text, author, isFiller }. REAL answers (those
 * marked isFiller !== true) take the strong seeds; FILLER answers take the
 * filler seeds (one per R1 pair). The field is assumed to already be padded to
 * exactly `size` entries by the caller, with `realCount` reals followed by
 * fillers — but this function re-partitions by isFiller so order is irrelevant.
 *
 * The seed order [1,8,5,4,3,6,7,2] (8) / [1,4,3,2] (4) is applied so that:
 *   • R1 pairs are adjacent slots: (slot0,slot1)(slot2,slot3)…
 *   • each R1 pair holds at most one filler → two fillers NEVER meet in R1.
 *
 * @param {Array<{id,text,author,isFiller}>} answers
 * @returns {{ size:number, slots:Array, rounds:Array }}
 *   slots: answers placed by SLOT index (R1 reading order).
 *   rounds: rounds[0] = R1 matches [{id, a, b, winner:null}], each later round
 *           half the size with placeholders to be filled as matches resolve.
 */
export function seedBracket(answers) {
  const reals = answers.filter((a) => !a.isFiller);
  const fillers = answers.filter((a) => a.isFiller);
  const size = bracketSize(reals.length);

  const order = SEED_ORDER[size];        // seed number at each slot
  const realSeeds = REAL_SEEDS[size];    // strong seed numbers (for reals)
  const fillerSeeds = FILLER_SEEDS[size]; // filler seed numbers (for Arn)

  // Map seed number → the answer that occupies it.
  const bySeed = new Map();
  // Assign reals to the strong seeds in order; if there are more reals than
  // strong seeds (can't happen with our size rule, but be safe) overflow into
  // filler seeds.
  const allSeedsInRealPriority = [...realSeeds, ...fillerSeeds];
  let ri = 0;
  for (; ri < reals.length && ri < allSeedsInRealPriority.length; ri++) {
    bySeed.set(allSeedsInRealPriority[ri], reals[ri]);
  }
  // Remaining seeds get fillers. Fill the filler seeds first (so reals + one
  // filler per pair), then any leftover seeds.
  const remainingSeeds = [];
  for (const s of order) if (!bySeed.has(s)) remainingSeeds.push(s);
  // Prefer the canonical filler seeds first for stable placement.
  remainingSeeds.sort((a, b) => fillerSeeds.indexOf(a) - fillerSeeds.indexOf(b));
  let fi = 0;
  for (const s of remainingSeeds) {
    const filler = fillers[fi++] ?? makeBye();
    bySeed.set(s, filler);
  }

  // Build the slot array in reading order (slot index = position in `order`).
  const slots = order.map((seed) => bySeed.get(seed));

  // Build R1 matches from adjacent slot pairs.
  const r1 = [];
  for (let i = 0; i < slots.length; i += 2) {
    r1.push({
      id: `m_0_${i / 2}`,
      a: slots[i],
      b: slots[i + 1],
      winner: null, // "a" | "b" once resolved
    });
  }

  // Build placeholder rounds for everything after R1.
  const rounds = [r1];
  let matchesThisRound = r1.length;
  let roundIdx = 1;
  while (matchesThisRound > 1) {
    const next = matchesThisRound / 2;
    const round = [];
    for (let i = 0; i < next; i++) {
      round.push({ id: `m_${roundIdx}_${i}`, a: null, b: null, winner: null });
    }
    rounds.push(round);
    matchesThisRound = next;
    roundIdx++;
  }

  return { size, slots, rounds };
}

/** A safety filler if the bank somehow runs out of named fillers. */
function makeBye() {
  return { id: "bye", text: "(plaza vacía)", author: "Arn", isFiller: true };
}

/** Rich side object for the phone PREDICT/VOTE screens (the phone's side() reads
 *  name/text/isPablo/isFiller). The bare-string shape rendered empty fighter cards. */
function betSide(s, ctx) {
  const pabloId = ctx.pablo()?.id || null;
  return {
    name: s.author || "?",
    text: s.text || "",
    isFiller: !!s.isFiller,
    isPablo: !!(s.authorId && pabloId && s.authorId === pabloId),
  };
}

/**
 * Resolve a match from a map/array of votes.
 * Votes: Map<playerId, "a"|"b"> OR array of "a"/"b". Majority wins; a TIE goes
 * to side "a" (the higher seed in our layout). No votes at all → "a" wins.
 *
 * @param {Map<string,string>|Array<string>} votes
 * @returns {{ winnerSide:"a"|"b", votesA:number, votesB:number }}
 */
export function resolveMatch(votes) {
  let votesA = 0, votesB = 0;
  const iter = votes instanceof Map ? votes.values() : votes;
  for (const v of iter) {
    if (v === "a") votesA++;
    else if (v === "b") votesB++;
  }
  const winnerSide = votesB > votesA ? "b" : "a"; // ties → "a"
  return { winnerSide, votesA, votesB };
}

/**
 * Author points for winning a match, given which round it is.
 * Verified real-game escalation: R1 = 1×, R2 = 1×, R3 (final) = 2×. There is
 * NO round-2 multiplier — only the LAST round doubles. Applies WITHIN each set
 * independently (every set has its own "final round"). CHAMPION_BONUS is a
 * separate flat add applied once per set by the caller, never multiplied here.
 *
 * @param {number} roundIdx       0-based round index of the just-resolved match
 * @param {number} totalRounds    total rounds in this set's bracket (state.bracket.rounds.length)
 * @param {object} [consts]       override BRACKET_CONSTS (for tests)
 * @returns {number} author points to award the winning answer's author
 */
export function authorWinPoints(roundIdx, totalRounds, consts = BRACKET_CONSTS) {
  const isFinalRound = roundIdx === totalRounds - 1;
  return isFinalRound
    ? consts.AUTHOR_WIN_PTS * consts.FINAL_ROUND_MULT
    : consts.AUTHOR_WIN_PTS;
}

/**
 * Compute coin payouts for a resolved match's PREDICTIONS.
 *
 * Predictions are now independent of the vote (RESEARCH-verified split): a
 * player wagered `coins` predicting `pick` ("a"|"b") would WIN. If `pick`
 * matches the winning side (decided by the separate VOTE) they WIN: net
 * +stake scaled by the winning side's vote share. If wrong they LOSE their
 * stake: net −stake. The returned map is the NET delta to apply to each
 * player's coin balance (already net of the stake, so callers do NOT
 * separately deduct the stake at predict time — the stake is only settled here).
 *
 * @param {Array<{playerId, pick:"a"|"b", coins:number}>} bets
 * @param {"a"|"b"} winnerSide
 * @param {object} [consts]  override BRACKET_CONSTS (for tests)
 * @param {number} [winnerVoteShare=1]  0..1 share for the winning side; default keeps legacy +stake
 * @returns {Map<string, number>} playerId → net coin delta
 */
export function payoutBets(bets, winnerSide, consts = BRACKET_CONSTS, winnerVoteShare = 1) {
  const MIN = consts.MIN_BET, MAX = consts.MAX_BET;
  const share = Number.isFinite(winnerVoteShare)
    ? Math.max(0, Math.min(1, winnerVoteShare))
    : 1;
  const deltas = new Map();
  for (const b of bets || []) {
    if (!b || !b.playerId) continue;
    // Clamp the stake into the legal band; ignore non-positive.
    const rawStake = Math.round(b.coins || 0);
    if (!(rawStake > 0)) continue;
    const stake = Math.max(MIN, Math.min(MAX, rawStake));
    const delta = b.pick === winnerSide ? Math.round(stake * share) : -stake;
    deltas.set(b.playerId, (deltas.get(b.playerId) || 0) + delta);
  }
  return deltas;
}

/**
 * Pad a list of real answers with bank fillers (house author "Arn") up to the
 * target bracket size. Fillers prefer the prompt's category, then generic.
 *
 * @param {Array} reals          real answer objects {id,text,author,isFiller:false}
 * @param {number} size          target slot count (4 or 8)
 * @param {object} bank          the parsed bracketeering bank
 * @param {string} category      prompt category key (A/B/C/.../CALLBACK)
 * @param {function} resolve     ctx.resolveTokens
 * @param {string} seed          deterministic seed for filler choice
 * @returns {Array} padded answers (length === size)
 */
export function padWithFillers(reals, size, bank, category, resolve, seed) {
  const need = size - reals.length;
  if (need <= 0) return reals.slice(0, size);

  const fillersBank = bank.fillers || {};
  const authorName = fillersBank.house_author_name || "Arn";
  const byCat = (fillersBank.by_category && fillersBank.by_category[category]) || [];
  const generic = fillersBank.generic || [];
  // Category fillers first, then generic; shuffled deterministically.
  const pool = deterministicShuffle([...byCat, ...generic], seed || "fillers");

  const out = [...reals];
  for (let i = 0; i < need; i++) {
    const raw = pool[i % Math.max(1, pool.length)] || "Lo de siempre, pero peor.";
    out.push({
      id: `arn_${i}`,
      text: resolve ? resolve(raw) : raw,
      author: authorName,
      isFiller: true,
    });
  }
  return out;
}

// ─── Display helpers ─────────────────────────────────────────────────────────

/** Strip a {{BLANK}} (callback-harvest prompts) to a readable line for display. */
function promptForDisplay(raw) {
  return raw.replace(/\{\{BLANK\}\}/g, "______").replace(/:\s*______\s*$/, "").trim();
}

/** Rotate through a commentator-line bank deterministically. */
function pickLine(lines, seed, resolve) {
  if (!Array.isArray(lines) || lines.length === 0) return "";
  const idx = Math.floor(mulberry32(seed)() * lines.length);
  const raw = lines[idx];
  return resolve ? resolve(raw) : raw;
}

// ─── Module state factory ────────────────────────────────────────────────────

function makeBracketState() {
  return {
    setIdx: 0,            // 0,1,2 → SETS[setIdx]
    subState: "idle",
    prompt: null,         // the ACTIVE prompt text/commentator for the current set's bracket
                           // (for "normal": the picked bank prompt; for blind/triple_blind:
                           // a synthesized {id, prompt, category, commentator} once revealed)
    decoyPrompt: null,    // blind/triple_blind: the vague write-up prompt shown pre-reveal
    triplePool: null,     // triple_blind only: { id, decoy, reveals:[...] } chosen for this game
    revealIdx: 0,         // triple_blind only: which reveals[] entry is "active" (one per match)
    bracket: null,        // { size, slots, rounds } from seedBracket
    roundIdx: 0,          // which round we are playing (within the current set)
    matchIdx: 0,           // which match within the round
    // per-answer phase:
    answers: new Map(),   // playerId → text
    answerDeadline: 0,
    // per-match PREDICT phase (coins, independent of the vote):
    predictions: new Map(), // playerId → { pick:"a"|"b", coins }
    currentPredictors: new Set(), // playerIds allowed to bet this match
    predictDeadline: 0,
    // per-match VOTE phase (decides who advances):
    votes: new Map(),     // playerId → "a"|"b"
    currentVoters: new Set(), // playerIds allowed to vote this match
    voteDeadline: 0,
    // per-match tie-breaker phase:
    tieBreaker: null,      // { teams:Map<playerId,"a"|"b">, tapsA, tapsB, deadline, lastPushAt, votesA, votesB }
    setChampions: [],
    gameStats: {
      matches: 0,
      totalPot: 0,
      biggestPot: 0,
      totalPredictions: 0,
      tieBreakers: 0,
      totalTieTaps: 0,
      upsets: 0,
      arnWins: 0,
    },
  };
}

function currentSet(state) { return SETS[state.setIdx]; }

/** Pick a normal prompt for SET 1 (deterministic-ish, random per run is fine).
 *  Cross-game/cross-night exclusion: skips prompts already dealt this night,
 *  reset-and-reshuffling the WHOLE pool once every prompt has been shown once. */
function pickPrompt(bank) {
  const prompts = (bank.prompts || []).filter((p) => !p.callback_seed); // skip pure-harvest prompts in auto-play
  const pool = filterUnused(GAME.BRACKET, "prompts", prompts.length ? prompts : bank.prompts || []);
  const picked = pool[Math.floor(Math.random() * pool.length)];
  if (picked) markUsed(GAME.BRACKET, "prompts", [picked.id]);
  return picked;
}

/** Pick one blind-round set (decoy + real prompt) for SET 2. Same exclusion
 *  pattern, own "blind" pool key — only 3 sets total, so the reset-and-
 *  reshuffle fallback will trigger often; that's expected and fine. */
function pickBlindSet(bank) {
  const sets = bank.blind_rounds?.blind?.sets || [];
  if (!sets.length) return null;
  const pool = filterUnused(GAME.BRACKET, "blind", sets);
  const picked = pool[Math.floor(Math.random() * pool.length)];
  if (picked) markUsed(GAME.BRACKET, "blind", [picked.id]);
  return picked;
}

/** Pick one triple-blind pool (decoy + ordered reveals[]) for SET 3. Same
 *  exclusion pattern, own "triple_blind" pool key. */
function pickTripleBlindSet(bank) {
  const sets = bank.blind_rounds?.triple_blind?.sets || [];
  if (!sets.length) return null;
  const pool = filterUnused(GAME.BRACKET, "triple_blind", sets);
  const picked = pool[Math.floor(Math.random() * pool.length)];
  if (picked) markUsed(GAME.BRACKET, "triple_blind", [picked.id]);
  return picked;
}

// ─── Sub-state: ANSWER (one per set) ─────────────────────────────────────────

/** What prompt text does THIS set show players while they're WRITING? For
 *  "normal" it's the real prompt; for blind/triple_blind it's the vague decoy
 *  — the real prompt is still hidden at write time (verified real-game order:
 *  write blind → THEN learn the true prompt, never the reverse). */
function writePromptFor(state) {
  const set = currentSet(state);
  if (set.kind === "normal") return state.prompt;
  return { id: `decoy_${set.kind}`, prompt: state.decoyPrompt, category: "G", commentator: "" };
}

function startAnswer(state, ctx) {
  state.subState = "answer";
  state.answers.clear();

  const q = writePromptFor(state);
  const set = currentSet(state);
  const answerSeconds = ctx.config.answer_seconds ?? ctx.config.write_seconds ?? 50;
  const maxLen = ctx.config.answer_char_limit ?? 80;
  state.answerDeadline = Date.now() + answerSeconds * 1000;

  const prompt = promptForDisplay(ctx.resolveTokens(q.prompt));
  const commentator = ctx.resolveTokens(q.commentator || "");
  const total = ctx.players().length;

  ctx.setSubState("answer");
  ctx.cue(CUE.WHOOSH);

  ctx.tv(SCENE.BRACKET, {
    state: "answer",
    prompt,
    subtitle: set.kind === "normal" ? (q.subtitle ? ctx.resolveTokens(q.subtitle) : "") : "Escribe a ciegas. El prompt real se revela después.",
    commentator,
    count: 0,
    total,
    setIdx: state.setIdx,
    setName: set.name,
    isBlind: set.kind !== "normal",
    ...ctx.deadlinePayload(state.answerDeadline),
  });

  ctx.promptAll(() => ({
    screen: SCREEN.TEXT_ENTRY,
    data: {
      prompt,
      placeholder: "Tu respuesta para el cuadro…",
      maxLen,
      seconds: answerSeconds,
      action: ACTION.SUBMIT_TEXT,
    },
  }));

  ctx.after(answerSeconds, () => {
    if (state.subState === "answer") afterAnswersLocked(state, ctx);
  });
}

/** Answers are locked. Blind/triple_blind sets reveal the real prompt now
 *  (once, before the bracket starts); the triple_blind set additionally
 *  re-reveals a NEW real prompt before every individual match-up later. */
function afterAnswersLocked(state, ctx) {
  const set = currentSet(state);
  if (set.kind === "normal") {
    buildBracketAndStart(state, ctx);
    return;
  }
  showRealPromptReveal(state, ctx, () => buildBracketAndStart(state, ctx));
}

/** The "ta-da, THIS is what you were actually competing under" beat. */
function showRealPromptReveal(state, ctx, then) {
  state.subState = "reveal";
  ctx.setSubState("reveal");

  const set = currentSet(state);
  let realRaw, commentatorRaw;
  if (set.kind === "blind") {
    realRaw = state.prompt.prompt;
    commentatorRaw = state.prompt.commentator;
  } else {
    // triple_blind: the FIRST reveal kicks off the set; later reveals happen
    // per-match in showRevealForMatch().
    realRaw = state.triplePool.reveals[0];
    commentatorRaw = "¡Y AHORA TOCA SABER PARA QUÉ ESCRIBISTEIS! El prompt real, en pantalla.";
  }
  const realPrompt = promptForDisplay(ctx.resolveTokens(realRaw));
  const commentator = ctx.resolveTokens(commentatorRaw || "");

  ctx.cue(CUE.GLITCH_STAB);
  ctx.tv(SCENE.BRACKET, {
    state: "reveal",
    realPrompt,
    commentator,
    roundIdx: state.roundIdx,
    totalRounds: state.bracket?.rounds?.length || 0,
    matchTotal: state.bracket?.rounds?.[state.roundIdx]?.length || 0,
    setIdx: state.setIdx,
    setName: set.name,
  });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira la tele — se revela el prompt real" } }));
  ctx.after(4, then);
}

/** Turn the collected answers into a seeded bracket and start round 1 of THIS set. */
function buildBracketAndStart(state, ctx) {
  const set = currentSet(state);

  // For blind/triple_blind, the bracket plays under the REVEALED real prompt
  // (set.kind === "normal" already has state.prompt as the real prompt).
  if (set.kind === "blind") {
    state.prompt = {
      id: state.prompt.id,
      prompt: state.prompt.prompt,
      category: "G",
      commentator: state.prompt.commentator,
    };
  } else if (set.kind === "triple_blind") {
    state.revealIdx = 0;
    state.prompt = {
      id: `${state.triplePool.id}_0`,
      prompt: state.triplePool.reveals[0],
      category: "G",
      commentator: "",
    };
  }

  // Real answers from connected players (clamp to 16 — a 16-slot bracket holds
  // up to MAX_PLAYERS=9 reals + Arn fillers; the seed maps top out at 16).
  let reals = [...state.answers.entries()].map(([pid, text]) => {
    const p = ctx.player(pid);
    return {
      id: `p_${pid}`,
      text,
      author: p?.name || "?",
      authorId: pid,
      isFiller: false,
    };
  });
  // If fewer than 2 real answers, top up with fillers so there is still a game.
  reals = reals.slice(0, 16);

  const size = bracketSize(reals.length);
  const category = state.prompt.category || "G";
  const padded = padWithFillers(
    reals, size, ctx.bank(), category, (s) => ctx.resolveTokens(s), `fill_${state.setIdx}_${state.prompt.id}`
  );

  state.bracket = seedBracket(padded);
  state.roundIdx = 0;
  state.matchIdx = 0;

  showBracket(state, ctx, () => startMatch(state, ctx));
}

// ─── Sub-state: BRACKET (between-round overview) ──────────────────────────────

function bracketTvPayload(state, ctx) {
  const q = state.prompt;
  const set = currentSet(state);
  const round = state.bracket.rounds[state.roundIdx] || [];
  const rounds = state.bracket.rounds.map((round) =>
    round.map((m) => ({
      id: m.id,
      a: m.a ? { text: m.a.text, author: m.a.author, isFiller: !!m.a.isFiller } : null,
      b: m.b ? { text: m.b.text, author: m.b.author, isFiller: !!m.b.isFiller } : null,
      winner: m.winner,
    }))
  );
  return {
    state: "bracket",
    prompt: promptForDisplay(ctx.resolveTokens(q.prompt)),
    rounds,
    roundIdx: state.roundIdx,
    totalRounds: state.bracket.rounds.length,
    matchTotal: round.length,
    currentMatchId: currentMatch(state)?.id || null,
    setIdx: state.setIdx,
    setName: set.name,
  };
}

function showBracket(state, ctx, then) {
  state.subState = "bracket";
  ctx.setSubState("bracket");
  const lines = ctx.bank().commentator_lines || {};
  const isFinalRound = state.roundIdx === state.bracket.rounds.length - 1;
  // Final round of THIS set gets its own stakes-announcement line bank (points
  // go double from here) instead of the generic round_intro rotation.
  const bank = isFinalRound && lines.final_round_intro?.length ? lines.final_round_intro : lines.round_intro;
  const commentator = pickLine(
    bank, `ri_${state.setIdx}_${state.roundIdx}_${state.prompt.id}`,
    (s) => ctx.resolveTokens(s)
  );
  ctx.cue(CUE.WHOOSH);
  ctx.tv(SCENE.BRACKET, { ...bracketTvPayload(state, ctx), commentator, isFinalRound });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira el cuadro" } }));
  ctx.after(4, then);
}

// ─── Sub-state: PREDICT (coins, independent of the vote) ────────────────────

function currentMatch(state) {
  return state.bracket.rounds[state.roundIdx][state.matchIdx];
}

function currentMatchView(state) {
  const match = currentMatch(state);
  if (!match) return { id: null, a: null, b: null };
  return {
    id: match.id,
    a: match.a ? { text: match.a.text, author: match.a.author } : null,
    b: match.b ? { text: match.b.text, author: match.b.author } : null,
  };
}

function phasePlayers(ctx) {
  return ctx.players().filter((p) => !p.spectator);
}

function activeIds(ctx) {
  return new Set(phasePlayers(ctx).map((p) => p.id));
}

function activePhaseIds(ids, ctx) {
  if (!ids) return [];
  const live = activeIds(ctx);
  return [...ids].filter((id) => live.has(id));
}

function activePhaseCount(ids, ctx) {
  return activePhaseIds(ids, ctx).length;
}

function submittedPhaseCount(submissions, ids, ctx) {
  const liveIds = activePhaseIds(ids, ctx);
  let count = 0;
  for (const id of liveIds) {
    if (submissions.has(id)) count++;
  }
  return count;
}

function choosePredictors(state, ctx) {
  const players = phasePlayers(ctx);
  if (players.length < 2) return new Set();
  const count = Math.max(1, Math.min(players.length - 1, Math.floor(players.length / 2)));
  const start = (state.setIdx * 11 + state.roundIdx * 5 + state.matchIdx) % players.length;
  const ids = new Set();
  for (let i = 0; i < count; i++) {
    ids.add(players[(start + i) % players.length].id);
  }
  return ids;
}

function chooseVoters(state, ctx) {
  const players = phasePlayers(ctx);
  const ids = new Set(
    players
      .filter((p) => !state.currentPredictors.has(p.id))
      .map((p) => p.id)
  );
  // Safety fallback for one-person or heavy-disconnect edge cases: never hang a
  // match just because the prediction table consumed the whole active room.
  if (ids.size === 0) {
    for (const p of players) ids.add(p.id);
  }
  return ids;
}

function sideLabel(match, side) {
  const s = side === "b" ? match?.b : match?.a;
  return s ? `“${s.text}” — ${s.author}` : (side === "b" ? "Lado B" : "Lado A");
}

function startMatch(state, ctx) {
  const match = currentMatch(state);

  // A match with a missing side (shouldn't happen — field is padded) auto-wins.
  if (!match.a || !match.b) {
    match.winner = match.a ? "a" : "b";
    advanceAfterMatch(state, ctx);
    return;
  }

  // triple_blind: the prompt changes again before EVERY match-up EXCEPT the
  // very first one (buildBracketAndStart already revealed reveals[0] for it).
  const set = currentSet(state);
  const isFirstMatchOfSet = state.roundIdx === 0 && state.matchIdx === 0;
  if (set.kind === "triple_blind" && !isFirstMatchOfSet) {
    showRevealForMatch(state, ctx, () => startMatchIntro(state, ctx));
    return;
  }
  startMatchIntro(state, ctx);
}

function matchIntroSeconds(ctx) {
  return ctx.config.match_intro_seconds ?? DEFAULT_MATCH_INTRO_SECONDS;
}

function startMatchIntro(state, ctx) {
  const match = currentMatch(state);
  if (!match || !match.a || !match.b) {
    startPredict(state, ctx);
    return;
  }
  const round = state.bracket.rounds[state.roundIdx];
  const seconds = matchIntroSeconds(ctx);
  state.subState = "match_intro";
  ctx.setSubState("match_intro");
  ctx.cue(CUE.WHOOSH);
  ctx.tv(SCENE.BRACKET, {
    state: "match_intro",
    prompt: promptForDisplay(ctx.resolveTokens(state.prompt.prompt)),
    match: currentMatchView(state),
    roundIdx: state.roundIdx,
    totalRounds: state.bracket.rounds.length,
    matchNo: state.matchIdx + 1,
    matchTotal: round.length,
    setIdx: state.setIdx,
    setName: currentSet(state).name,
  });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira el cruce" } }));
  ctx.after(seconds, () => {
    if (state.subState === "match_intro") startPredict(state, ctx);
  });
}

/** triple_blind only: reveal THIS match-up's real prompt right before betting/voting on it. */
function showRevealForMatch(state, ctx, then) {
  state.revealIdx++;
  const reveals = state.triplePool.reveals;
  const raw = reveals[state.revealIdx % reveals.length];
  state.prompt = { id: `${state.triplePool.id}_${state.revealIdx}`, prompt: raw, category: "G", commentator: "" };

  const realPrompt = promptForDisplay(ctx.resolveTokens(raw));
  ctx.cue(CUE.GLITCH_STAB);
  ctx.tv(SCENE.BRACKET, {
    state: "reveal",
    realPrompt,
    commentator: ctx.resolveTokens("¡Y CAMBIA OTRA VEZ! Nuevo prompt para este cruce."),
    roundIdx: state.roundIdx,
    totalRounds: state.bracket.rounds.length,
    matchTotal: state.bracket.rounds[state.roundIdx].length,
    setIdx: state.setIdx,
    setName: currentSet(state).name,
  });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira la tele — nuevo prompt real" } }));
  ctx.after(3, then);
}

function startPredict(state, ctx) {
  const match = currentMatch(state);
  state.subState = "predict";
  state.predictions.clear();
  state.currentPredictors = choosePredictors(state, ctx);
  state.currentVoters = new Set();

  const q = state.prompt;
  const predictSeconds = ctx.config.predict_seconds ?? ctx.config.bet_seconds ?? 20;
  state.predictDeadline = Date.now() + predictSeconds * 1000;

  const lines = ctx.bank().commentator_lines || {};
  const commentator = pickLine(
    lines.betting_window, `bw_${state.setIdx}_${match.id}`, (s) => ctx.resolveTokens(s)
  );

  const round = state.bracket.rounds[state.roundIdx];
  const matchView = currentMatchView(state);
  const predictorTotal = activePhaseCount(state.currentPredictors, ctx);

  ctx.setSubState("predict");
  ctx.cue(CUE.DRUMROLL);

  ctx.tv(SCENE.BRACKET, {
    state: "predict",
    prompt: promptForDisplay(ctx.resolveTokens(q.prompt)),
    match: matchView,
    roundIdx: state.roundIdx,
    totalRounds: state.bracket.rounds.length,
    matchNo: state.matchIdx + 1,
    matchTotal: round.length,
    pot: 0,
    betCount: 0,
    betTotal: predictorTotal,
    setIdx: state.setIdx,
    setName: currentSet(state).name,
    ...ctx.deadlinePayload(state.predictDeadline),
    commentator,
  });

  if (predictorTotal <= 0) {
    startVote(state, ctx);
    return;
  }

  // A rotating prediction table wagers on side A or B. This does NOT decide the
  // outcome — only the separate VOTE phase does, and these predictors do not vote.
  for (const p of ctx.players()) {
    if (state.currentPredictors.has(p.id) && !p.spectator) {
      ctx.promptPlayer(p.id, SCREEN.BET, {
        match: { id: match.id, a: betSide(match.a, ctx), b: betSide(match.b, ctx) },
        coins: ctx.getCoins(p.id),
        minBet: BRACKET_CONSTS.MIN_BET,
        maxBet: BRACKET_CONSTS.MAX_BET,
        seconds: predictSeconds,
        action: ACTION.BET,
      });
    } else {
      ctx.promptPlayer(p.id, SCREEN.WAIT, {
        message: "Esta vez votas el cruce. Espera a que cierren las apuestas.",
        count: 0,
        total: predictorTotal,
      });
    }
  }

  ctx.after(predictSeconds, () => {
    if (state.subState === "predict") startVote(state, ctx);
  });
}

function potTotal(state) {
  let pot = 0;
  for (const [, b] of state.predictions) pot += b.coins;
  return pot;
}

// ─── Sub-state: VOTE (decides who advances) ──────────────────────────────────

function startVote(state, ctx) {
  const match = currentMatch(state);
  state.subState = "vote";
  state.votes.clear();
  state.currentVoters = chooseVoters(state, ctx);

  const q = state.prompt;
  const voteSeconds = ctx.config.vote_seconds ?? 20;
  state.voteDeadline = Date.now() + voteSeconds * 1000;

  const round = state.bracket.rounds[state.roundIdx];
  const matchView = currentMatchView(state);
  const voterTotal = activePhaseCount(state.currentVoters, ctx);

  ctx.setSubState("vote");
  ctx.cue(CUE.DRUMROLL);

  ctx.tv(SCENE.BRACKET, {
    state: "vote",
    prompt: promptForDisplay(ctx.resolveTokens(q.prompt)),
    match: matchView,
    roundIdx: state.roundIdx,
    totalRounds: state.bracket.rounds.length,
    matchNo: state.matchIdx + 1,
    matchTotal: round.length,
    count: 0,
    total: voterTotal,
    setIdx: state.setIdx,
    setName: currentSet(state).name,
    ...ctx.deadlinePayload(state.voteDeadline),
  });

  if (voterTotal <= 0) {
    resolveCurrentMatch(state, ctx);
    return;
  }

  // Only the non-predictors vote for the funnier/better answer — THIS decides
  // who advances. Predictors watch and campaign for the side they backed.
  const promptShort = promptForDisplay(ctx.resolveTokens(q.prompt));
  for (const p of ctx.players()) {
    const a = betSide(match.a, ctx), b = betSide(match.b, ctx);
    if (state.currentVoters.has(p.id) && !p.spectator) {
      ctx.promptPlayer(p.id, SCREEN.VOTE, {
        prompt: promptShort,
        options: [
          { id: "a", label: `“${a.text}” — ${a.name}` },
          { id: "b", label: `“${b.text}” — ${b.name}` },
        ],
        seconds: voteSeconds,
        action: ACTION.VOTE,
      });
    } else if (state.currentPredictors.has(p.id)) {
      ctx.promptPlayer(p.id, SCREEN.WAIT, {
        message: "Has apostado en este cruce. Convence al resto: ellos votan.",
        count: 0,
        total: voterTotal,
      });
    } else {
      ctx.promptPlayer(p.id, SCREEN.WAIT, { message: "Mira la tele", count: 0, total: voterTotal });
    }
  }

  ctx.after(voteSeconds, () => {
    if (state.subState === "vote") resolveCurrentMatch(state, ctx);
  });
}

// ─── Sub-state: MATCH_REVEAL (resolve vote + settle predictions) ────────────

function resolveCurrentMatch(state, ctx) {
  const { winnerSide, votesA, votesB } = resolveMatch(state.votes);
  if (votesA === votesB && votesA > 0) {
    startTieBreaker(state, ctx, votesA, votesB);
    return;
  }
  finishResolvedMatch(state, ctx, { winnerSide, votesA, votesB });
}

function tieBreakerSeconds(ctx) {
  return ctx.config.tie_breaker_seconds ?? ctx.config.tiebreaker_seconds ?? DEFAULT_TIE_BREAKER_SECONDS;
}

function tieBreakerPayload(state, ctx) {
  const match = currentMatch(state);
  const t = state.tieBreaker || {};
  return {
    state: "tie_breaker",
    prompt: promptForDisplay(ctx.resolveTokens(state.prompt.prompt)),
    match: currentMatchView(state),
    roundIdx: state.roundIdx,
    totalRounds: state.bracket.rounds.length,
    matchNo: state.matchIdx + 1,
    matchTotal: state.bracket.rounds[state.roundIdx].length,
    votesA: t.votesA || 0,
    votesB: t.votesB || 0,
    tapsA: t.tapsA || 0,
    tapsB: t.tapsB || 0,
    teamA: [...(t.teams || new Map()).values()].filter((side) => side === "a").length,
    teamB: [...(t.teams || new Map()).values()].filter((side) => side === "b").length,
    sideALabel: sideLabel(match, "a"),
    sideBLabel: sideLabel(match, "b"),
    setIdx: state.setIdx,
    setName: currentSet(state).name,
    ...ctx.deadlinePayload(t.deadline || Date.now()),
  };
}

function pushTieBreakerTv(state, ctx) {
  ctx.tv(SCENE.BRACKET, tieBreakerPayload(state, ctx));
}

function startTieBreaker(state, ctx, votesA, votesB) {
  const match = currentMatch(state);
  if (!match || !match.a || !match.b) {
    finishResolvedMatch(state, ctx, { winnerSide: "a", votesA, votesB });
    return;
  }

  const seconds = tieBreakerSeconds(ctx);
  const teams = new Map();
  for (const [pid, side] of state.votes.entries()) {
    if (side === "a" || side === "b") teams.set(pid, side);
  }
  state.subState = "tie_breaker";
  state.tieBreaker = {
    teams,
    tapsA: 0,
    tapsB: 0,
    deadline: Date.now() + seconds * 1000,
    lastPushAt: 0,
    votesA,
    votesB,
  };
  state.gameStats.tieBreakers++;

  ctx.setSubState("tie_breaker");
  ctx.cue(CUE.DRUMROLL);
  pushTieBreakerTv(state, ctx);

  for (const p of ctx.players()) {
    const side = teams.get(p.id);
    if (side === "a" || side === "b") {
      ctx.promptPlayer(p.id, SCREEN.TIE_BREAKER, {
        side,
        sideLabel: sideLabel(match, side),
        matchId: match.id,
        match: { id: match.id, a: betSide(match.a, ctx), b: betSide(match.b, ctx) },
        seconds,
        action: ACTION.TIE_TAP,
      });
    } else {
      ctx.promptPlayer(p.id, SCREEN.WAIT, { message: "No votaste en el empate. Mira la tele." });
    }
  }

  ctx.after(seconds, () => {
    if (state.subState === "tie_breaker") finishTieBreaker(state, ctx);
  });
}

function finishTieBreaker(state, ctx) {
  const t = state.tieBreaker;
  if (!t) {
    finishResolvedMatch(state, ctx, { winnerSide: "a", votesA: 0, votesB: 0 });
    return;
  }
  const winnerSide = t.tapsB > t.tapsA ? "b" : "a";
  state.gameStats.totalTieTaps += t.tapsA + t.tapsB;
  finishResolvedMatch(state, ctx, {
    winnerSide,
    votesA: t.votesA,
    votesB: t.votesB,
    tieBreaker: true,
    tieTapsA: t.tapsA,
    tieTapsB: t.tapsB,
  });
}

function finishResolvedMatch(state, ctx, result) {
  state.subState = "match_reveal";
  const match = currentMatch(state);
  const { winnerSide, votesA, votesB } = result;
  match.winner = winnerSide;
  state.tieBreaker = null;

  // Settle PREDICTIONS against the vote's outcome.
  const bets = [...state.predictions.entries()].map(([playerId, b]) => ({
    playerId, pick: b.pick, coins: b.coins,
  }));
  const totalVotes = votesA + votesB;
  const winnerVotes = winnerSide === "b" ? votesB : votesA;
  const winnerVoteShare = totalVotes > 0 ? Math.max(0, Math.min(1, winnerVotes / totalVotes)) : 1;
  const deltas = payoutBets(bets, winnerSide, BRACKET_CONSTS, winnerVoteShare);
  for (const [pid, d] of deltas) {
    if (d !== 0) ctx.addCoins(pid, d);
  }
  const correctPredictors = bets.filter((b) => b.pick === winnerSide).length;
  const wrongPredictors = bets.length - correctPredictors;

  // Author points: the winning answer's REAL author earns AUTHOR_WIN_PTS, DOUBLED
  // on this set's final round only. CHAMPION_BONUS stays flat on top, applied
  // separately in crownSetChampion().
  const winnerAnswer = winnerSide === "a" ? match.a : match.b;
  const loserAnswer = winnerSide === "a" ? match.b : match.a;
  const winPts = authorWinPoints(state.roundIdx, state.bracket.rounds.length, BRACKET_CONSTS);
  if (winnerAnswer && !winnerAnswer.isFiller && winnerAnswer.authorId) {
    ctx.addScore(winnerAnswer.authorId, winPts);
  }

  // ── AWARD stats (ceremony) ──────────────────────────────────────────────────
  // roundsAdvanced = matches your answer won → "Rey de las Opiniones".
  if (winnerAnswer && !winnerAnswer.isFiller && winnerAnswer.authorId) {
    ctx.recordStat?.(winnerAnswer.authorId, "roundsAdvanced", 1, "add");
  }
  // betWinnings = net coins from your predictions (positive only contributes to "El Apostador").
  for (const [pid, d] of deltas) {
    if (d > 0) ctx.recordStat?.(pid, "betWinnings", d, "add");
  }
  // firstRoundOuts = your REAL answer lost in round 1 of ANY set → "Eliminado Pronto".
  if (state.roundIdx === 0 && loserAnswer && !loserAnswer.isFiller && loserAnswer.authorId) {
    ctx.recordStat?.(loserAnswer.authorId, "firstRoundOuts", 1, "add");
  }

  // Flavor: upset (lower-seed / b side surprise) vs Arn-won.
  const arnWin = !!winnerAnswer?.isFiller;
  const upset = winnerSide === "b"; // "b" is the lower-priority seed in each pair
  state.gameStats.matches++;
  if (upset) state.gameStats.upsets++;
  if (arnWin) state.gameStats.arnWins++;
  const lines = ctx.bank().commentator_lines || {};
  let commentator;
  if (arnWin) {
    commentator = pickLine(lines.arn_wins, `arn_${state.setIdx}_${match.id}`, (s) => ctx.resolveTokens(s));
    ctx.cue(CUE.CROWD_OOH);
  } else if (upset) {
    commentator = pickLine(lines.upset, `up_${state.setIdx}_${match.id}`, (s) => ctx.resolveTokens(s));
    ctx.cue(CUE.CROWD_OOH);
  } else {
    commentator = pickLine(lines.match_reveal, `mr_${state.setIdx}_${match.id}`, (s) => ctx.resolveTokens(s));
    ctx.cue(CUE.REVEAL_STING);
  }

  ctx.setSubState("match_reveal");
  ctx.tv(SCENE.BRACKET, {
    state: "match_reveal",
    match: {
      id: match.id,
      a: { text: match.a.text, author: match.a.author },
      b: { text: match.b.text, author: match.b.author },
    },
    winnerSide,
    winner: { text: winnerAnswer.text, author: winnerAnswer.author, isFiller: !!winnerAnswer.isFiller },
    loser: { text: loserAnswer.text, author: loserAnswer.author, isFiller: !!loserAnswer.isFiller },
    roundIdx: state.roundIdx,
    totalRounds: state.bracket.rounds.length,
    matchNo: state.matchIdx + 1,
    matchTotal: state.bracket.rounds[state.roundIdx].length,
    votesA,
    votesB,
    winnerVoteShare,
    tieBreaker: !!result.tieBreaker,
    tieTapsA: result.tieTapsA || 0,
    tieTapsB: result.tieTapsB || 0,
    upset,
    arnWin,
    winPts,
    correctPredictors,
    wrongPredictors,
    setIdx: state.setIdx,
    setName: currentSet(state).name,
    commentator,
  });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira la tele" } }));

  ctx.after(5, () => advanceAfterMatch(state, ctx));
}

/** Promote the winner into the next round, then advance the match cursor. */
function advanceAfterMatch(state, ctx) {
  const match = currentMatch(state);
  const winnerAnswer = match.winner === "a" ? match.a : match.b;

  const nextRound = state.bracket.rounds[state.roundIdx + 1];
  if (nextRound) {
    const slot = Math.floor(state.matchIdx / 2);
    const side = state.matchIdx % 2 === 0 ? "a" : "b";
    nextRound[slot][side] = winnerAnswer;
  }

  // Next match in this round?
  if (state.matchIdx + 1 < state.bracket.rounds[state.roundIdx].length) {
    state.matchIdx++;
    startMatch(state, ctx);
    return;
  }

  // Round complete. Is there a next round?
  if (nextRound) {
    state.roundIdx++;
    state.matchIdx = 0;
    showBracket(state, ctx, () => startMatch(state, ctx));
    return;
  }

  // No next round → this winner is THIS SET's champion.
  crownSetChampion(state, ctx, winnerAnswer);
}

// ─── Sub-state: SET_CHAMPION (once per set — 3 total) ───────────────────────

function crownSetChampion(state, ctx, champ) {
  state.subState = "set_champion";
  const set = currentSet(state);
  const isLastSet = state.setIdx === SETS.length - 1;

  // Champion bonus to the real author + harvest the answer for the ceremony.
  const isArn = !!champ.isFiller;
  if (!isArn && champ.authorId) {
    ctx.addScore(champ.authorId, BRACKET_CONSTS.CHAMPION_BONUS);
  }
  ctx.flagCallback(champ.text, {
    game: GAME.BRACKET,
    role: "champion",
    promptId: state.prompt.id,
    setIdx: state.setIdx,
    setName: set.name,
    author: champ.author,
    isArn,
  });

  const lines = ctx.bank().commentator_lines || {};
  const commentator = pickLine(lines.champion, `champ_${state.setIdx}_${state.prompt.id}`, (s) => ctx.resolveTokens(s));

  const pablo = ctx.pablo();
  const isPablo = !isArn && pablo && champ.authorId === pablo.id;
  state.setChampions[state.setIdx] = {
    setName: set.name,
    answer: champ.text,
    author: champ.author,
    isArn,
    isPablo: !!isPablo,
  };

  ctx.setSubState("set_champion");
  ctx.cue(CUE.WIN_FANFARE);
  ctx.tv(SCENE.BRACKET, {
    state: "set_champion",
    answer: champ.text,
    author: champ.author,
    isArn,
    isPablo: !!isPablo,
    setIdx: state.setIdx,
    setName: set.name,
    isLastSet,
    commentator,
  });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: `¡Campeona de "${set.name}"!` } }));

  ctx.after(6, () => {
    if (isLastSet) finishGame(state, ctx);
    else startNextSet(state, ctx);
  });
}

/** Advance to the next of the 3 sets (normal → blind → triple_blind). */
function startNextSet(state, ctx) {
  state.setIdx++;
  const set = currentSet(state);
  const bank = ctx.bank();

  if (set.kind === "blind") {
    const picked = pickBlindSet(bank);
    if (!picked) { startNextSet(state, ctx); return; } // no blind content → skip to next set
    state.decoyPrompt = picked.decoy;
    state.prompt = { id: picked.id, prompt: picked.real, commentator: picked.commentator };
  } else if (set.kind === "triple_blind") {
    const picked = pickTripleBlindSet(bank);
    if (!picked) { finishGame(state, ctx); return; } // no triple-blind content → end after set 2
    state.triplePool = picked;
    state.decoyPrompt = picked.decoy;
    state.prompt = null; // resolved on reveal
  }

  startAnswer(state, ctx);
}

/** Fold remaining coins into night score, then go to the final scoreboard.
 *  Coins are settled ONCE here, after all 3 sets — the coin ledger persists
 *  across the whole game (not reset per set). */
function finishGame(state, ctx) {
  // Convert each player's coins into score so the scoreboard rewards betting.
  // (Author points are already on `score`; coins are an independent ledger.)
  for (const p of ctx.allPlayers()) {
    const coins = ctx.getCoins(p.id);
    if (coins) ctx.addScore(p.id, coins);
  }
  const rows = ctx.scoreboard();
  const winner = rows[0] || null;
  ctx.toScoreboard({
    rows,
    bracketCredits: {
      winner,
      champions: state.setChampions.filter(Boolean),
      stats: [
        { label: "Bote total", value: `${state.gameStats.totalPot} monedas` },
        { label: "Mayor bote", value: `${state.gameStats.biggestPot} monedas` },
        { label: "Apuestas", value: state.gameStats.totalPredictions },
        { label: "Cruces", value: state.gameStats.matches },
        { label: "Desempates", value: state.gameStats.tieBreakers },
        { label: "Sorpresas", value: state.gameStats.upsets },
        { label: "Victorias de Arn", value: state.gameStats.arnWins },
        { label: "Toques", value: state.gameStats.totalTieTaps },
      ],
    },
  });
}

// ─── Module object ───────────────────────────────────────────────────────────

const bracketeering = {
  id: GAME.BRACKET,
  minPlayers: 2,

  init(room, ctx) {
    const state = makeBracketState();
    this._state = state;

    const bank = ctx.bank();
    if (!bank || !Array.isArray(bank.prompts) || bank.prompts.length === 0) {
      console.error("[bracketeering] No prompts in bank!");
      ctx.endGame({});
      return;
    }

    // Seed every player's coin ledger to START_COINS — ONCE for the whole game
    // (all 3 sets share one coin economy, settled at finishGame()).
    for (const p of ctx.allPlayers()) {
      const have = ctx.getCoins(p.id);
      if (have !== BRACKET_CONSTS.START_COINS) {
        ctx.addCoins(p.id, BRACKET_CONSTS.START_COINS - have);
      }
    }

    state.prompt = pickPrompt(bank);
    if (!state.prompt) {
      console.error("[bracketeering] Could not pick a prompt!");
      ctx.endGame({});
      return;
    }

    ctx.cue(CUE.WHOOSH);
    startAnswer(state, ctx);
  },

  onIntent(player, action, payload, ctx) {
    const state = this._state;
    if (!state) return;

    // ── ANSWER (shared by all 3 sets) ──
    if (action === ACTION.SUBMIT_TEXT && state.subState === "answer") {
      const maxLen = ctx.config.answer_char_limit ?? 80;
      const text = String(payload.text || "").trim().slice(0, maxLen);
      if (!text) return;
      if (state.answers.has(player.id)) return;

      state.answers.set(player.id, text);
      ctx.cue(CUE.SUBMIT_BLIP);
      ctx.promptPlayer(player.id, SCREEN.WAIT, {
        message: "¡Respuesta al cuadro! A ver cómo te va…",
      });

      const total = ctx.players().length;
      const count = state.answers.size;
      const q = writePromptFor(state);
      const set = currentSet(state);
      ctx.tv(SCENE.BRACKET, {
        state: "answer",
        prompt: promptForDisplay(ctx.resolveTokens(q.prompt)),
        subtitle: set.kind === "normal" ? (q.subtitle ? ctx.resolveTokens(q.subtitle) : "") : "Escribe a ciegas. El prompt real se revela después.",
        commentator: ctx.resolveTokens(q.commentator || ""),
        count,
        total,
        setIdx: state.setIdx,
        setName: set.name,
        isBlind: set.kind !== "normal",
        ...ctx.deadlinePayload(state.answerDeadline),
      });
      ctx.updateWaiting(count, total); // live "X/Y listos" on every waiting phone

      ctx.maybeAdvanceWhen(count, ctx.expectedSubmitters(), () => {
        ctx.cue(CUE.EVERYONE_IN);
        afterAnswersLocked(state, ctx);
      });
      return;
    }

    // ── PREDICT (coins; does NOT decide the outcome) ──
    if (action === ACTION.BET && state.subState === "predict") {
      const match = currentMatch(state);
      if (!match || !match.a || !match.b) return;
      if (!state.currentPredictors.has(player.id)) return;
      // Validate matchId targets the open match (when provided).
      if (payload.matchId && payload.matchId !== match.id) return;

      const rawPick = String(payload.pick || "").toLowerCase();
      const pick = rawPick === "b" ? "b" : rawPick === "a" ? "a" : null;
      if (!pick) return;
      if (state.predictions.has(player.id)) return;

      // Clamp the stake into the legal band and to what the player can afford.
      const have = ctx.getCoins(player.id);
      let coins = Math.round(payload.coins || 0);
      coins = Math.max(BRACKET_CONSTS.MIN_BET, Math.min(BRACKET_CONSTS.MAX_BET, coins));
      if (coins > have) coins = Math.max(0, have); // can't bet more than you have
      if (coins <= 0) {
        // Broke: register a zero-stake prediction so they still play along.
        coins = 0;
      }

      state.predictions.set(player.id, { pick, coins });
      state.gameStats.totalPot += coins;
      state.gameStats.totalPredictions++;
      ctx.cue(CUE.VOTE_TICK);
      ctx.promptPlayer(player.id, SCREEN.WAIT, {
        message: "¡Apuesta hecha! A ver si tienes ojo…",
      });

      const q = state.prompt;
      const round = state.bracket.rounds[state.roundIdx];
      const livePot = potTotal(state);
      state.gameStats.biggestPot = Math.max(state.gameStats.biggestPot, livePot);
      const submitted = submittedPhaseCount(state.predictions, state.currentPredictors, ctx);
      const total = activePhaseCount(state.currentPredictors, ctx);
      ctx.tv(SCENE.BRACKET, {
        state: "predict",
        prompt: promptForDisplay(ctx.resolveTokens(q.prompt)),
        match: {
          id: match.id,
          a: { text: match.a.text, author: match.a.author },
          b: { text: match.b.text, author: match.b.author },
        },
        roundIdx: state.roundIdx,
        totalRounds: state.bracket.rounds.length,
        matchNo: state.matchIdx + 1,
        matchTotal: round.length,
        pot: livePot,
        betCount: submitted,
        betTotal: total,
        setIdx: state.setIdx,
        setName: currentSet(state).name,
        ...ctx.deadlinePayload(state.predictDeadline),
      });
      ctx.updateWaiting(submitted, total); // live "X/Y listos" on every waiting phone

      ctx.maybeAdvanceWhen(submitted, total, () => {
        ctx.cue(CUE.EVERYONE_IN);
        startVote(state, ctx);
      });
      return;
    }

    // ── VOTE (decides who advances; independent of predictions) ──
    if (action === ACTION.VOTE && state.subState === "vote") {
      const match = currentMatch(state);
      if (!match || !match.a || !match.b) return;
      if (!state.currentVoters.has(player.id)) return;
      const rawChoice = payload.choice ?? payload.choiceId;
      const choice = rawChoice === "b" ? "b" : rawChoice === "a" ? "a" : null;
      if (!choice) return;
      if (state.votes.has(player.id)) return;

      state.votes.set(player.id, choice);
      ctx.cue(CUE.VOTE_TICK);
      ctx.promptPlayer(player.id, SCREEN.WAIT, {
        message: "¡Voto registrado! Mira la tele…",
      });
      const matchView = currentMatchView(state);
      const round = state.bracket.rounds[state.roundIdx];
      const submitted = submittedPhaseCount(state.votes, state.currentVoters, ctx);
      const total = activePhaseCount(state.currentVoters, ctx);
      ctx.tv(SCENE.BRACKET, {
        state: "vote",
        prompt: promptForDisplay(ctx.resolveTokens(state.prompt.prompt)),
        match: matchView,
        roundIdx: state.roundIdx,
        totalRounds: state.bracket.rounds.length,
        matchNo: state.matchIdx + 1,
        matchTotal: round.length,
        count: submitted,
        total,
        setIdx: state.setIdx,
        setName: currentSet(state).name,
        ...ctx.deadlinePayload(state.voteDeadline),
      });
      ctx.updateWaiting(submitted, total);

      ctx.maybeAdvanceWhen(submitted, total, () => {
        ctx.cue(CUE.EVERYONE_IN);
        resolveCurrentMatch(state, ctx);
      });
      return;
    }

    // ── TIE BREAKER (rapid team tapping; team comes from the player's vote) ──
    if (action === ACTION.TIE_TAP && state.subState === "tie_breaker") {
      const t = state.tieBreaker;
      const match = currentMatch(state);
      if (!t || !match || (payload.matchId && payload.matchId !== match.id)) return;
      const side = t.teams.get(player.id);
      if (side !== "a" && side !== "b") return;
      const taps = Math.max(1, Math.min(5, Math.round(payload.taps || 1)));
      if (side === "a") t.tapsA += taps;
      else t.tapsB += taps;

      const now = Date.now();
      if (now - (t.lastPushAt || 0) >= 80) {
        t.lastPushAt = now;
        pushTieBreakerTv(state, ctx);
      }
      return;
    }
  },

  tick(dt, ctx) {
    // Timers driven by ctx.after — no manual tick needed.
  },

  onPlayerJoin(player, ctx) {
    const state = this._state;
    if (!state) return;

    // Make sure a (re)joining player has a coin balance.
    if (ctx.getCoins(player.id) <= 0 && state.subState !== "idle") {
      ctx.addCoins(player.id, BRACKET_CONSTS.START_COINS);
    }

    if (state.subState === "answer") {
      if (state.answers.has(player.id)) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Ya respondiste! Espera…" });
      } else {
        const q = writePromptFor(state);
        const remaining = Math.max(0, Math.round((state.answerDeadline - Date.now()) / 1000));
        ctx.promptPlayer(player.id, SCREEN.TEXT_ENTRY, {
          prompt: promptForDisplay(ctx.resolveTokens(q.prompt)),
          placeholder: "Tu respuesta para el cuadro…",
          maxLen: ctx.config.answer_char_limit ?? 80,
          seconds: remaining,
          action: ACTION.SUBMIT_TEXT,
        });
      }
    } else if (state.subState === "predict") {
      const match = currentMatch(state);
      if (!state.currentPredictors.has(player.id) || player.spectator) {
        const submitted = submittedPhaseCount(state.predictions, state.currentPredictors, ctx);
        const total = activePhaseCount(state.currentPredictors, ctx);
        ctx.promptPlayer(player.id, SCREEN.WAIT, {
          message: "Esta vez votas el cruce. Espera a que cierren las apuestas.",
          count: submitted,
          total,
        });
      } else if (state.predictions.has(player.id) || !match || !match.a || !match.b) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Mira la tele" });
      } else {
        const remaining = Math.max(0, Math.round((state.predictDeadline - Date.now()) / 1000));
        ctx.promptPlayer(player.id, SCREEN.BET, {
          match: { id: match.id, a: betSide(match.a, ctx), b: betSide(match.b, ctx) },
          coins: ctx.getCoins(player.id),
          minBet: BRACKET_CONSTS.MIN_BET,
          maxBet: BRACKET_CONSTS.MAX_BET,
          seconds: remaining,
          action: ACTION.BET,
        });
      }
    } else if (state.subState === "vote") {
      const match = currentMatch(state);
      if (!state.currentVoters.has(player.id) || player.spectator) {
        const submitted = submittedPhaseCount(state.votes, state.currentVoters, ctx);
        const total = activePhaseCount(state.currentVoters, ctx);
        ctx.promptPlayer(player.id, SCREEN.WAIT, {
          message: state.currentPredictors.has(player.id)
            ? "Has apostado en este cruce. Convence al resto: ellos votan."
            : "Mira la tele",
          count: submitted,
          total,
        });
      } else if (state.votes.has(player.id) || !match || !match.a || !match.b) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Mira la tele" });
      } else {
        const remaining = Math.max(0, Math.round((state.voteDeadline - Date.now()) / 1000));
        const a = betSide(match.a, ctx), b = betSide(match.b, ctx);
        const promptShort = promptForDisplay(ctx.resolveTokens(state.prompt.prompt));
        ctx.promptPlayer(player.id, SCREEN.VOTE, {
          prompt: promptShort,
          options: [
            { id: "a", label: `"${a.text}" — ${a.name}` },
            { id: "b", label: `"${b.text}" — ${b.name}` },
          ],
          seconds: remaining,
          action: ACTION.VOTE,
        });
      }
    } else if (state.subState === "tie_breaker") {
      const match = currentMatch(state);
      const t = state.tieBreaker;
      const side = t?.teams?.get(player.id);
      if (!match || !t || (side !== "a" && side !== "b")) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Mira la tele" });
      } else {
        const remaining = Math.max(0, Math.round((t.deadline + ctx.pausedDurationMs - Date.now()) / 1000));
        ctx.promptPlayer(player.id, SCREEN.TIE_BREAKER, {
          side,
          sideLabel: sideLabel(match, side),
          matchId: match.id,
          match: { id: match.id, a: betSide(match.a, ctx), b: betSide(match.b, ctx) },
          seconds: remaining,
          action: ACTION.TIE_TAP,
        });
      }
    } else {
      ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Mira la tele" });
    }
  },

  onPlayerLeave(player, ctx) {
    const state = this._state;
    if (!state) return;

    if (state.subState === "answer") {
      const total = ctx.expectedSubmitters();
      if (total > 0 && state.answers.size >= total) {
        afterAnswersLocked(state, ctx);
      }
    } else if (state.subState === "predict") {
      const total = activePhaseCount(state.currentPredictors, ctx);
      const submitted = submittedPhaseCount(state.predictions, state.currentPredictors, ctx);
      if (total <= 0 || submitted >= total) {
        startVote(state, ctx);
      }
    } else if (state.subState === "vote") {
      const total = activePhaseCount(state.currentVoters, ctx);
      const submitted = submittedPhaseCount(state.votes, state.currentVoters, ctx);
      if (total <= 0 || submitted >= total) {
        resolveCurrentMatch(state, ctx);
      }
    }
  },

  teardown(ctx) {
    this._state = null;
  },
};

export default bracketeering;
