// server/games/quixort.js
// Quixort / COUS-ORDEN: everyone simultaneously drag-sorts the SAME list of
// blocks into the correct order on their phone. Objective scoring vs the answer key.
//
// Sub-state machine per list:
//   "sort"   — pick next list (practice first, then ~3 scored), shuffle blocks,
//              send SCREEN.REORDER to all players + TV sort state.
//              Collect ACTION.REORDER {order:[blockId,...]} per player.
//              When all submitted OR timer → advance to "reveal".
//   "reveal" — show correct order on TV, per-player scores.
//              Practice round: no scoring. Scored rounds: +100/block in exact pos,
//              escalating streak bonus for consecutive correct positions,
//              +250 perfect-list bonus, ×ROUND_MULT. Then next list or ctx.toScoreboard().
//
// Wire shapes emitted:
//
//   S2C.TV "quixort" payload:
//     state:"sort"   → { state, title, prompt, axis, blocks:[{id,label}],
//                        count, total, practice:bool, seconds }
//     state:"reveal" → { state, title, correctOrder:[{id,label}],
//                        playerOrders:[{playerId,name,correct,streak,points,total,order:[...]}],
//                        perScore:[{playerId,name,correct,points,total,perfect}],
//                        practice:bool, mult, isFinal:bool }
//
//   S2C.PROMPT SCREEN.REORDER per player:
//     { title, prompt, axis, blocks:[{id,label}], seconds, practice:bool,
//       action:ACTION.REORDER }
//
// Scoring:
//   +100 per block in EXACTLY the correct position.
//   Consecutive exact hits build a streak: +50 extra for each prior hit in that run.
//   +250 bonus if the entire list is perfect (all blocks correct).
//   Then ×ROUND_MULT[scored-round index]: round 1 = ×1, round 2 = ×2, round 3 = ×3.
//   Practice round: NO scoring (mult irrelevant).
//   NOTE on fidelity: real Quixort (Jackbox PP9) has NO point escalation — it escalates
//   via difficulty/speed instead. This multiplier deliberately borrows Fibbage's 1x/2x/3x
//   convention for the "rising stakes" feel; it is NOT a reproduction of real Quixort's
//   own scoring (which doesn't have one). See docs/specs/GAME_FIDELITY_COUS_ORDEN.md §2.
//
// Block-id scheme:
//   Each block in a list item is assigned id "b0", "b1", ... "b(n-1)"
//   where the index maps to the position in item.items[] (the raw text array).
//   The CORRECT sequence of ids is: item.correct_order.map(idx => "b"+idx).
//   Blocks are SHUFFLED for display via deterministicShuffle (seeded by item.id).
//   The phone returns order:[...blockIds] which is compared position-by-position
//   against the correct sequence.

import { GAME, SCREEN, SCENE, CUE, ACTION } from "../../src/shared/protocol.js";
import { filterUnused, markUsed } from "../contentHistory.js";

// ─── mulberry32 PRNG (same as fibbage.js) ────────────────────────────────────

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
  const rand = mulberry32(seed || "quixort");
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ─── Pure-function helpers (exported for tests) ──────────────────────────────

/**
 * Given a bank item, return the CORRECT sequence of block ids.
 * item.correct_order is an array of indices into item.items[].
 * Each item.items[i] gets id "b"+i.
 * The correct sequence is: correct_order.map(idx => "b" + idx)
 *
 * @param {object} item  - a quixort bank item
 * @returns {string[]}   - e.g. ["b2","b0","b3","b1"]
 */
export function correctSequence(item) {
  return item.correct_order.map((idx) => "b" + idx);
}

/**
 * Score a submitted order against the correct order.
 * +100 for each block in exactly the correct position.
 * +250 bonus if every block is in the correct position (perfect list).
 *
 * @param {string[]} submittedIds  - e.g. ["b0","b2","b1","b3"]
 * @param {string[]} correctIds    - e.g. ["b2","b0","b3","b1"]
 * @returns {{ correct: number, points: number, perfect: boolean, streak: number }}
 */
