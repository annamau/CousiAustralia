// server/games/fibbage.js
// Fibbage module: write lies → vote → reveal → score.
// Sub-states: "write" → "vote" → "reveal" → (loop or end)
//
// Wire shapes emitted:
//
//   S2C.TV "fibbage" payload:
//     state:"write"  → { state, prompt, promptShort, count, total, seconds }
//     state:"vote"   → { state, question, options:[{id,label}], count, seconds }
//     state:"reveal" → { state, reveals:[{id,label,authors,voters,isTrue,isDecoy,isTrapa}], winner? }
//
//   S2C.PROMPT per player:
//     screen:"text_entry"  → { prompt, placeholder, maxLen, seconds, action:"submit_lie" }
//     screen:"vote"        → { prompt:promptShort, options:[{id,label,disabled?}], seconds, action:"vote" }
//     screen:"wait"        → { message }   (during reveal; or after they already voted)
//
// Scoring formula:
//   FOOL: 500 × <number of votes that fell on your lie>
//   TRUTH: 1000 base + speed bonus
//     Speed bonus: winner-takes-scaling.
//       votes are cast in sequence; each truth-voter gets a bonus that scales
//       linearly from truth_speed_bonus_max (500) down to 0.
//       bonus = floor( max * (1 - (rank-1) / totalPlayers) )
//       where rank is 1-based order of truth-picks (ties in the same tick: same rank).
//
// Dup-lie merge: normalize (lower, strip accents/punct, collapse spaces, trim,
//   strip leading articles). Then fuzzy Levenshtein: if normalizedDistance ≤ 0.20
//   the two lies are merged (all authors credited). A lie matching the truth or any
//   true_answer_alt is discarded ("¡Trampa!").
//
// Questions per game: config-driven, default 3.

import { GAME, SCREEN, SCENE, CUE, ACTION } from "../../src/shared/protocol.js";

// ─── Pure-function helpers (exported for tests) ─────────────────────────────

/**
 * Normalize a lie string for fuzzy comparison.
 * Steps per fibbage.json dup_detection.normalize:
 *   lowercase → strip accents → strip punctuation → collapse spaces
 *   → strip leading articles → trim
 */
export function normalizeLie(str) {
  if (!str) return "";
  // lowercase
  let s = String(str).toLowerCase();
  // strip diacritics / accents (NFD → strip combining marks)
  s = s.normalize("NFD").replace(/[̀-ͯ]/g, "");
  // strip punctuation (keep letters, digits, spaces)
  s = s.replace(/[^a-z0-9\s]/g, "");
  // collapse whitespace
  s = s.replace(/\s+/g, " ").trim();
  // strip leading articles (el/la/los/las/un/una/the/a)
  s = s.replace(/^(el|la|los|las|un|una|the|a)\s+/, "");
  return s.trim();
}

/**
 * Levenshtein distance (simple DP).
 */
export function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, (_, i) => i);
  for (let j = 1; j <= n; j++) {
    let prev = j;
    for (let i = 1; i <= m; i++) {
      const cur = a[i - 1] === b[j - 1]
        ? dp[i - 1]
        : 1 + Math.min(dp[i - 1], dp[i], prev);
      dp[i - 1] = prev;
      prev = cur;
    }
    dp[m] = prev;
  }
  return dp[m];
}

/**
 * Normalized Levenshtein distance ∈ [0, 1].
 */
export function normalizedLevenshtein(a, b) {
  const maxLen = Math.max(a.length, b.length);
  if (!maxLen) return 0;
  return levenshtein(a, b) / maxLen;
}

/**
 * Returns true if two normalized strings are duplicates (NLD ≤ 0.20).
 */
export function areDuplicates(normA, normB) {
  if (!normA && !normB) return true;
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  return normalizedLevenshtein(normA, normB) <= 0.20;
}

/**
 * Given an array of { playerId, text } lies and a truth (+ alts),
 * returns merged option groups: { key (canonical norm), label, authors[], isTrapa }
 * plus discarded trampa entries.
 * Exported for tests.
 *
 * @param {Array<{playerId:string, text:string}>} rawLies
 * @param {string} trueAnswer
 * @param {string[]} truthAlts
 * @returns {{ groups: Array<{key,label,authors,isTrapa}>, trapas: string[] }}
 */
