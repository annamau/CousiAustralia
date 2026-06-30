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
//              +250 perfect-list bonus. Then next list or ctx.toScoreboard().
//
// Wire shapes emitted:
//
//   S2C.TV "quixort" payload:
//     state:"sort"   → { state, title, prompt, axis, blocks:[{id,label}],
//                        count, total, practice:bool, seconds }
//     state:"reveal" → { state, title, correctOrder:[{id,label}],
//                        perScore:[{playerId,name,correct,points,perfect}],
//                        practice:bool }
//
//   S2C.PROMPT SCREEN.REORDER per player:
//     { title, prompt, axis, blocks:[{id,label}], seconds, practice:bool,
//       action:ACTION.REORDER }
//
// Scoring:
//   +100 per block in EXACTLY the correct position.
//   +250 bonus if the entire list is perfect (all blocks correct).
//   Practice round: NO scoring.
//
// Block-id scheme:
//   Each block in a list item is assigned id "b0", "b1", ... "b(n-1)"
//   where the index maps to the position in item.items[] (the raw text array).
//   The CORRECT sequence of ids is: item.correct_order.map(idx => "b"+idx).
//   Blocks are SHUFFLED for display via deterministicShuffle (seeded by item.id).
//   The phone returns order:[...blockIds] which is compared position-by-position
//   against the correct sequence.

import { GAME, SCREEN, SCENE, CUE, ACTION } from "../../src/shared/protocol.js";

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
 * @returns {{ correct: number, points: number, perfect: boolean }}
 */
export function scoreOrder(submittedIds, correctIds) {
  if (!submittedIds || !correctIds) return { correct: 0, points: 0, perfect: false };
  const len = correctIds.length;
  // Must be same length for a valid comparison; mismatched length = 0
  if (submittedIds.length !== len) return { correct: 0, points: 0, perfect: false };

  let correct = 0;
  for (let i = 0; i < len; i++) {
    if (submittedIds[i] === correctIds[i]) correct++;
  }
  const perfect = correct === len;
  const points = correct * 100 + (perfect ? 250 : 0);
  return { correct, points, perfect };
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
  const scored = bank.items.filter((i) => !i.is_practice);

  // Shuffle scored items (non-deterministic; random per game run is fine)
  for (let i = scored.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [scored[i], scored[j]] = [scored[j], scored[i]];
  }

  const pickedScored = scored.slice(0, SCORED_LISTS);
  return practice ? [practice, ...pickedScored] : pickedScored;
}

// ─── Sub-state: SORT ─────────────────────────────────────────────────────────

function startSort(state, ctx) {
  state.subState = "sort";
  state.submissions.clear();

  const item = state.lists[state.listIdx];
  const isPractice = !!item.is_practice;
  const sortSeconds = isPractice
    ? (ctx.config.practice_seconds ?? 30)
    : (ctx.config.sort_seconds ?? 45);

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

  const totalPlayers = ctx.players().length;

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

  const title = ctx.resolveTokens(item.title);

  // Build correct-order display list (with resolved labels)
  const correctOrder = state.correctIds.map((blockId) => {
    // blockId is "b"+idx into item.items[]
    const idx = parseInt(blockId.slice(1), 10);
    const rawLabel = item.items[idx] ?? blockId;
    return { id: blockId, label: ctx.resolveTokens(rawLabel) };
  });

  // Score each player
  const perScore = [];
  for (const p of ctx.allPlayers()) {
    const submitted = state.submissions.get(p.id) || [];
    const { correct, points, perfect } = submitted.length
      ? scoreOrder(submitted, state.correctIds)
      : { correct: 0, points: 0, perfect: false };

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
      points: isPractice ? 0 : points,
      perfect: !isPractice && perfect,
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
    perScore,
    practice: isPractice,
  });

  // All players: wait screen during reveal
  ctx.promptAll(() => ({
    screen: SCREEN.WAIT,
    data: { message: "Mira la tele" },
  }));

  // Hold for drumroll/reveal, then advance
  ctx.after(6, () => {
    state.listIdx++;
    const hasMore = state.listIdx < state.lists.length;

    if (hasMore) {
      // Brief partial scoreboard between rounds (skip between practice → first scored)
      const prevWasPractice = !!state.lists[state.listIdx - 1].is_practice;
      if (!prevWasPractice) {
        ctx.cue(CUE.WHOOSH);
        ctx.toScoreboard({
          partial: true,
          listIdx: state.listIdx,
          total: state.lists.length - 1, // exclude practice from count
          rows: ctx.scoreboard(),
        });
        ctx.after(5, () => startSort(state, ctx));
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
      const valid = order.every((id) => knownIds.has(id));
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
