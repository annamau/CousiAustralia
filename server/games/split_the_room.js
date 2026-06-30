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
//     state:"reveal" → { state, dilemma, si, no, voters, siPct, noPct,
//                        superSplit:bool, author:{id,name}, points, drinkRule? }
//
//   S2C.PROMPT per player:
//     screen:"text_entry"  → author during fill: { prompt, placeholder, maxLen, seconds, action:"submit_fill" }
//     screen:"vote_binary" → voter during vote:  { prompt, yes:"SÍ", no:"NO", seconds, action:"vote" }
//     screen:"wait"        → everyone else in each phase
//
// Scoring formula (CONTRACT.md §6 + RESEARCH_FINDINGS §D):
//   siPct   = round(100 * si / voters)   (voters = si + no; 0 voters → 0 pts, no award)
//   pts     = round(500 * (1 - |50 - siPct| / 50))   (max 500 at perfect 50/50)
//   SUPER SPLIT: evenSplit = Math.abs(si - no) <= (voters % 2 === 0 ? 0 : 1)
//     → if isSuperSplit → award 1000 instead (override pts)
//   Author does NOT vote. Closest-even-split at odd voter counts counts as SUPER SPLIT.
//
// Rounds: one dilemma per player (author rotates), capped at max_rounds from config.

import { GAME, SCREEN, SCENE, CUE, ACTION } from "../../src/shared/protocol.js";

// ─── Pure-function helpers (exported for tests) ───────────────────────────────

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
 * Compute the split score for an author.
 * pts = round(500 * (1 - |50 - siPct| / 50))
 *   where siPct = round(100 * si / voters)
 *
 * Returns 0 when voters === 0 (no one could vote).
 *
 * @param {number} si   - number of SÍ votes
 * @param {number} no   - number of NO votes
 * @returns {number} base score 0–500
 */
export function computeSplitScore(si, no) {
  const voters = si + no;
  if (voters === 0) return 0;
  const siPct = Math.round((100 * si) / voters);
  return Math.round(500 * (1 - Math.abs(50 - siPct) / 50));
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
  // Tier progression: tier 1 first, then 2, then 3 (CONTRACT §6 / bank config)
  const byTier = { 1: [], 2: [], 3: [] };
  for (const item of bank.items) {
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
  return ordered.slice(0, Math.min(count, ordered.length));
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

  const rawTemplate = ctx.resolveTokens(dilemma.dilemma);
  const displayTemplate = templateForDisplay(rawTemplate);
  const dilemmaShort = ctx.resolveTokens(dilemma.dilemma_short || dilemma.dilemma);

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
  const examples = dilemma.blank_examples || [];
  const placeholder = examples.length > 0
    ? examples[Math.floor(Math.random() * examples.length)]
    : "Escribe algo que divida la sala...";

  ctx.promptPlayer(author.id, SCREEN.TEXT_ENTRY, {
    prompt: displayTemplate,
    promptShort: ctx.resolveTokens(dilemmaShort),
    placeholder,
    maxLen,
    seconds: fillSeconds,
    action: "submit_fill",
    hint: dilemma.blank_hint || null,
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
        const fallback = examples.length > 0
          ? examples[Math.floor(Math.random() * examples.length)]
          : "algo terrible";
        state.fill = fallback;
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

  const rawTemplate = ctx.resolveTokens(dilemma.dilemma);
  const completedDilemma = spliceFill(rawTemplate, state.fill || "______");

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

  const siLabel = ctx.resolveTokens(dilemma.si_label || "SÍ");
  const noLabel = ctx.resolveTokens(dilemma.no_label || "NO");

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
  state.subState = "reveal";

  const dilemma = state.dilemmas[state.roundIdx];
  const authorId = state.authorOrder[state.authorIdx % state.authorOrder.length];
  const author = ctx.player(authorId);

  const rawTemplate = ctx.resolveTokens(dilemma.dilemma);
  const completedDilemma = spliceFill(rawTemplate, state.fill || "______");

  // Tally votes
  let si = 0, no = 0;
  for (const [, v] of state.votes) {
    if (v === "si") si++;
    else if (v === "no") no++;
  }
  const voters = si + no;

  // Score
  const basePts = computeSplitScore(si, no);
  const superSplit = isSuperSplit(si, no, voters);
  const superSplitPts = ctx.config.scoring?.super_split_points ?? 1000;
  const points = voters === 0 ? 0 : (superSplit ? superSplitPts : basePts);

  const siPct = voters === 0 ? 50 : Math.round((100 * si) / voters);
  const noPct = 100 - siPct;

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

  // Flag a callback if the fill was strong (super-split or near-super)
  // "near-super" = base points >= 400 (within 10 siPct points of 50/50)
  if (author && voters > 0 && (superSplit || basePts >= 400)) {
    ctx.flagCallback(state.fill || "______", {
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
    points,
    drinkRule: dilemma.drink_rule || null,
  });

  // All players: wait screen during reveal
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira la tele" } }));

  // After hold, go to next round or end
  ctx.after(6, () => {
    state.roundIdx++;
    state.authorIdx++;

    const hasMoreDilemmas = state.roundIdx < state.dilemmas.length;
    const hasMoreAuthors = state.authorIdx < state.authorOrder.length;

    if (hasMoreDilemmas && hasMoreAuthors) {
      ctx.cue(CUE.WHOOSH);
      // Brief scoreboard between rounds
      ctx.toScoreboard({
        partial: true,
        roundIdx: state.roundIdx,
        total: state.dilemmas.length,
        rows: ctx.scoreboard(),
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

const MAX_ROUNDS_DEFAULT = 4; // cap for time; one per player up to this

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
    const maxRounds = Math.min(players.length, MAX_ROUNDS_DEFAULT, bank.items.length);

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
      const rawTemplate = ctx.resolveTokens(dilemma.dilemma);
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
      const rawTemplate = ctx.resolveTokens(dilemma.dilemma);
      const completedDilemma = spliceFill(rawTemplate, state.fill || "______");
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
          const rawTemplate = ctx.resolveTokens(dilemma.dilemma);
          const displayTemplate = templateForDisplay(rawTemplate);
          const examples = dilemma.blank_examples || [];
          const placeholder = examples.length > 0
            ? examples[Math.floor(Math.random() * examples.length)]
            : "Escribe algo que divida la sala...";
          const maxLen = ctx.config.blank_char_limit ?? 80;
          const remaining = Math.max(0, Math.round((state.fillDeadline - Date.now()) / 1000));
          ctx.promptPlayer(player.id, SCREEN.TEXT_ENTRY, {
            prompt: displayTemplate,
            placeholder,
            maxLen,
            seconds: remaining,
            action: "submit_fill",
            hint: dilemma.blank_hint || null,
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
        const rawTemplate = ctx.resolveTokens(dilemma.dilemma);
        const completedDilemma = spliceFill(rawTemplate, state.fill || "______");
        const remaining = Math.max(0, Math.round((state.voteDeadline - Date.now()) / 1000));
        const siLabel = ctx.resolveTokens(dilemma.si_label || "SÍ");
        const noLabel = ctx.resolveTokens(dilemma.no_label || "NO");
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
        const examples = dilemma.blank_examples || [];
        state.fill = examples.length > 0
          ? examples[Math.floor(Math.random() * examples.length)]
          : "algo terrible";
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