export function scoreOrder(submittedIds, correctIds) {
  if (!submittedIds || !correctIds) return { correct: 0, points: 0, perfect: false, streak: 0 };
  const len = correctIds.length;
  // Must be same length for a valid comparison; mismatched length = 0
  if (submittedIds.length !== len) return { correct: 0, points: 0, perfect: false, streak: 0 };

  let correct = 0;
  let run = 0;
  let bestRun = 0;
  let points = 0;
  for (let i = 0; i < len; i++) {
    if (submittedIds[i] === correctIds[i]) {
      correct++;
      run++;
      bestRun = Math.max(bestRun, run);
      points += 100 + Math.max(0, run - 1) * STREAK_STEP_POINTS;
    } else {
      run = 0;
    }
  }
  const perfect = correct === len;
  points += perfect ? 250 : 0;
  return { correct, points, perfect, streak: bestRun };
}

/**
 * Build the shuffled display order of blocks for a list item.
 * Blocks are assigned stable ids "b0".."b(n-1)" matching item.items[] indices.
 * The shuffle is deterministic and seeded by the item's id.
 *
 * @param {object} item  - a quixort bank item
 * @param {string} [seed] - override seed (defaults to item.id)
 * @returns {Array<{id:string, label:string}>}
 */
export function shuffleBlocks(item, seed) {
  const blocks = item.items.map((label, i) => ({ id: "b" + i, label }));
  return deterministicShuffle(blocks, seed ?? item.id);
}

// ─── Module state factory ─────────────────────────────────────────────────────

const SCORED_LISTS = 3; // number of scored rounds after practice
const STREAK_STEP_POINTS = 50;

// Point multiplier per scored round (Fibbage-style escalation, borrowed deliberately —
// real Quixort has no point escalation, it escalates via difficulty/speed instead. See
// docs/specs/GAME_FIDELITY_COUS_ORDEN.md §2 for the fidelity tradeoff this documents).
// Indexed by SCORED-round position (0-based), NOT state.listIdx — listIdx 0 is practice.
// Exported (not just module-local) so quixort.test.mjs can assert the per-round escalation
// without needing a full mock-ctx game-loop harness (this codebase's test files are
// pure-function style; see file header).
export const ROUND_MULT = [1, 2, 3];

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function sortWindowSeconds({ playerCount, blockCount, isPractice, config }) {
  const explicit = isPractice ? config.practice_seconds : config.sort_seconds;
  if (Number.isFinite(explicit)) return explicit;

  const extraBlocks = Math.max(0, blockCount - (isPractice ? 4 : 5));
  const seconds = isPractice
    ? 16 + playerCount * 1.5 + extraBlocks * 2
    : 20 + playerCount * 2 + extraBlocks * 2;
  return Math.round(clamp(seconds, isPractice ? 20 : 28, isPractice ? 34 : 45));
}

function revealHoldSeconds({ playerCount, blockCount, isPractice }) {
  const correctOrderBeat = 2.2 + blockCount * 0.12;
  if (isPractice) return Math.ceil(clamp(correctOrderBeat + 1.2, 4, 6));

  const perPlayerBeat = Math.min(10, playerCount * 1.55);
  const scoreBeat = Math.min(3, playerCount * 0.25);
  return Math.ceil(clamp(correctOrderBeat + perPlayerBeat + scoreBeat + 1.5, 8, 18));
}

function scoreboardHoldSeconds(playerCount) {
  return Math.round(clamp(3.5 + playerCount * 0.35, 4, 7));
}

function makeQuixortState() {
  return {
    subState: "idle",
    lists: [],            // [practiceItem, ...scoredItems] in play order
    listIdx: 0,           // which list we are on
    // per-list ephemeral:
    blocks: [],           // [{id, label}] in SHUFFLED display order
    correctIds: [],       // ["b0","b2",...] correct sequence for scoring
    submissions: new Map(), // playerId → [blockId,...] (latest submitted order)
    sortDeadline: 0,      // ms timestamp
  };
}

/**
 * Pick and order the lists for a game:
 *   1 practice item (is_practice:true) first
 *   then up to SCORED_LISTS non-practice items in random order
 */
