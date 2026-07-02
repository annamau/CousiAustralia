// server/games/split_the_room.js
// Split the Room module: author fills a {{BLANK}} dilemma → everyone else votes SÍ/NO
// → needle swings to the split → score by closeness to 50/50.
// Sub-states: "fill" → "vote" → "reveal" → (next author or end)
//
// Wire shapes emitted:
//
//   S2C.TV "split_the_room" payload:
//     state:"fill"   → { state, author:{id,name}, dilemmaTemplate, count, total, seconds }
//     state:"vote"   → { state, dilemma, count, total, seconds }
//     state:"reveal" → { state, dilemma, si, no, voters, siPct, noPct, superSplit:bool,
//                        author:{id,name}, points, roundPts, timeBonus, cumulativeScore,
//                        drinkRule?, isFinal:bool }
//
//   S2C.PROMPT per player:
//     screen:"text_entry"  → author during fill: { prompt, placeholder, maxLen, seconds, action:"submit_fill" }
//     screen:"vote_binary" → voter during vote:  { prompt, yes:"SÍ", no:"NO", seconds, action:"vote" }
//     screen:"wait"        → everyone else in each phase
//
// Scoring formula (CONTRACT.md §6 + RESEARCH_FINDINGS §D):
//   siPct    = round(100 * si / voters)   (voters = si + no; 0 voters → 0 pts, no award)
//   Only splits inside score_window_pct points of 50/50 score. Within that
//   window: roundPts = round(base * (1 - |50 - siPct| / score_window_pct)).
//   This keeps landslides at 0 instead of rewarding "not quite unanimous" rooms.
//   SUPER SPLIT: evenSplit = Math.abs(si - no) <= (voters % 2 === 0 ? 0 : 1)
//     → if isSuperSplit → roundPts becomes 1000 instead (override base)
//   TIME BONUS (standard rounds only, never the final round, never on a Super Split):
//     0..time_bonus_max, only if roundPts > 0, scaled linearly by how much of
//     the vote window was left when the room finished voting (see computeTimeBonus).
//     points = roundPts + timeBonus.
//   Author does NOT vote. Closest-even-split at odd voter counts counts as SUPER SPLIT.
//
// Rounds: FIXED at 3 regardless of player count (2 standard + 1 final), matching the
// real game's envelope (research: Party Pack 5, 2018 — round count scales with player
// count in the tiers 3-5p=3 rounds / 6+p=2 rounds, not 1-per-player; we pick the
// simpler "always 3" tier rather than replicating the player-count branching). The
// final round is structurally different (announcer copy), NOT worth more points —
// there is no round-to-round score multiplier in the real game.

import { GAME, SCREEN, SCENE, CUE, ACTION } from "../../src/shared/protocol.js";
import { filterUnused, markUsed } from "../contentHistory.js";

// ─── Pure-function helpers (exported for tests) ───────────────────────────────

const DEFAULT_BASE_POINTS = 500;
const DEFAULT_SCORE_WINDOW_PCT = 20;
const DEFAULT_FILL_FALLBACK = "algo que dividiría la sala";
const LOCAL_SENTINEL = "\u0001";

