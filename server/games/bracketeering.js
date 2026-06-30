// server/games/bracketeering.js
// Bracketeering / LA COUSA MAYOR:
//   A single-elimination tournament of ANSWERS to a superlative prompt.
//   1. "answer" — every player submits ONE answer (text_entry). The field is
//      padded with FILLER answers (house author "Arn") to the next power of 2 so
//      the bracket is FULL — never an empty bye.
//   2. seeded into a bracket via the exact seed order [1,8,5,4,3,6,7,2] (8-slot)
//      / [1,4,3,2] (4-slot). Real answers take the strong seeds {1,5,3,7}/{1,3};
//      Arn fillers take {8,4,6,2}/{4,2} (one per R1 pair) so two fillers NEVER
//      meet in round 1.
//   3. "bet" — for EACH match the room BETS coins on side A or B
//      (SCREEN.BET / ACTION.BET). The bet IS the vote: the side a player backs is
//      the side they vote to advance. The MAJORITY-backed answer advances.
//   4. payout — correct prediction pays 2× the stake (net +stake; wrong = −stake).
//      The author of a winning answer earns AUTHOR_WIN_PTS author points. The
//      champion author earns a CHAMPION_BONUS and the answer is flagged for the
//      ceremony. Arn (house) never receives night score.
//   5. final — every player's remaining coins are folded into their night score
//      so the scoreboard rewards BOTH writing good answers AND betting well.
//
// Sub-state machine:
//   "answer" → ["bet" → "match_reveal"]×(matches) → "bracket" (between rounds)
//            → ... → "champion" → toScoreboard
//
// ── Wire shapes emitted ──────────────────────────────────────────────────────
//
//   S2C.TV "bracketeering" payload (by data.state):
//     state:"answer"       → { state, prompt, subtitle, count, total, seconds, commentator }
//     state:"bracket"      → { state, prompt, rounds:[[{a,b,winner}...]...], roundIdx, commentator }
//     state:"bet"          → { state, prompt, match:{id,a,b}, roundIdx, matchNo, matchTotal,
//                              pot, seconds, commentator }
//     state:"match_reveal" → { state, match:{id,a,b}, winnerSide, winner, votesA, votesB,
//                              upset, arnWin, commentator }
//     state:"champion"     → { state, answer, author, isArn, isPablo, commentator }
//
//   S2C.PROMPT per player:
//     screen:"text_entry" (answer) → { prompt, placeholder, maxLen, seconds, action:ACTION.SUBMIT_TEXT }
//     screen:"bracket/bet"         → { match:{a,b}, coins, minBet, maxBet, seconds, action:ACTION.BET }
//     screen:"wait"                → { message }
//
// ── Pure functions exported for tests ────────────────────────────────────────
//   seedBracket(answers)              → { rounds, slots } single-elim tree, exact seed order.
//   resolveMatch(votes)               → { winnerSide:"a"|"b", votesA, votesB } majority (a wins ties).
//   payoutBets(bets, winnerSide, c)   → Map<playerId, coinDelta> (+stake correct, −stake wrong).
//
// Seeding (RESEARCH_FINDINGS §D, VERIFIED):
//   8 slots, order [1,8,5,4,3,6,7,2] → R1 pairs (1,8)(5,4)(3,6)(7,2).
//   Reals into seeds {1,5,3,7} first; Arn fillers into {8,4,6,2} (one per pair).
//   4 slots, order [1,4,3,2]        → R1 pairs (1,4)(3,2). Reals {1,3}; fillers {4,2}.
//   Players are clamped to 8 (MAX_PLAYERS); 3-8 reals → 4 or 8 slots.
//
// Coin economy (RESEARCH_FINDINGS §D DECISION, locked as BRACKET_CONSTS below):
//   start 1000 coins/player; bet 100-500/match; correct pays 2× stake
//   (win +stake, lose −stake); winning answer's author +500 author pts/match;
//   champion author +1000 bonus; Arn never scores. Coins fold into final score.

import { GAME, SCREEN, SCENE, CUE, ACTION } from "../../src/shared/protocol.js";

// ─── Economy + scoring constants (documented; single source of truth) ────────

export const BRACKET_CONSTS = Object.freeze({
  START_COINS: 1000,    // every player begins with this many coins
  MIN_BET: 100,         // smallest legal wager per match
  MAX_BET: 500,         // largest legal wager per match
  PAYOUT_MULT: 2,       // correct prediction pays 2× the stake (net +stake)
  AUTHOR_WIN_PTS: 500,  // author points for each match a real answer WINS
  CHAMPION_BONUS: 1000, // extra author points for the champion answer's author
});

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
});