export function mergeLies(rawLies, trueAnswer, truthAlts = []) {
  const truthNorms = [trueAnswer, ...truthAlts].map(normalizeLie);

  const groups = []; // {key, label, authors:[]}
  const trapas = []; // playerId list whose lie matched the truth

  for (const { playerId, text } of rawLies) {
    const norm = normalizeLie(text);

    // check if this lie matches truth
    if (truthNorms.some((tn) => tn && areDuplicates(norm, tn))) {
      trapas.push(playerId);
      continue;
    }

    // find existing group
    const existing = groups.find((g) => areDuplicates(g.key, norm));
    if (existing) {
      existing.authors.push(playerId);
    } else {
      groups.push({ key: norm, label: text, authors: [playerId] });
    }
  }

  return { groups, trapas };
}

/**
 * Build the final option list for a question round:
 *   all unique lie groups + the true answer + house decoy (if always_on).
 * Returns: Array<{id, label, isTruth, isDecoy, authors:[]}> — shuffled.
 *
 * Exported for tests.
 *
 * @param {Array<{key,label,authors[]}>} lieGroups
 * @param {string} trueAnswer
 * @param {string} houseDecoy
 * @param {boolean} decoyAlwaysOn
 * @param {string} seed  - deterministic shuffle seed (question id)
 */
export function buildOptions(lieGroups, trueAnswer, houseDecoy, decoyAlwaysOn, seed) {
  const list = [];

  // Lie options — use index + key snippet for stable, unique IDs (no Math.random)
  for (let i = 0; i < lieGroups.length; i++) {
    const g = lieGroups[i];
    const keySnip = g.key.replace(/\s/g, "_").slice(0, 20);
    list.push({ id: `lie_${i}_${keySnip}`, label: g.label, isTruth: false, isDecoy: false, authors: g.authors });
  }

  // Truth
  list.push({ id: "truth", label: trueAnswer, isTruth: true, isDecoy: false, authors: [] });

  // House decoy
  if (decoyAlwaysOn && houseDecoy) {
    list.push({ id: "decoy", label: houseDecoy, isTruth: false, isDecoy: true, authors: [] });
  }

  // Deterministic shuffle with mulberry32-seeded Fisher-Yates
  const shuffled = deterministicShuffle(list, seed);
  return shuffled;
}