const TOKEN_FALLBACKS = {
  PABLO: "Pablo",
  APODO: "Pablo",
  APODO_2: "Pablo",
  CIUDAD: "su ciudad",
  EQUIPO: "su equipo",
  PABLO_EX: "su ex",
  PABLO_EX_2: "otra ex",
  PABLO_EX_3: "otra ex",
  LIGUE_RANDOM: "un ligue random",
  CITA_DESASTRE: "una cita desastrosa",
  TRABAJO: "su antiguo curro",
  TRABAJO_2: "otro curro",
  TRABAJO_SOÑADO: "su trabajo soñado",
  BORRACHERA: "aquella borrachera",
  VOMITO_LUGAR: "un sitio terrible",
  DESPERTAR: "un despertar lamentable",
  DECISION_TONTA: "aquella decisión tonta",
  DECISION_TONTA_2: "otra decisión tonta",
  COMPRA_ABSURDA: "una compra absurda",
  TATUAJE: "un tatuaje dudoso",
  MOMENTO_CRINGE: "un momento cringe",
  MENTIRA: "una mentira suya",
  VICIO: "su vicio favorito",
  VICIO_2: "otro vicio",
  MANIA: "una manía suya",
  COMIDA_GUARRA: "una comida imposible",
  APP_MOVIL: "una app",
  TACAÑO: "su lado tacaño",
  RAZON_AUSTRALIA: "la versión oficial de Australia",
  RAZON_FALSA_AUS: "la verdadera razón de Australia",
  CIUDAD_AUS: "Australia",
  CURRO_AUS: "un curro en Australia",
  PLAN_AUS: "su plan australiano",
  TIEMPO_AUS: "un tiempo sospechoso",
  FRASE_PABLO: "su frase de siempre",
  FRASE_PABLO_2: "otra frase de Pablo",
  FRASE_LIGAR: "su frase para ligar",
  AMIGO: "un amigo",
  AMIGO_PAGANO: "un amigo pagano",
  AMIGO_MALA_INFLUENCIA: "su mala influencia",
};

/**
 * Splice the author's fill text into a dilemma template.
 * Replaces the first {{BLANK}} with the fill text (trimmed).
 * Falls back to the template unchanged if no {{BLANK}} present.
 *
 * @param {string} template  - dilemma string with exactly one {{BLANK}}
 * @param {string} fill      - what the author typed
 * @returns {string}
 */
export function spliceFill(template, fill) {
  if (!template) return "";
  const safe = String(fill || "").trim() || "______";
  return String(template).replace("{{BLANK}}", safe);
}

/**
 * Compute the split score for an author. Landslides score 0. A response must
 * land inside maxDistancePct points from 50/50, then scales up as it approaches
 * the center.
 *
 * Returns 0 when voters === 0 (no one could vote).
 *
 * @param {number} si   - number of SÍ votes
 * @param {number} no   - number of NO votes
 * @param {{basePoints?: number, maxDistancePct?: number}} opts
 * @returns {number} base score 0..basePoints
 */
export function computeSplitScore(si, no, opts = {}) {
  const voters = si + no;
  if (voters === 0) return 0;
  const basePoints = opts.basePoints ?? DEFAULT_BASE_POINTS;
  const maxDistancePct = opts.maxDistancePct ?? DEFAULT_SCORE_WINDOW_PCT;
  if (!(basePoints > 0) || !(maxDistancePct > 0)) return 0;
  const siPct = Math.round((100 * si) / voters);
  const distance = Math.abs(50 - siPct);
  if (distance >= maxDistancePct) return 0;
  return Math.round(basePoints * (1 - distance / maxDistancePct));
}

/**
 * Determine whether a split qualifies as a SUPER SPLIT.
 * Rule (CONTRACT §6 + RESEARCH_FINDINGS §D):
 *   Author does NOT vote → define "super" as the closest-even-split by voter COUNT.
 *   evenSplit = |si - no| ≤ (voters % 2 === 0 ? 0 : 1)
 *   i.e.: even number of voters → must be exact tie (e.g. 3/3).
 *         odd  number of voters → off-by-one is also super (e.g. 2/1 of 3).
 *
 * @param {number} si
 * @param {number} no
 * @param {number} voters  - si + no (provided explicitly for clarity)
 * @returns {boolean}
 */
export function isSuperSplit(si, no, voters) {
  if (voters === 0) return false;
  const diff = Math.abs(si - no);
  const allowedDiff = voters % 2 === 0 ? 0 : 1;
  return diff <= allowedDiff;
}

/**
 * Time Bonus (real-rule-fidelity gap, standard rounds only — never in the final
 * round, see startFill's isLastRound gate): faster full-room consensus = more
 * points, scaled LINEARLY from `max` (instant vote) down to 0 (right at the
 * deadline or later). Caller passes the wall-clock gap directly so this stays a
 * pure function: `remainingMs = deadlineMs - closedAtMs`, clamped here.
 *
 * @param {number} remainingMs  - ms left on the clock when the room finished voting
 *                                 (deadlineMs - closedAtMs; negative/0 → no bonus)
 * @param {number} windowMs     - the full vote window in ms (e.g. vote_seconds*1000)
 * @param {number} max          - point value at remainingMs === windowMs (instant)
 * @returns {number} bonus 0..max
 */