function pickLists(bank) {
  const practice = bank.items.find((i) => i.is_practice);
  // Cross-game/cross-night exclusion applies ONLY to the scored pool. `practice`
  // is deliberately exempt — it's the tutorial round and is SUPPOSED to repeat
  // every game, not get excluded once shown.
  const scoredCandidates = filterUnused(GAME.QUIXORT, "scored", bank.items.filter((i) => !i.is_practice), SCORED_LISTS);

  // Shuffle scored items (non-deterministic; random per game run is fine)
  for (let i = scoredCandidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [scoredCandidates[i], scoredCandidates[j]] = [scoredCandidates[j], scoredCandidates[i]];
  }

  const pickedScored = scoredCandidates.slice(0, SCORED_LISTS);
  markUsed(GAME.QUIXORT, "scored", pickedScored.map((it) => it.id));
  return practice ? [practice, ...pickedScored] : pickedScored;
}

// ─── Sub-state: SORT ─────────────────────────────────────────────────────────

function startSort(state, ctx) {
  state.subState = "sort";
  state.submissions.clear();

  const item = state.lists[state.listIdx];
  const isPractice = !!item.is_practice;
  const totalPlayers = ctx.players().length;
  const sortSeconds = sortWindowSeconds({
    playerCount: totalPlayers,
    blockCount: item.items.length,
    isPractice,
    config: ctx.config,
  });

  state.sortDeadline = Date.now() + sortSeconds * 1000;

  // Build the correct sequence BEFORE shuffle (stable ids tied to item.items[] indices)
  state.correctIds = correctSequence(item);

  // Shuffle for display
  state.blocks = shuffleBlocks(item);

  const title = ctx.resolveTokens(item.title);
  const prompt = ctx.resolveTokens(item.prompt);
  const axis = ctx.resolveTokens(item.axis);
  // Resolve tokens in block labels too
  const resolvedBlocks = state.blocks.map((b) => ({
    id: b.id,
    label: ctx.resolveTokens(b.label),
  }));

  ctx.setSubState("sort");
  ctx.cue(CUE.WHOOSH);

  // TV
  ctx.tv(SCENE.QUIXORT, {
    state: "sort",
    title,
    prompt,
    axis,
    blocks: resolvedBlocks,
    count: 0,
    total: totalPlayers,
    practice: isPractice,
    ...ctx.deadlinePayload(state.sortDeadline),
  });

  // Each player: REORDER prompt
  ctx.promptAll(() => ({
    screen: SCREEN.REORDER,
    data: {
      title,
      prompt,
      axis,
      blocks: resolvedBlocks,
      seconds: sortSeconds,
      practice: isPractice,
      action: ACTION.REORDER,
    },
  }));

  // Timer: when sort window closes, advance to reveal
  ctx.after(sortSeconds, () => {
    if (state.subState === "sort") advanceToReveal(state, ctx);
  });
}

// ─── Sub-state: REVEAL ───────────────────────────────────────────────────────