// Which seeds are the STRONG (real-answer) seeds vs the FILLER (Arn) seeds, so
// that two fillers never collide in round 1. For each R1 pair we put one real
// and (when needed) one filler. Reals fill the low seeds of each pair first.
const REAL_SEEDS = Object.freeze({
  4: [1, 3],          // pairs (1,4)(3,2) → reals 1,3 ; fillers 4,2
  8: [1, 5, 3, 7],    // pairs (1,8)(5,4)(3,6)(7,2) → reals 1,5,3,7 ; fillers 8,4,6,2
});
const FILLER_SEEDS = Object.freeze({
  4: [4, 2],
  8: [8, 4, 6, 2],
});

/**
 * Choose the bracket size (4 or 8) for a given number of REAL answers.
 * 1-4 reals → 4-slot bracket; 5-8 reals → 8-slot bracket. (Clamped to 8.)
 *
 * @param {number} realCount
 * @returns {4|8}
 */
export function bracketSize(realCount) {
  return realCount <= 4 ? 4 : 8;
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

/** Rich side object for the phone BET screen (the phone's side() reads name/text/
 *  isPablo/isFiller). The bare-string shape rendered empty fighter cards. */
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
 * Compute coin payouts for a resolved match.
 *
 * The bet IS the vote: a player wagered `coins` on `pick` ("a"|"b"). If `pick`
 * matches the winning side they WIN: net +stake (a 2× payout on the staked
 * coins). If wrong they LOSE their stake: net −stake. The returned map is the
 * NET delta to apply to each player's coin balance (already net of the stake,
 * so callers do NOT separately deduct the stake at bet time — the stake is only
 * settled here).
 *
 * @param {Array<{playerId, pick:"a"|"b", coins:number}>} bets
 * @param {"a"|"b"} winnerSide
 * @param {object} [consts]  override BRACKET_CONSTS (for tests)
 * @returns {Map<string, number>} playerId → net coin delta
 */
export function payoutBets(bets, winnerSide, consts = BRACKET_CONSTS) {
  const MIN = consts.MIN_BET, MAX = consts.MAX_BET;
  const deltas = new Map();
  for (const b of bets || []) {
    if (!b || !b.playerId) continue;
    // Clamp the stake into the legal band; ignore non-positive.
    const stake = Math.max(MIN, Math.min(MAX, Math.round(b.coins || 0)));
    if (!(stake > 0)) continue;
    const delta = b.pick === winnerSide ? +stake : -stake;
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
    subState: "idle",
    prompt: null,        // the chosen prompt item
    bracket: null,       // { size, slots, rounds } from seedBracket
    roundIdx: 0,         // which round we are playing
    matchIdx: 0,         // which match within the round
    // per-answer phase:
    answers: new Map(),  // playerId → text
    answerDeadline: 0,
    // per-match betting phase:
    bets: new Map(),     // playerId → { pick:"a"|"b", coins }
    betDeadline: 0,
  };
}

/** Pick a prompt for this game (deterministic-ish, random per run is fine). */
function pickPrompt(bank) {
  const prompts = (bank.prompts || []).filter((p) => !p.callback_seed); // skip pure-harvest prompts in auto-play
  const pool = prompts.length ? prompts : bank.prompts || [];
  return pool[Math.floor(Math.random() * pool.length)];
}

// ─── Sub-state: ANSWER ───────────────────────────────────────────────────────

function startAnswer(state, ctx) {
  state.subState = "answer";
  state.answers.clear();

  const q = state.prompt;
  const answerSeconds = ctx.config.answer_seconds ?? ctx.config.write_seconds ?? 50;
  const maxLen = ctx.config.answer_char_limit ?? 80;
  state.answerDeadline = Date.now() + answerSeconds * 1000;

  const prompt = promptForDisplay(ctx.resolveTokens(q.prompt));
  const subtitle = q.subtitle ? ctx.resolveTokens(q.subtitle) : "";
  const commentator = ctx.resolveTokens(q.commentator || "");
  const total = ctx.players().length;

  ctx.setSubState("answer");
  ctx.cue(CUE.WHOOSH);

  ctx.tv(SCENE.BRACKET, {
    state: "answer",
    prompt,
    subtitle,
    commentator,
    count: 0,
    total,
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
    if (state.subState === "answer") buildBracketAndStart(state, ctx);
  });
}