export function computeTimeBonus(remainingMs, windowMs, max) {
  if (!(windowMs > 0) || !(max > 0)) return 0;
  const clamped = Math.max(0, Math.min(windowMs, remainingMs));
  return Math.round(max * (clamped / windowMs));
}

// ─── Module state factory ─────────────────────────────────────────────────────

function makeSplitState() {
  return {
    subState: "idle",
    dilemmas: [],       // shuffled dilemma items for this game
    roundIdx: 0,        // which dilemma we are on (= which author turn)
    authorOrder: [],    // array of player ids in rotation order
    authorIdx: 0,       // index into authorOrder for the current turn
    // per-round ephemeral:
    fill: null,         // string: what the author wrote (or fallback)
    votes: new Map(),   // playerId → "si" | "no"  (insertion order = arrival order)
    fillDeadline: 0,
    voteDeadline: 0,
  };
}

function pickDilemmas(bank, count) {
  // Cross-game/cross-night exclusion BEFORE tier-bucketing, so the tier 1→2→3
  // progression below is completely unaffected — it just runs over a smaller
  // (or, once exhausted, freshly-reset-to-full) candidate pool.
  const candidates = filterUnused(GAME.SPLIT, "dilemmas", bank.items, count);

  // Tier progression: tier 1 first, then 2, then 3 (CONTRACT §6 / bank config)
  const byTier = { 1: [], 2: [], 3: [] };
  for (const item of candidates) {
    const t = item.tier ?? 1;
    (byTier[t] || byTier[1]).push(item);
  }

  // Shuffle each tier
  for (const tier of [1, 2, 3]) {
    const arr = byTier[tier];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }

  // Interleave: take from tier 1 first, then 2, then 3
  const ordered = [...byTier[1], ...byTier[2], ...byTier[3]];
  const picked = ordered.slice(0, Math.min(count, ordered.length));
  markUsed(GAME.SPLIT, "dilemmas", picked.map((it) => it.id));
  return picked;
}

function buildAuthorOrder(players) {
  // Simple random rotation; could be Sattolo but round-robin is fine here
  const arr = players.map((p) => p.id);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ─── Display helpers ──────────────────────────────────────────────────────────

/** Format the dilemma template for display: {{BLANK}} → "______" */
function templateForDisplay(raw) {
  return raw.replace("{{BLANK}}", "______");
}

function tokenFallback(key) {
  return TOKEN_FALLBACKS[key] || "algo de Pablo";
}

function hideUnresolvedSingleTokens(str) {
  if (typeof str !== "string" || str.indexOf("{") === -1) return str;
  const stash = [];
  let s = str.replace(/\{\{[^}]+\}\}/g, (m) => LOCAL_SENTINEL + (stash.push(m) - 1) + LOCAL_SENTINEL);
  s = s.replace(/\{([A-Z0-9_ÑÁÉÍÓÚ]+)\}/g, (_, key) => tokenFallback(key));
  return s.replace(new RegExp(LOCAL_SENTINEL + "(\\d+)" + LOCAL_SENTINEL, "g"), (_, i) => stash[Number(i)]);
}

function resolveLiveTemplate(ctx, value) {
  return hideUnresolvedSingleTokens(ctx.resolveTokens(String(value || "")));
}

function resolveLiveText(ctx, value) {
  return templateForDisplay(resolveLiveTemplate(ctx, value)).replace(/\s+/g, " ").trim();
}

function pickCleanExample(ctx, examples, fallback = DEFAULT_FILL_FALLBACK) {
  const cleaned = (Array.isArray(examples) ? examples : [])
    .map((example) => resolveLiveText(ctx, example))
    .filter(Boolean);
  if (cleaned.length === 0) return fallback;
  return cleaned[Math.floor(Math.random() * cleaned.length)];
}