function advanceToReveal(state, ctx) {
  state.subState = "reveal";

  const item = state.lists[state.listIdx];
  const isPractice = !!item.is_practice;
  const isFinalList = state.listIdx === state.lists.length - 1;

  const title = ctx.resolveTokens(item.title);
  const totalPlayers = ctx.allPlayers().length;

  // Build correct-order display list (with resolved labels)
  const correctOrder = state.correctIds.map((blockId) => {
    // blockId is "b"+idx into item.items[]
    const idx = parseInt(blockId.slice(1), 10);
    const rawLabel = item.items[idx] ?? blockId;
    return { id: blockId, label: ctx.resolveTokens(rawLabel) };
  });
  const labelById = new Map(correctOrder.map((b) => [b.id, b.label]));
  const correctIndexById = new Map(state.correctIds.map((id, index) => [id, index]));

  // Scored-round position (0-based), excluding the practice round at listIdx 0.
  const mult = isPractice ? 1 : (ROUND_MULT[state.listIdx - 1] ?? 1);

  // Score each player
  const perScore = [];
  const playerOrders = [];
  for (const p of ctx.allPlayers()) {
    const submitted = state.submissions.get(p.id) || [];
    const { correct, points: basePoints, perfect, streak } = submitted.length
      ? scoreOrder(submitted, state.correctIds)
      : { correct: 0, points: 0, perfect: false, streak: 0 };
    const points = basePoints * mult;

    // Apply score only for non-practice rounds
    if (!isPractice && points > 0) {
      ctx.addScore(p.id, points);
    }

    // ── AWARD stats (ceremony) — only scored rounds where the player submitted ────
    // orderError = blocks OUT of place this round, summed across rounds (MIN total →
    // "La Mente"); perfectOrders = exact rounds; worstOrderError = worst single round.
    if (!isPractice && submitted.length) {
      const err = state.correctIds.length - correct;
      ctx.recordStat?.(p.id, "orderError", err, "add");
      ctx.recordStat?.(p.id, "worstOrderError", err, "max");
      if (perfect) ctx.recordStat?.(p.id, "perfectOrders", 1, "add");
    }

    perScore.push({
      playerId: p.id,
      name: p.name,
      correct,
      streak,
      points: isPractice ? 0 : points,
      total: p.score, // cumulative score AFTER this round's addScore (practice: unchanged)
      perfect: !isPractice && perfect,
    });

    const submittedOrder = submitted.length ? submitted : state.blocks.map((b) => b.id);
    playerOrders.push({
      playerId: p.id,
      name: p.name,
      submitted: submitted.length > 0,
      correct,
      streak,
      points: isPractice ? 0 : points,
      total: p.score,
      perfect: !isPractice && perfect,
      order: submittedOrder.map((id, index) => ({
        id,
        label: labelById.get(id) || id,
        correct: id === state.correctIds[index],
        correctPosition: Number.isInteger(correctIndexById.get(id)) ? correctIndexById.get(id) + 1 : null,
      })),
    });
  }

  // Cue: pick based on whether any player got it perfect
  const anyPerfect = perScore.some((ps) => ps.perfect);
  if (!isPractice) {
    ctx.cue(anyPerfect ? CUE.CORRECT_DING : CUE.GLITCH_STAB);
  }

  ctx.setSubState("reveal");
  ctx.tv(SCENE.QUIXORT, {
    state: "reveal",
    title,
    correctOrder,
    playerOrders,
    perScore,
    practice: isPractice,
    mult,
    isFinal: isFinalList, // last list in the game: QuixortScene swaps to the "cierre" ambience
  });

  // All players: wait screen during reveal
  ctx.promptAll(() => ({
    screen: SCREEN.WAIT,
    data: { message: "Mira la tele" },
  }));

  // Hold for the animated reveal. The TV shows each submitted order one player at a
  // time; scale the hold by player/list size, but cap it so the game cannot drag on.
  ctx.after(revealHoldSeconds({ playerCount: totalPlayers, blockCount: state.correctIds.length, isPractice }), () => {
    state.listIdx++;
    const hasMore = state.listIdx < state.lists.length;

    if (hasMore) {
      // Brief partial scoreboard between rounds (skip between practice → first scored)
      const prevWasPractice = !!state.lists[state.listIdx - 1].is_practice;
      if (!prevWasPractice) {
        ctx.cue(CUE.WHOOSH);
        // Round-stakes announcer copy (GAME_FIDELITY_COUS_ORDEN.md §5) — only the
        // upcoming round 2/3 transitions get a stakes line (round 1 has no prior-round
        // comparison to hype). Mirrors fibbage.js's stakesMessage convention exactly;
        // ScoreboardScene.js already renders this field generically (no scene change).
        const nextMult = ROUND_MULT[state.listIdx - 1] ?? 1;
        const stakesMessage = nextMult === 2
          ? "Ronda 2: el doble de puntos. Couso ya no se libra tan fácil."
          : nextMult === 3
            ? "Última ronda. Triple de puntos. Es ahora o nunca para humillar — o salvar — a Couso."
            : null;
        ctx.toScoreboard({
          partial: true,
          listIdx: state.listIdx,
          total: state.lists.length - 1, // exclude practice from count
          rows: ctx.scoreboard(),
          stakesMessage,
        });
        ctx.after(scoreboardHoldSeconds(totalPlayers), () => startSort(state, ctx));
      } else {
        // Coming off practice: skip scoreboard, go straight to first scored round
        ctx.cue(CUE.WHOOSH);
        startSort(state, ctx);
      }
    } else {
      // All lists done — go to final scoreboard
      ctx.toScoreboard({ rows: ctx.scoreboard() });
    }
  });
}

// ─── Module object ────────────────────────────────────────────────────────────