/** Turn the collected answers into a seeded bracket and start round 1. */
function buildBracketAndStart(state, ctx) {
  const q = state.prompt;

  // Real answers from connected players (clamp to MAX 8 — bracketeering is an
  // 8-cap game per the bank description).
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
  reals = reals.slice(0, 8);

  const size = bracketSize(reals.length);
  const category = q.category || "G";
  const padded = padWithFillers(
    reals, size, ctx.bank(), category, (s) => ctx.resolveTokens(s), `fill_${q.id}`
  );

  state.bracket = seedBracket(padded);
  state.roundIdx = 0;
  state.matchIdx = 0;

  showBracket(state, ctx, () => startMatch(state, ctx));
}

// ─── Sub-state: BRACKET (between-round overview) ──────────────────────────────

function bracketTvPayload(state, ctx) {
  const q = state.prompt;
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
  };
}

function showBracket(state, ctx, then) {
  ctx.setSubState("bracket");
  const lines = ctx.bank().commentator_lines || {};
  const commentator = pickLine(
    lines.round_intro, `ri_${state.roundIdx}_${state.prompt.id}`,
    (s) => ctx.resolveTokens(s)
  );
  ctx.cue(CUE.WHOOSH);
  ctx.tv(SCENE.BRACKET, { ...bracketTvPayload(state, ctx), commentator });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira el cuadro" } }));
  ctx.after(4, then);
}

// ─── Sub-state: BET (one per match) ──────────────────────────────────────────

function currentMatch(state) {
  return state.bracket.rounds[state.roundIdx][state.matchIdx];
}

function startMatch(state, ctx) {
  const match = currentMatch(state);

  // A match with a missing side (shouldn't happen — field is padded) auto-wins.
  if (!match.a || !match.b) {
    match.winner = match.a ? "a" : "b";
    advanceAfterMatch(state, ctx);
    return;
  }

  state.subState = "bet";
  state.bets.clear();

  const q = state.prompt;
  const betSeconds = ctx.config.bet_seconds ?? ctx.config.vote_seconds ?? 25;
  state.betDeadline = Date.now() + betSeconds * 1000;

  const lines = ctx.bank().commentator_lines || {};
  const commentator = pickLine(
    lines.betting_window, `bw_${match.id}`, (s) => ctx.resolveTokens(s)
  );

  const round = state.bracket.rounds[state.roundIdx];
  const matchView = {
    id: match.id,
    a: { text: match.a.text, author: match.a.author },
    b: { text: match.b.text, author: match.b.author },
  };

  ctx.setSubState("bet");
  ctx.cue(CUE.DRUMROLL);

  ctx.tv(SCENE.BRACKET, {
    state: "bet",
    prompt: promptForDisplay(ctx.resolveTokens(q.prompt)),
    match: matchView,
    roundIdx: state.roundIdx,
    matchNo: state.matchIdx + 1,
    matchTotal: round.length,
    pot: 0,
    ...ctx.deadlinePayload(state.betDeadline),
    commentator,
  });

  // Each player bets on side A or B.
  for (const p of ctx.players()) {
    ctx.promptPlayer(p.id, SCREEN.BET, {
      match: { id: match.id, a: betSide(match.a, ctx), b: betSide(match.b, ctx) },
      coins: ctx.getCoins(p.id),
      minBet: BRACKET_CONSTS.MIN_BET,
      maxBet: BRACKET_CONSTS.MAX_BET,
      seconds: betSeconds,
      action: ACTION.BET,
    });
  }

  ctx.after(betSeconds, () => {
    if (state.subState === "bet") resolveCurrentMatch(state, ctx);
  });
}

function potTotal(state) {
  let pot = 0;
  for (const [, b] of state.bets) pot += b.coins;
  return pot;
}

// ─── Sub-state: MATCH_REVEAL (resolve + payout) ──────────────────────────────