function fallbackFill(ctx, dilemma) {
  return pickCleanExample(ctx, dilemma?.blank_examples, DEFAULT_FILL_FALLBACK);
}

function runtimeFill(state, ctx, dilemma) {
  const text = String(state.fill || "").trim();
  return text || fallbackFill(ctx, dilemma);
}

// ─── Sub-state: FILL ──────────────────────────────────────────────────────────

function startFill(state, ctx) {
  state.subState = "fill";
  state.fill = null;
  state.votes.clear();

  const dilemma = state.dilemmas[state.roundIdx];
  const authorId = state.authorOrder[state.authorIdx % state.authorOrder.length];
  const author = ctx.player(authorId);

  if (!author) {
    // Author not connected — skip to next
    skipAuthor(state, ctx);
    return;
  }

  const fillSeconds = ctx.config.fill_seconds ?? ctx.config.write_seconds ?? 60;
  const maxLen = ctx.config.blank_char_limit ?? 80;
  state.fillDeadline = Date.now() + fillSeconds * 1000;

  const rawTemplate = resolveLiveTemplate(ctx, dilemma.dilemma);
  const displayTemplate = templateForDisplay(rawTemplate);
  const dilemmaShort = resolveLiveText(ctx, dilemma.dilemma_short || dilemma.dilemma);

  const totalPlayers = ctx.players().length;

  ctx.setSubState("fill");
  ctx.cue(CUE.WHOOSH);

  // TV: show fill state (everyone sees who the author is)
  ctx.tv(SCENE.SPLIT, {
    state: "fill",
    author: { id: author.id, name: author.name },
    dilemmaTemplate: displayTemplate,
    count: 0,
    total: 1, // only author fills
    ...ctx.deadlinePayload(state.fillDeadline),
  });

  // Author: text_entry prompt with examples from the bank as placeholder
  const placeholder = pickCleanExample(ctx, dilemma.blank_examples, "Escribe algo que divida la sala...");

  ctx.promptPlayer(author.id, SCREEN.TEXT_ENTRY, {
    prompt: displayTemplate,
    promptShort: dilemmaShort,
    placeholder,
    maxLen,
    seconds: fillSeconds,
    action: "submit_fill",
    hint: dilemma.blank_hint ? resolveLiveText(ctx, dilemma.blank_hint) : null,
  });

  // Everyone else: wait screen
  for (const p of ctx.players()) {
    if (p.id !== author.id) {
      ctx.promptPlayer(p.id, SCREEN.WAIT, {
        message: `${author.name} está completando un dilema…`,
      });
    }
  }

  // Timer
  ctx.after(fillSeconds, () => {
    if (state.subState === "fill") {
      // Auto-fill from examples if author didn't submit
      if (state.fill === null) {
        state.fill = fallbackFill(ctx, dilemma);
      }
      advanceToVote(state, ctx);
    }
  });
}

function skipAuthor(state, ctx) {
  // Move to next author index; if all authors tried and none connected, end the game
  state.authorIdx++;
  const total = state.authorOrder.length;
  if (state.authorIdx >= total) {
    ctx.endGame({ rows: ctx.scoreboard() });
    return;
  }
  startFill(state, ctx);
}

// ─── Sub-state: VOTE ──────────────────────────────────────────────────────────