const quixort = {
  id: GAME.QUIXORT,
  minPlayers: 2,

  init(room, ctx) {
    const state = makeQuixortState();
    this._state = state;

    const bank = ctx.bank();
    if (!bank || !bank.items || bank.items.length === 0) {
      console.error("[quixort] No items in bank!");
      ctx.endGame({});
      return;
    }

    state.lists = pickLists(bank);
    if (!state.lists.length) {
      console.error("[quixort] No lists to play!");
      ctx.endGame({});
      return;
    }

    ctx.cue(CUE.WHOOSH);
    startSort(state, ctx);
  },

  onIntent(player, action, payload, ctx) {
    const state = this._state;
    if (!state) return;

    if (action === ACTION.REORDER && state.subState === "sort") {
      // Accept an array of block ids from the player
      const order = payload.order;
      if (!Array.isArray(order) || order.length === 0) return;

      // Validate: all ids must be known block ids
      const knownIds = new Set(state.blocks.map((b) => b.id));
      const valid = order.length === knownIds.size
        && order.every((id) => knownIds.has(id))
        && new Set(order).size === knownIds.size;
      if (!valid) return;

      // Store latest order (players can re-submit until timer/everyone-in)
      const isFirstSubmit = !state.submissions.has(player.id);
      state.submissions.set(player.id, order);

      if (isFirstSubmit) {
        ctx.cue(CUE.SUBMIT_BLIP);
      }

      // Update TV count (only first-time submissions change the counter)
      const item = state.lists[state.listIdx];
      const title = ctx.resolveTokens(item.title);
      const prompt = ctx.resolveTokens(item.prompt);
      const axis = ctx.resolveTokens(item.axis);
      const resolvedBlocks = state.blocks.map((b) => ({
        id: b.id,
        label: ctx.resolveTokens(b.label),
      }));
      const totalPlayers = ctx.players().length;
      ctx.tv(SCENE.QUIXORT, {
        state: "sort",
        title,
        prompt,
        axis,
        blocks: resolvedBlocks,
        count: state.submissions.size,
        total: totalPlayers,
        practice: !!item.is_practice,
        ...ctx.deadlinePayload(state.sortDeadline),
      });
      ctx.updateWaiting(state.submissions.size, totalPlayers); // live "X/Y listos" on every waiting phone

      // If ALL connected non-spectator players have submitted, advance early.
      // Spectators are gated out of onIntent so they can never submit — counting
      // them in the denominator would hang the sort phase to sortDeadline.
      ctx.maybeAdvanceWhen(state.submissions.size, ctx.expectedSubmitters(), () => {
        ctx.cue(CUE.EVERYONE_IN);
        advanceToReveal(state, ctx);
      });
    }
  },

  tick(dt, ctx) {
    // Timers are driven by ctx.after — no manual tick needed
  },

  onPlayerJoin(player, ctx) {
    const state = this._state;
    if (!state) return;

    if (state.subState === "sort") {
      const item = state.lists[state.listIdx];
      if (!item) return;

      // If already submitted, show wait; otherwise re-push the reorder prompt
      if (state.submissions.has(player.id)) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, {
          message: "¡Ya enviaste tu orden! Espera a los demás…",
        });
      } else {
        const title = ctx.resolveTokens(item.title);
        const prompt = ctx.resolveTokens(item.prompt);
        const axis = ctx.resolveTokens(item.axis);
        const resolvedBlocks = state.blocks.map((b) => ({
          id: b.id,
          label: ctx.resolveTokens(b.label),
        }));
        const remaining = Math.max(0, Math.round((state.sortDeadline - Date.now()) / 1000));
        ctx.promptPlayer(player.id, SCREEN.REORDER, {
          title,
          prompt,
          axis,
          blocks: resolvedBlocks,
          seconds: remaining,
          practice: !!item.is_practice,
          action: ACTION.REORDER,
        });
      }
    } else {
      ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Mira la tele" });
    }
  },

  onPlayerLeave(player, ctx) {
    const state = this._state;
    if (!state) return;

    // If sort phase: dropped player's last order (or none) will score 0.
    // Check if remaining connected players have all submitted → advance early.
    if (state.subState === "sort") {
      // Spectator-excluding (matches the close-early gate); leaver already excluded.
      const totalConnected = ctx.expectedSubmitters();
      if (totalConnected > 0 && state.submissions.size >= totalConnected) {
        advanceToReveal(state, ctx);
      }
    }
  },

  teardown(ctx) {
    this._state = null;
  },
};

export default quixort;