/** mulberry32 PRNG — deterministic from a string seed. */
function mulberry32(seedStr) {
  // fold the string into a 32-bit seed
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
  const rand = mulberry32(seed || "fibbage");
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Compute scores for a round.
 * Returns Map<playerId, {fool, truth, total}> deltas.
 *
 * @param {Array<{id,isTruth,isDecoy,authors:[]}>} options
 * @param {Map<string, string>} votes   playerId → optionId
 * @param {number} foolPts
 * @param {number} truthPts
 * @param {number} truthSpeedMax
 * @param {number} totalPlayers  (denominator for speed bonus)
 */
export function computeScores(options, votes, foolPts, truthPts, truthSpeedMax, totalPlayers) {
  const result = new Map(); // playerId -> { fool:0, truth:0, speed:0 }
  const ensure = (id) => { if (!result.has(id)) result.set(id, { fool: 0, truth: 0, speed: 0 }); };

  // Tally vote counts per option
  const votesByOption = new Map(); // optionId -> playerId[]
  for (const [pid, optId] of votes) {
    if (!votesByOption.has(optId)) votesByOption.set(optId, []);
    votesByOption.get(optId).push(pid);
  }

  // FOOL scoring: each lie author earns foolPts per vote on their option
  for (const opt of options) {
    if (opt.isTruth || opt.isDecoy) continue;
    const voters = votesByOption.get(opt.id) || [];
    for (const authorId of opt.authors) {
      ensure(authorId);
      result.get(authorId).fool += foolPts * voters.length;
    }
  }

  // TRUTH scoring: each player who picked the truth gets truthPts + speed bonus
  const truthOpt = options.find((o) => o.isTruth);
  if (truthOpt) {
    const truthVoters = votesByOption.get(truthOpt.id) || [];
    // Speed bonus: rank by order in the votes Map (insertion order = arrival order)
    let rank = 0;
    for (const [pid] of votes) {
      if (votes.get(pid) === truthOpt.id) {
        ensure(pid);
        const bonus = Math.floor(truthSpeedMax * (1 - rank / Math.max(totalPlayers, 1)));
        result.get(pid).truth = truthPts;
        result.get(pid).speed = Math.max(0, bonus);
        rank++;
      }
    }
  }

  return result;
}

// ─── Module ─────────────────────────────────────────────────────────────────

const QUESTIONS_PER_GAME = 3;

function makeFibbageState() {
  return {
    subState: "idle",
    questions: [],       // shuffled bank items for this game
    questionIdx: 0,      // current question index
    // per-question ephemeral state:
    lies: new Map(),     // playerId → { text, submittedAt }
    votes: new Map(),    // playerId → optionId  (insertion order = speed rank)
    options: [],         // built option list [{id,label,isTruth,isDecoy,authors}]
    trapas: [],          // playerIds who tried to submit the truth as their lie
    writeDeadline: 0,    // monotonic ms
    voteDeadline: 0,
    questionStartedAt: 0,
  };
}

function pickQuestions(bank, count) {
  // Shuffle the bank items and pick 'count'
  const items = [...bank.items];
  // Simple Fisher-Yates (random order each game is fine)
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items.slice(0, Math.min(count, items.length));
}

// ─── Sub-state: WRITE ────────────────────────────────────────────────────────

function startWrite(state, ctx, q) {
  state.subState = "write";
  state.lies.clear();
  state.votes.clear();
  state.options = [];
  state.trapas = [];

  const writeSeconds = ctx.config.write_seconds ?? 60;
  const maxLen = ctx.config.lie_char_limit ?? 70;
  state.writeDeadline = Date.now() + writeSeconds * 1000;
  state.questionStartedAt = Date.now();

  const prompt = ctx.resolveTokens(q.prompt);
  const promptShort = ctx.resolveTokens(q.prompt_short || q.prompt);
  const totalPlayers = ctx.players().length;

  // [couson-diag] TEMP: snapshot who is expected to submit at write-start, so a
  // 2/3-advance bug shows exactly which player was excluded and why. Grep "couson-diag".
  const connectedNonSpec = ctx.players().filter((p) => !p.spectator).length;
  console.log(`[couson-diag] startWrite q=${q.id} connectedNonSpectator=${connectedNonSpec} players=${ctx.players().length} expectedSubmitters=${ctx.expectedSubmitters()} lies=${state.lies.size}`);
  for (const p of ctx.allPlayers()) {
    console.log(`[couson-diag] startWrite player ${JSON.stringify({ id: p.id, name: p.name, connected: p.connected, spectator: p.spectator })}`);
  }

  ctx.setSubState("write");
  ctx.tv(SCENE.FIBBAGE, {
    state: "write",
    prompt,
    promptShort,
    count: 0,
    total: totalPlayers,
    ...ctx.deadlinePayload(state.writeDeadline),
  });

  // Each connected non-spectator player gets a text_entry prompt
  ctx.promptAll((p) => ({
    screen: SCREEN.TEXT_ENTRY,
    data: {
      prompt,
      promptShort,
      placeholder: "Invéntate una mentira creíble...",
      maxLen,
      seconds: writeSeconds,
      action: "submit_lie",
    },
  }));

  // Timer: when write window closes, advance
  ctx.after(writeSeconds, () => {
    if (state.subState === "write") advanceToVote(state, ctx, q);
  });
}

// ─── Sub-state: VOTE ─────────────────────────────────────────────────────────

function advanceToVote(state, ctx, q) {
  state.subState = "vote";

  const rawLies = [];
  for (const [pid, { text }] of state.lies) rawLies.push({ playerId: pid, text });

  const trueAnswer = ctx.resolveTokens(q.true_answer);
  const { groups, trapas } = mergeLies(rawLies, trueAnswer, q.true_answer_alt || []);
  state.trapas = trapas;

  const options = buildOptions(
    groups,
    trueAnswer,
    q.house_decoy,
    ctx.config.house_decoy_always_on !== false,
    q.id
  );
  state.options = options;

  const voteSeconds = ctx.config.vote_seconds ?? 25;
  state.voteDeadline = Date.now() + voteSeconds * 1000;

  const promptShort = ctx.resolveTokens(q.prompt_short || q.prompt);

  ctx.setSubState("vote");
  ctx.cue(CUE.WHOOSH);

  // TV: show all options (no player-specific hiding on TV)
  ctx.tv(SCENE.FIBBAGE, {
    state: "vote",
    question: promptShort,
    options: options.map((o) => ({ id: o.id, label: o.label })),
    count: 0,
    ...ctx.deadlinePayload(state.voteDeadline),
  });

  // Each player: show options but DISABLE their own lie
  const activePlayers = ctx.players();
  for (const p of activePlayers) {
    const myLieOpt = options.find((o) => !o.isTruth && !o.isDecoy && o.authors.includes(p.id));
    const opts = options.map((o) => ({
      id: o.id,
      label: o.label,
      disabled: myLieOpt && o.id === myLieOpt.id,
    }));
    ctx.promptPlayer(p.id, SCREEN.VOTE, {
      prompt: promptShort,
      options: opts,
      seconds: voteSeconds,
      action: "vote",
    });
  }

  // Timer: when vote window closes, advance
  ctx.after(voteSeconds, () => {
    if (state.subState === "vote") advanceToReveal(state, ctx, q);
  });
}

// ─── Sub-state: REVEAL ───────────────────────────────────────────────────────

function advanceToReveal(state, ctx, q) {
  state.subState = "reveal";

  const totalPlayers = ctx.players().length + (ctx.allPlayers().length - ctx.players().length);
  const foolPts = ctx.config.scoring?.fool_points_per_vote ?? 500;
  const truthPts = ctx.config.scoring?.truth_points ?? 1000;
  const truthSpeedMax = ctx.config.scoring?.truth_speed_bonus_max ?? 500;

  const scores = computeScores(
    state.options,
    state.votes,
    foolPts,
    truthPts,
    truthSpeedMax,
    ctx.allPlayers().length
  );

  // Apply scores
  for (const [pid, s] of scores) {
    const delta = s.fool + s.truth + s.speed;
    if (delta > 0) ctx.addScore(pid, delta);
  }

  // ── AWARD stats (ceremony) ──────────────────────────────────────────────────
  // lieFools = how many votes landed on your lie(s) this round → "Mentiroso Mayor".
  for (const [pid, s] of scores) {
    if (s.fool > 0) ctx.recordStat?.(pid, "lieFools", Math.round(s.fool / foolPts), "add");
  }
  // truthFinds = you picked the real truth this round → "Detective de Couso".
  const truthOpt = state.options.find((o) => o.isTruth);
  if (truthOpt) {
    for (const [voterId, optId] of state.votes) {
      if (optId === truthOpt.id) ctx.recordStat?.(voterId, "truthFinds", 1, "add");
    }
  }
  // trampas = your lie equalled the real answer (auto-flagged) → "El Tramposo".
  for (const pid of state.trapas || []) ctx.recordStat?.(pid, "trampas", 1, "add");

  // Build reveal payload
  const votesByOption = new Map();
  for (const [pid, optId] of state.votes) {
    if (!votesByOption.has(optId)) votesByOption.set(optId, []);
    votesByOption.get(optId).push(pid);
  }

  const reveals = state.options.map((o) => {
    const voters = votesByOption.get(o.id) || [];
    const authorNames = (o.authors || []).map((id) => ctx.player(id)?.name || "?");
    const voterNames = voters.map((id) => ctx.player(id)?.name || "?");
    return {
      id: o.id,
      label: o.label,
      authors: authorNames,
      authorIds: o.authors || [],
      voters: voterNames,
      voterCount: voters.length,
      isTrue: o.isTruth,
      isDecoy: o.isDecoy,
      isTrapa: false,
      score: (o.authors || []).reduce((sum, aid) => {
        const s = scores.get(aid);
        return sum + (s ? s.fool : 0);
      }, 0),
    };
  });

  // Pablo spotlight: did his lie get the most votes?
  const pablo = ctx.pablo();
  let winner = null;
  if (pablo) {
    const pabloOpt = state.options.find((o) => !o.isTruth && !o.isDecoy && o.authors.includes(pablo.id));
    if (pabloOpt) {
      const pabloVotes = (votesByOption.get(pabloOpt.id) || []).length;
      const maxVotes = Math.max(...state.options.map((o) => (votesByOption.get(o.id) || []).length));
      if (pabloVotes > 0 && pabloVotes === maxVotes) {
        winner = pablo.name;
        ctx.cue(CUE.WIN_FANFARE);
        ctx.flagCallback(pabloOpt.label, { game: GAME.FIBBAGE, pivot: "pablo_lie_won" });
      }
    }
  }

  ctx.setSubState("reveal");
  ctx.cue(CUE.REVEAL_STING);
  // #4: include the full resolved prompt (with its "______" blank) + the true
  // answer so the TV can compose the COMPLETE true sentence, not just the bare
  // answer fragment.
  ctx.tv(SCENE.FIBBAGE, {
    state: "reveal",
    reveals,
    winner,
    prompt: ctx.resolveTokens(q.prompt),
    trueAnswer: ctx.resolveTokens(q.true_answer),
  });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira la tele" } }));

  // After drumroll-style hold, move to scoreboard or next question
  ctx.after(5, () => {
    state.questionIdx++;
    if (state.questionIdx < state.questions.length) {
      ctx.cue(CUE.WHOOSH);
      ctx.toScoreboard({
        partial: true,
        questionIdx: state.questionIdx,
        total: state.questions.length,
        rows: ctx.scoreboard(),
      });
      // After a short scoreboard display, start the next question
      ctx.after(6, () => {
        startWrite(state, ctx, state.questions[state.questionIdx]);
      });
    } else {
      ctx.endGame({ rows: ctx.scoreboard() });
    }
  });
}

// ─── Module object ────────────────────────────────────────────────────────────

const fibbage = {
  id: GAME.FIBBAGE,
  minPlayers: 2,

  init(room, ctx) {
    const state = makeFibbageState();
    // Store state on module instance (scoped to this game run via closure binding)
    this._state = state;

    const bank = ctx.bank();
    state.questions = pickQuestions(bank, QUESTIONS_PER_GAME);

    if (!state.questions.length) {
      console.error("[fibbage] No questions in bank!");
      ctx.endGame({});
      return;
    }

    // Kickoff
    ctx.cue(CUE.WHOOSH);
    startWrite(state, ctx, state.questions[0]);
  },

  onIntent(player, action, payload, ctx) {
    const state = this._state;
    if (!state) return;

    if (action === "submit_lie" && state.subState === "write") {
      const text = String(payload.text || "").trim().slice(0, ctx.config.lie_char_limit ?? 70);
      if (!text) return;
      if (state.lies.has(player.id)) return; // already submitted

      state.lies.set(player.id, { text, submittedAt: Date.now() });
      ctx.cue(CUE.SUBMIT_BLIP);

      // Re-push a "wait" screen to lock the player out
      ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Mentira enviada! Espera a los demás..." });

      // Update TV count
      const q = state.questions[state.questionIdx];
      const total = ctx.expectedSubmitters();
      const count = state.lies.size;
      ctx.tv(SCENE.FIBBAGE, {
        state: "write",
        prompt: ctx.resolveTokens(q.prompt),
        promptShort: ctx.resolveTokens(q.prompt_short || q.prompt),
        count,
        total,
        ...ctx.deadlinePayload(state.writeDeadline),
      });
      ctx.updateWaiting(count, total); // live "X/Y listos" on every waiting phone

      // [couson-diag] TEMP: log the write-phase close-early gate inputs on every
      // submit. If the phase ever advances with fewer lies than players, the per-
      // player lines below pinpoint who was excluded (connected/spectator). Grep "couson-diag".
      const connectedNonSpec = ctx.players().filter((p) => !p.spectator).length;
      console.log(`[couson-diag] submit_lie q=${q.id} connectedNonSpectator=${connectedNonSpec} players=${ctx.players().length} expectedSubmitters=${ctx.expectedSubmitters()} lies=${state.lies.size} count=${count} total=${total}`);
      for (const p of ctx.allPlayers()) {
        console.log(`[couson-diag] submit_lie player ${JSON.stringify({ id: p.id, name: p.name, connected: p.connected, spectator: p.spectator })}`);
      }

      // If everyone has submitted, advance early
      ctx.maybeAdvanceWhen(count, total, () => {
        ctx.cue(CUE.EVERYONE_IN);
        advanceToVote(state, ctx, q);
      });
      return;
    }

    if (action === "vote" && state.subState === "vote") {
      const choiceId = String(payload.choice || payload.choiceId || "");
      if (!choiceId) return;
      if (state.votes.has(player.id)) return; // already voted

      // Can't vote for own lie
      const myOpt = state.options.find(
        (o) => !o.isTruth && !o.isDecoy && o.authors.includes(player.id)
      );
      if (myOpt && choiceId === myOpt.id) return; // silently reject

      const validOpt = state.options.find((o) => o.id === choiceId);
      if (!validOpt) return;

      state.votes.set(player.id, choiceId);
      ctx.cue(CUE.VOTE_TICK);
      ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Voto registrado! Espera el resultado..." });

      // Update TV count
      const q = state.questions[state.questionIdx];
      ctx.tv(SCENE.FIBBAGE, {
        state: "vote",
        question: ctx.resolveTokens(q.prompt_short || q.prompt),
        options: state.options.map((o) => ({ id: o.id, label: o.label })),
        count: state.votes.size,
        ...ctx.deadlinePayload(state.voteDeadline),
      });

      // If everyone who could vote has voted, advance early
      const eligibleVoters = ctx.expectedSubmitters();
      ctx.updateWaiting(state.votes.size, eligibleVoters); // live "X/Y listos" on waiting phones
      ctx.maybeAdvanceWhen(state.votes.size, eligibleVoters, () => {
        advanceToReveal(state, ctx, q);
      });
    }
  },

  tick(dt, ctx) {
    // Timers are driven by ctx.after/every — no manual tick needed
    // (the timer delegates already call advance* functions)
  },

  onPlayerJoin(player, ctx) {
    const state = this._state;
    if (!state) return;
    // Re-push the current sub-state prompt for the rejoining player
    if (state.subState === "write") {
      const q = state.questions[state.questionIdx];
      if (!q) return;
      if (state.lies.has(player.id)) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Ya enviaste tu mentira! Espera a los demás..." });
      } else {
        const writeSeconds = ctx.config.write_seconds ?? 60;
        const remaining = Math.max(0, Math.round((state.writeDeadline - Date.now()) / 1000));
        ctx.promptPlayer(player.id, SCREEN.TEXT_ENTRY, {
          prompt: ctx.resolveTokens(q.prompt),
          promptShort: ctx.resolveTokens(q.prompt_short || q.prompt),
          placeholder: "Invéntate una mentira creíble...",
          maxLen: ctx.config.lie_char_limit ?? 70,
          seconds: remaining,
          action: "submit_lie",
        });
      }
    } else if (state.subState === "vote") {
      const q = state.questions[state.questionIdx];
      if (!q) return;
      if (state.votes.has(player.id)) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Ya votaste! Espera el resultado..." });
      } else {
        const remaining = Math.max(0, Math.round((state.voteDeadline - Date.now()) / 1000));
        const myOpt = state.options.find((o) => !o.isTruth && !o.isDecoy && o.authors.includes(player.id));
        const opts = state.options.map((o) => ({
          id: o.id, label: o.label,
          disabled: myOpt && o.id === myOpt.id,
        }));
        ctx.promptPlayer(player.id, SCREEN.VOTE, {
          prompt: ctx.resolveTokens(q.prompt_short || q.prompt),
          options: opts,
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
    // A disconnected player can never submit — re-check the all-in condition so the
    // phase advances EARLY instead of hanging to the hard deadline. The
    // writeDeadline / voteDeadline ctx.after(...) timers remain the backstop. The
    // expected count is spectator-excluding (matches the close-early gates above).
    if (state.subState === "write") {
      // Mirror the write close-early gate (count >= expected).
      const expected = ctx.expectedSubmitters(); // now excludes the dropped player
      if (state.lies.size >= expected && expected > 0) {
        const q = state.questions[state.questionIdx];
        if (q) advanceToVote(state, ctx, q);
      }
    } else if (state.subState === "vote") {
      const eligibleVoters = ctx.expectedSubmitters(); // now excludes the dropped player
      if (state.votes.size >= eligibleVoters && eligibleVoters > 0) {
        const q = state.questions[state.questionIdx];
        if (q) advanceToReveal(state, ctx, q);
      }
    }
  },

  teardown(ctx) {
    this._state = null;
  },
};

export default fibbage;