function advanceToVote(state, ctx) {
  state.subState = "vote";
  state.votes.clear();

  const dilemma = state.dilemmas[state.roundIdx];
  const authorId = state.authorOrder[state.authorIdx % state.authorOrder.length];
  const author = ctx.player(authorId);

  const rawTemplate = resolveLiveTemplate(ctx, dilemma.dilemma);
  const completedDilemma = spliceFill(rawTemplate, runtimeFill(state, ctx, dilemma));

  const voteSeconds = ctx.config.vote_seconds ?? 30;
  state.voteDeadline = Date.now() + voteSeconds * 1000;

  const votersAll = ctx.players().filter((p) => p.id !== authorId);
  const total = votersAll.length;

  ctx.setSubState("vote");
  ctx.cue(CUE.DRUMROLL);

  // TV: show completed dilemma
  ctx.tv(SCENE.SPLIT, {
    state: "vote",
    dilemma: completedDilemma,
    count: 0,
    total,
    ...ctx.deadlinePayload(state.voteDeadline),
  });

  // Author: wait screen
  if (author) {
    ctx.promptPlayer(author.id, SCREEN.WAIT, {
      message: "¡A ver cómo divides la sala!",
    });
  }

  const siLabel = resolveLiveText(ctx, dilemma.si_label || "SÍ");
  const noLabel = resolveLiveText(ctx, dilemma.no_label || "NO");

  // Voters: binary vote prompt
  for (const p of votersAll) {
    ctx.promptPlayer(p.id, SCREEN.VOTE_BINARY, {
      prompt: completedDilemma,
      yes: siLabel,
      no: noLabel,
      seconds: voteSeconds,
      action: "vote",
    });
  }

  // Timer
  ctx.after(voteSeconds, () => {
    if (state.subState === "vote") advanceToReveal(state, ctx);
  });
}

// ─── Sub-state: REVEAL ───────────────────────────────────────────────────────