function resolveCurrentMatch(state, ctx) {
  state.subState = "match_reveal";
  const match = currentMatch(state);

  // The bet IS the vote: tally the side each better backed.
  const votes = new Map();
  for (const [pid, b] of state.bets) votes.set(pid, b.pick);
  const { winnerSide, votesA, votesB } = resolveMatch(votes);
  match.winner = winnerSide;

  // Pay out coins.
  const bets = [...state.bets.entries()].map(([playerId, b]) => ({
    playerId, pick: b.pick, coins: b.coins,
  }));
  const deltas = payoutBets(bets, winnerSide, BRACKET_CONSTS);
  for (const [pid, d] of deltas) {
    if (d !== 0) ctx.addCoins(pid, d);
  }

  // Author points: the winning answer's REAL author earns AUTHOR_WIN_PTS.
  const winnerAnswer = winnerSide === "a" ? match.a : match.b;
  const loserAnswer = winnerSide === "a" ? match.b : match.a;
  if (winnerAnswer && !winnerAnswer.isFiller && winnerAnswer.authorId) {
    ctx.addScore(winnerAnswer.authorId, BRACKET_CONSTS.AUTHOR_WIN_PTS);
  }

  // ── AWARD stats (ceremony) ──────────────────────────────────────────────────
  // roundsAdvanced = matches your answer won → "Rey de las Opiniones".
  if (winnerAnswer && !winnerAnswer.isFiller && winnerAnswer.authorId) {
    ctx.recordStat?.(winnerAnswer.authorId, "roundsAdvanced", 1, "add");
  }
  // betWinnings = net coins from your bets (positive only contributes to "El Apostador").
  for (const [pid, d] of deltas) {
    if (d > 0) ctx.recordStat?.(pid, "betWinnings", d, "add");
  }
  // firstRoundOuts = your REAL answer lost in round 1 (roundIdx 0) → "Eliminado Pronto".
  if (state.roundIdx === 0 && loserAnswer && !loserAnswer.isFiller && loserAnswer.authorId) {
    ctx.recordStat?.(loserAnswer.authorId, "firstRoundOuts", 1, "add");
  }

  // Flavor: upset (lower-seed / b side surprise) vs Arn-won.
  const arnWin = !!winnerAnswer?.isFiller;
  const upset = winnerSide === "b"; // "b" is the lower-priority seed in each pair
  const lines = ctx.bank().commentator_lines || {};
  let commentator;
  if (arnWin) {
    commentator = pickLine(lines.arn_wins, `arn_${match.id}`, (s) => ctx.resolveTokens(s));
    ctx.cue(CUE.CROWD_OOH);
  } else if (upset) {
    commentator = pickLine(lines.upset, `up_${match.id}`, (s) => ctx.resolveTokens(s));
    ctx.cue(CUE.CROWD_OOH);
  } else {
    commentator = pickLine(lines.match_reveal, `mr_${match.id}`, (s) => ctx.resolveTokens(s));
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
    votesA,
    votesB,
    upset,
    arnWin,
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

  // No next round → this winner is the CHAMPION.
  crownChampion(state, ctx, winnerAnswer);
}

// ─── Sub-state: CHAMPION ─────────────────────────────────────────────────────

function crownChampion(state, ctx, champ) {
  state.subState = "champion";

  // Champion bonus to the real author + harvest the answer for the ceremony.
  const isArn = !!champ.isFiller;
  if (!isArn && champ.authorId) {
    ctx.addScore(champ.authorId, BRACKET_CONSTS.CHAMPION_BONUS);
  }
  ctx.flagCallback(champ.text, {
    game: GAME.BRACKET,
    role: "champion",
    promptId: state.prompt.id,
    author: champ.author,
    isArn,
  });

  const lines = ctx.bank().commentator_lines || {};
  const commentator = pickLine(lines.champion, `champ_${state.prompt.id}`, (s) => ctx.resolveTokens(s));

  const pablo = ctx.pablo();
  const isPablo = !isArn && pablo && champ.authorId === pablo.id;

  ctx.setSubState("champion");
  ctx.cue(CUE.WIN_FANFARE);
  ctx.tv(SCENE.BRACKET, {
    state: "champion",
    answer: champ.text,
    author: champ.author,
    isArn,
    isPablo: !!isPablo,
    commentator,
  });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "¡Tenemos campeona!" } }));

  ctx.after(6, () => finishGame(state, ctx));
}