function advanceToReveal(state, ctx) {
  // Captured FIRST: the moment voting actually closed, whether by the everyone-voted
  // early-close (onIntent's maybeAdvanceWhen) or the ctx.after(voteSeconds) timeout —
  // both call this function synchronously at the instant voting ends, so "now" here
  // IS the close timestamp. Feeds the Time Bonus below.
  const closedAt = Date.now();
  state.subState = "reveal";

  const dilemma = state.dilemmas[state.roundIdx];
  const authorId = state.authorOrder[state.authorIdx % state.authorOrder.length];
  const author = ctx.player(authorId);
  const isLastRound = state.roundIdx === state.dilemmas.length - 1;

  const rawTemplate = resolveLiveTemplate(ctx, dilemma.dilemma);
  const completedDilemma = spliceFill(rawTemplate, runtimeFill(state, ctx, dilemma));

  // Tally votes
  let si = 0, no = 0;
  for (const [, v] of state.votes) {
    if (v === "si") si++;
    else if (v === "no") no++;
  }
  const voters = si + no;

  const siPct = voters === 0 ? 50 : Math.round((100 * si) / voters);
  const noPct = 100 - siPct;

  // Score
  const scoring = ctx.config.scoring || {};
  const basePoints = scoring.base_points ?? DEFAULT_BASE_POINTS;
  const scoreWindowPct = scoring.score_window_pct ?? DEFAULT_SCORE_WINDOW_PCT;
  const basePts = computeSplitScore(si, no, { basePoints, maxDistancePct: scoreWindowPct });
  const superSplit = isSuperSplit(si, no, voters);
  const superSplitPts = scoring.super_split_points ?? 1000;
  const roundPts = voters === 0 ? 0 : (superSplit ? superSplitPts : basePts);

  // Time Bonus (§4): standard rounds only, never the final round (real-game fidelity —
  // the final round drops the Time Bonus entirely, see startFill's stakesMessage), and
  // never on a 0-point split, and never on a Super Split (already capped at the flat
  // super_split_points bonus — adding a second bonus on top would make the number
  // inconsistent run-to-run).
  const voteWindowMs = (ctx.config.vote_seconds ?? 30) * 1000;
  const remainingMs = state.voteDeadline - closedAt;
  const timeBonusMax = scoring.time_bonus_max ?? 200;
  const timeBonus = (voters > 0 && roundPts > 0 && !isLastRound && !superSplit)
    ? computeTimeBonus(remainingMs, voteWindowMs, timeBonusMax)
    : 0;

  const points = roundPts + timeBonus;

  // Award score to author
  if (author && points > 0) {
    ctx.addScore(author.id, points);
  }

  // ── AWARD stats (ceremony) ──────────────────────────────────────────────────
  // For the SCENARIO AUTHOR: splitDistance = how close to a perfect 50/50 split they got
  // (kept as the MIN across the night → "El Más Divisivo"); landslidePct = how one-sided
  // the room went (kept as MAX → "Capitán Obvio"). Only meaningful when people voted.
  if (author && voters > 0) {
    ctx.recordStat?.(author.id, "splitDistance", Math.abs(siPct - 50), "min");
    ctx.recordStat?.(author.id, "landslidePct", Math.max(siPct, noPct), "max");
  }

  // Cues
  if (superSplit && voters > 0) {
    ctx.cue(CUE.WIN_FANFARE);
  } else if (voters > 0) {
    ctx.cue(CUE.REVEAL_STING);
  } else {
    ctx.cue(CUE.REVEAL_STING);
  }

  // Flag a callback if the fill was strong (super-split or near-super).
  const callbackMaxDistancePct = scoring.callback_max_distance_pct ?? 10;
  if (author && voters > 0 && (superSplit || Math.abs(siPct - 50) <= callbackMaxDistancePct)) {
    ctx.flagCallback(runtimeFill(state, ctx, dilemma), {
      game: GAME.SPLIT,
      pivot: superSplit ? "super_split" : "near_split",
      dilemmaId: dilemma.id,
    });
  }

  ctx.setSubState("reveal");
  ctx.tv(SCENE.SPLIT, {
    state: "reveal",
    dilemma: completedDilemma,
    si,
    no,
    voters,
    siPct,
    noPct,
    superSplit,
    author: author ? { id: author.id, name: author.name } : { id: authorId, name: "?" },
    // points = THIS round's total delta (roundPts + timeBonus); the only score the
    // author earns this reveal, so it IS the per-round point display §6 asks for —
    // roundPts/timeBonus are broken out alongside it so the TV can show the breakdown
    // ("+75 +45 bonus" instead of just a flat "+120") without re-deriving anything.
    points,
    roundPts,
    timeBonus,
    cumulativeScore: author ? (ctx.scoreboard().find((r) => r.id === author.id)?.score ?? null) : null,
    drinkRule: dilemma.drink_rule || null,
    isFinal: isLastRound, // last dilemma in the game: SplitScene swaps to the "cierre" ambience (§9)
  });

  // All players: wait screen during reveal
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira la tele" } }));

  // After hold, go to next round or end
  ctx.after(6, () => {
    state.roundIdx++;
    state.authorIdx++;

    // dilemmas.length (now a FIXED 3, independent of player count — see MAX_ROUNDS_DEFAULT)
    // is the ONLY thing that should stop the loop. authorIdx already wraps via modulo
    // everywhere it's used to pick an author (e.g. line ~177), so with fewer players than
    // rounds someone correctly authors twice — there is no "ran out of authors" condition
    // to guard here. A stale `authorIdx < authorOrder.length` check used to sit alongside
    // this (harmless back when rounds == authorOrder.length by design), but after the fixed-
    // round-count fix it silently truncated any game with fewer than 3 players to 2 rounds.
    const hasMoreDilemmas = state.roundIdx < state.dilemmas.length;

    if (hasMoreDilemmas) {
      ctx.cue(CUE.WHOOSH);
      // Round-stakes announcer copy: only the shift into the FINAL round gets a banner.
      // No score-escalation multiplier exists in this game (research: confirmed false for
      // real Split the Room) — the copy announces the FORMAT shift instead (no Time Bonus
      // — see the gate in advanceToReveal — and a higher-stakes tier-3 dilemma), not
      // bigger numbers.
      const isLastRound = state.roundIdx === state.dilemmas.length - 1;
      const stakesMessage = isLastRound
        ? "ÚLTIMA RONDA — el dilema definitivo. Sin bonus de velocidad esta vez. Esto va en serio, Couso."
        : null;
      // Brief scoreboard between rounds
      ctx.toScoreboard({
        partial: true,
        roundIdx: state.roundIdx,
        total: state.dilemmas.length,
        rows: ctx.scoreboard(),
        stakesMessage,
      });
      ctx.after(5, () => {
        startFill(state, ctx);
      });
    } else {
      ctx.endGame({ rows: ctx.scoreboard() });
    }
  });
}

// ─── Module object ────────────────────────────────────────────────────────────

const MAX_ROUNDS_DEFAULT = 3; // fixed: 2 standard rounds + 1 final round, regardless of player count