/** Fold remaining coins into night score, then go to the final scoreboard. */
function finishGame(state, ctx) {
  // Convert each player's coins into score so the scoreboard rewards betting.
  // (Author points are already on `score`; coins are an independent ledger.)
  for (const p of ctx.allPlayers()) {
    const coins = ctx.getCoins(p.id);
    if (coins) ctx.addScore(p.id, coins);
  }
  ctx.toScoreboard({ rows: ctx.scoreboard() });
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

    // Seed every player's coin ledger to START_COINS.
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

    // ── ANSWER ──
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
      const q = state.prompt;
      ctx.tv(SCENE.BRACKET, {
        state: "answer",
        prompt: promptForDisplay(ctx.resolveTokens(q.prompt)),
        subtitle: q.subtitle ? ctx.resolveTokens(q.subtitle) : "",
        commentator: ctx.resolveTokens(q.commentator || ""),
        count,
        total,
        ...ctx.deadlinePayload(state.answerDeadline),
      });
      ctx.updateWaiting(count, total); // live "X/Y listos" on every waiting phone

      ctx.maybeAdvanceWhen(count, ctx.expectedSubmitters(), () => {
        ctx.cue(CUE.EVERYONE_IN);
        buildBracketAndStart(state, ctx);
      });
      return;
    }

    // ── BET (= vote) ──
    if (action === ACTION.BET && state.subState === "bet") {
      const match = currentMatch(state);
      if (!match || !match.a || !match.b) return;
      // Validate matchId targets the open match (when provided).
      if (payload.matchId && payload.matchId !== match.id) return;

      const pick = payload.pick === "b" ? "b" : payload.pick === "a" ? "a" : null;
      if (!pick) return;
      if (state.bets.has(player.id)) return;

      // Clamp the stake into the legal band and to what the player can afford.
      const have = ctx.getCoins(player.id);
      let coins = Math.round(payload.coins || 0);
      coins = Math.max(BRACKET_CONSTS.MIN_BET, Math.min(BRACKET_CONSTS.MAX_BET, coins));
      if (coins > have) coins = Math.max(0, have); // can't bet more than you have
      if (coins <= 0) {
        // Broke: register a zero-stake vote so they still influence the result.
        coins = 0;
      }

      state.bets.set(player.id, { pick, coins });
      ctx.cue(CUE.VOTE_TICK);
      ctx.promptPlayer(player.id, SCREEN.WAIT, {
        message: "¡Apuesta hecha! A ver si tienes ojo…",
      });

      const q = state.prompt;
      const round = state.bracket.rounds[state.roundIdx];
      ctx.tv(SCENE.BRACKET, {
        state: "bet",
        prompt: promptForDisplay(ctx.resolveTokens(q.prompt)),
        match: {
          id: match.id,
          a: { text: match.a.text, author: match.a.author },
          b: { text: match.b.text, author: match.b.author },
        },
        roundIdx: state.roundIdx,
        matchNo: state.matchIdx + 1,
        matchTotal: round.length,
        pot: potTotal(state),
        ...ctx.deadlinePayload(state.betDeadline),
      });
      ctx.updateWaiting(state.bets.size, ctx.expectedSubmitters()); // live "X/Y listos" on every waiting phone

      ctx.maybeAdvanceWhen(state.bets.size, ctx.expectedSubmitters(), () => {
        ctx.cue(CUE.EVERYONE_IN);
        resolveCurrentMatch(state, ctx);
      });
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
        const q = state.prompt;
        const remaining = Math.max(0, Math.round((state.answerDeadline - Date.now()) / 1000));
        ctx.promptPlayer(player.id, SCREEN.TEXT_ENTRY, {
          prompt: promptForDisplay(ctx.resolveTokens(q.prompt)),
          placeholder: "Tu respuesta para el cuadro…",
          maxLen: ctx.config.answer_char_limit ?? 80,
          seconds: remaining,
          action: ACTION.SUBMIT_TEXT,
        });
      }
    } else if (state.subState === "bet") {
      const match = currentMatch(state);
      if (state.bets.has(player.id) || !match || !match.a || !match.b) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Mira la tele" });
      } else {
        const remaining = Math.max(0, Math.round((state.betDeadline - Date.now()) / 1000));
        ctx.promptPlayer(player.id, SCREEN.BET, {
          match: { id: match.id, a: betSide(match.a, ctx), b: betSide(match.b, ctx) },
          coins: ctx.getCoins(player.id),
          minBet: BRACKET_CONSTS.MIN_BET,
          maxBet: BRACKET_CONSTS.MAX_BET,
          seconds: remaining,
          action: ACTION.BET,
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
        buildBracketAndStart(state, ctx);
      }
    } else if (state.subState === "bet") {
      const total = ctx.expectedSubmitters();
      if (total > 0 && state.bets.size >= total) {
        resolveCurrentMatch(state, ctx);
      }
    }
  },

  teardown(ctx) {
    this._state = null;
  },
};

export default bracketeering;