const splitTheRoom = {
  id: GAME.SPLIT,
  minPlayers: 2,

  init(room, ctx) {
    const state = makeSplitState();
    this._state = state;

    const bank = ctx.bank();
    if (!bank || !bank.items || bank.items.length === 0) {
      console.error("[split_the_room] No dilemmas in bank!");
      ctx.endGame({});
      return;
    }

    const players = ctx.players();
    const maxRounds = Math.min(MAX_ROUNDS_DEFAULT, bank.items.length);

    state.dilemmas = pickDilemmas(bank, maxRounds);
    state.authorOrder = buildAuthorOrder(players);

    ctx.cue(CUE.WHOOSH);
    startFill(state, ctx);
  },

  onIntent(player, action, payload, ctx) {
    const state = this._state;
    if (!state) return;

    if (action === "submit_fill" && state.subState === "fill") {
      // Only the current author may submit
      const authorId = state.authorOrder[state.authorIdx % state.authorOrder.length];
      if (player.id !== authorId) return;
      // Already filled?
      if (state.fill !== null) return;

      const dilemma = state.dilemmas[state.roundIdx];
      const maxLen = ctx.config.blank_char_limit ?? 80;
      const text = String(payload.text || "").trim().slice(0, maxLen);
      if (!text) return;

      state.fill = text;
      ctx.cue(CUE.SUBMIT_BLIP);

      // Push wait to the author
      ctx.promptPlayer(player.id, SCREEN.WAIT, {
        message: "¡Listo! Ahora que voten los demás…",
      });

      // Update TV to show author submitted (count 1)
      const rawTemplate = resolveLiveTemplate(ctx, dilemma.dilemma);
      const displayTemplate = templateForDisplay(rawTemplate);
      ctx.tv(SCENE.SPLIT, {
        state: "fill",
        author: { id: player.id, name: player.name },
        dilemmaTemplate: displayTemplate,
        count: 1,
        total: 1,
        ...ctx.deadlinePayload(state.fillDeadline),
      });
      ctx.updateWaiting(1, 1); // live "X/Y listos" on every waiting phone

      ctx.cue(CUE.EVERYONE_IN);
      advanceToVote(state, ctx);
      return;
    }

    if (action === "vote" && state.subState === "vote") {
      // Author cannot vote
      const authorId = state.authorOrder[state.authorIdx % state.authorOrder.length];
      if (player.id === authorId) return;
      // Already voted?
      if (state.votes.has(player.id)) return;

      // Normalize: accept "si"/"SI"/"sí"/"SÍ" → "si", "no"/"NO" → "no"
      const raw = String(payload.vote || payload.choice || "").toLowerCase().trim();
      const normalized = (raw === "si" || raw === "sí" || raw === "yes" || raw === "s") ? "si"
        : (raw === "no" || raw === "n") ? "no"
        : null;
      if (!normalized) return;

      state.votes.set(player.id, normalized);
      ctx.cue(CUE.VOTE_TICK);

      // Send player a wait screen
      ctx.promptPlayer(player.id, SCREEN.WAIT, {
        message: "¡Voto registrado! Esperando al resto…",
      });

      // Update TV count
      const dilemma = state.dilemmas[state.roundIdx];
      const rawTemplate = resolveLiveTemplate(ctx, dilemma.dilemma);
      const completedDilemma = spliceFill(rawTemplate, runtimeFill(state, ctx, dilemma));
      // Eligible voters exclude the author AND spectators (spectators are gated
      // out of onIntent and can never vote — counting them would hang the phase).
      const votersAll = ctx.players().filter((p) => !p.spectator && p.id !== authorId);
      ctx.tv(SCENE.SPLIT, {
        state: "vote",
        dilemma: completedDilemma,
        count: state.votes.size,
        total: votersAll.length,
        ...ctx.deadlinePayload(state.voteDeadline),
      });
      ctx.updateWaiting(state.votes.size, votersAll.length); // live "X/Y listos" on every waiting phone

      // Advance early if all eligible voters have voted
      ctx.maybeAdvanceWhen(state.votes.size, votersAll.length, () => {
        ctx.cue(CUE.EVERYONE_IN);
        advanceToReveal(state, ctx);
      });
    }
  },

  tick(dt, ctx) {
    // Timers driven by ctx.after — no manual tick needed
  },

  onPlayerJoin(player, ctx) {
    const state = this._state;
    if (!state) return;

    const authorId = state.subState !== "idle"
      ? (state.authorOrder[state.authorIdx % state.authorOrder.length] || null)
      : null;

    if (state.subState === "fill") {
      if (player.id === authorId) {
        if (state.fill !== null) {
          ctx.promptPlayer(player.id, SCREEN.WAIT, {
            message: "¡Ya enviaste tu relleno! Esperando a los demás…",
          });
        } else {
          const dilemma = state.dilemmas[state.roundIdx];
          const rawTemplate = resolveLiveTemplate(ctx, dilemma.dilemma);
          const displayTemplate = templateForDisplay(rawTemplate);
          const placeholder = pickCleanExample(ctx, dilemma.blank_examples, "Escribe algo que divida la sala...");
          const maxLen = ctx.config.blank_char_limit ?? 80;
          const remaining = Math.max(0, Math.round((state.fillDeadline - Date.now()) / 1000));
          ctx.promptPlayer(player.id, SCREEN.TEXT_ENTRY, {
            prompt: displayTemplate,
            promptShort: resolveLiveText(ctx, dilemma.dilemma_short || dilemma.dilemma),
            placeholder,
            maxLen,
            seconds: remaining,
            action: "submit_fill",
            hint: dilemma.blank_hint ? resolveLiveText(ctx, dilemma.blank_hint) : null,
          });
        }
      } else {
        const author = authorId ? ctx.player(authorId) : null;
        ctx.promptPlayer(player.id, SCREEN.WAIT, {
          message: author
            ? `${author.name} está completando un dilema…`
            : "Esperando al autor…",
        });
      }
    } else if (state.subState === "vote") {
      if (player.id === authorId) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, {
          message: "¡A ver cómo divides la sala!",
        });
      } else if (state.votes.has(player.id)) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, {
          message: "¡Voto registrado! Esperando al resto…",
        });
      } else {
        const dilemma = state.dilemmas[state.roundIdx];
        const rawTemplate = resolveLiveTemplate(ctx, dilemma.dilemma);
        const completedDilemma = spliceFill(rawTemplate, runtimeFill(state, ctx, dilemma));
        const remaining = Math.max(0, Math.round((state.voteDeadline - Date.now()) / 1000));
        const siLabel = resolveLiveText(ctx, dilemma.si_label || "SÍ");
        const noLabel = resolveLiveText(ctx, dilemma.no_label || "NO");
        ctx.promptPlayer(player.id, SCREEN.VOTE_BINARY, {
          prompt: completedDilemma,
          yes: siLabel,
          no: noLabel,
          seconds: remaining,
          action: "vote",
        });
      }
    } else {
      ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Mira la tele" });
    }
  },

  onPlayerLeave(player, ctx) {
    const state = this._state;
    if (!state) return;

    if (state.subState === "vote") {
      // Dropped player's vote slot is empty — check if remaining eligible voters all
      // voted. Mirror the onIntent gate: exclude the author AND spectators so the
      // re-check and close-early agree (leaver already excluded from ctx.players()).
      const authorId = state.authorOrder[state.authorIdx % state.authorOrder.length];
      const votersAll = ctx.players().filter((p) => !p.spectator && p.id !== authorId);
      if (votersAll.length > 0 && state.votes.size >= votersAll.length) {
        advanceToReveal(state, ctx);
      }
    }

    if (state.subState === "fill") {
      // If the author disconnects during fill, auto-fill from examples
      const authorId = state.authorOrder[state.authorIdx % state.authorOrder.length];
      if (player.id === authorId && state.fill === null) {
        const dilemma = state.dilemmas[state.roundIdx];
        state.fill = fallbackFill(ctx, dilemma);
        // Advance to vote immediately
        advanceToVote(state, ctx);
      }
    }
  },

  teardown(ctx) {
    this._state = null;
  },
};

export default splitTheRoom;
