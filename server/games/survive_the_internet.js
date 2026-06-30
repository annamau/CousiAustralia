// server/games/survive_the_internet.js
// Survive the Internet / SOBREVIVE A COUSO:
//   1. "answer" — each player answers an innocent PROMPT (text_entry).
//   2. "twist"  — DERANGEMENT ROUTING (Sattolo single-cycle): each player's answer
//                 is routed to a DIFFERENT player, who picks a fake-website TEMPLATE
//                 and writes a caption/headline that twists the original answer so it
//                 reads damaging, ATTRIBUTED to its original author.
//   3. "vote"   — the room votes (single-choice) on the funniest/most damaging twist.
//                 The TV renders the fake-website card from the data we send.
//   4. "reveal" — scoring:
//                   TWIST_VOTE_PTS (100) per vote → the TWIST author
//                   AUTHOR_PITY_PTS (20) per vote → the ORIGINAL author (pity)
//                   BEST_BURN_PTS  (150)          → author of the most-voted twist
//                 GENE (CPU "Gene") fills routing slots when there are fewer humans
//                 than the cycle needs (or a disconnect breaks the cycle). Gene NEVER
//                 scores and NEVER causes a payout: votes on Gene-authored twists are
//                 DISCARDED (pay nobody), and Gene-authored originals get NO pity.
//                 Gene never appears in the scoreboard.
//
// Sub-states: "answer" → "twist" → "vote" → "reveal" → (loop or end)
//
// Wire shapes emitted:
//
//   S2C.TV "survive_the_internet" payload (by data.state):
//     state:"answer" → { state, prompt, count, total, seconds }
//     state:"twist"  → { state, count, total, seconds }
//     state:"vote"   → { state, items:[{id, template, originalAnswer, twistText, author, photo?}],
//                        count, seconds }
//     state:"reveal" → { state, items:[{...above, voteCounts, scores}], bestBurn:{author,...} }
//
//   S2C.PROMPT per player:
//     screen:"text_entry" (answer) → { prompt, placeholder, maxLen, seconds, action:"submit_answer" }
//     screen:"text_entry" (twist)  → { prompt, originalAnswer, template, platformLabel, author,
//                                      placeholder, maxLen, seconds, action:"submit_caption" }
//     screen:"vote"                → { prompt, options:[{id,label,disabled?}], seconds, action:"vote" }
//     screen:"wait"                → { message }
//
// Pure functions exported for tests:
//   sattolo(n)         → single n-cycle perm of [0..n-1], no fixed point (n>=2).
//   routeTwists(ids)   → Map<authorId, twisterId>, no self-route, full coverage.
//   scoreRound(items, votes) → Map<playerId, delta> with the 100/20/150 + Gene rules.

import { GAME, SCREEN, SCENE, CUE, ACTION } from "../../src/shared/protocol.js";

// Sentinel id for the CPU filler "Gene". Never a real player id.
export const GENE = "GENE";
const GENE_NAME = "Gene";

// ─── mulberry32 PRNG (same helper as fibbage.js / quixort.js) ────────────────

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
  const rand = mulberry32(seed || "survive");
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ─── Pure-function helpers (exported for tests) ──────────────────────────────

/**
 * In-place Sattolo's algorithm → a single n-cycle permutation of [0..n-1] with
 * NO fixed point (perm[i] !== i for all i), for n>=2.
 * Exact form (RESEARCH §D): for i=0..n-2: j=randInt(i+1, n-1); swap(a[i],a[j]).
 *
 * @param {number} n         number of elements (n>=2)
 * @param {function} [rng]   optional () => [0,1) RNG (defaults to Math.random)
 * @returns {number[]} a permutation array `perm` where following i → perm[i]
 *                     visits all n indices in one cycle and perm[i] !== i.
 */
export function sattolo(n, rng = Math.random) {
  if (n < 2) throw new Error("sattolo requires n >= 2");
  // Start from identity in "position" space, then build the cycle.
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < n - 1; i++) {
    // j uniform in [i+1, n-1]
    const j = i + 1 + Math.floor(rng() * (n - 1 - i));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  // `a` is now a single-cycle derangement read as: index k maps to a[k]?
  // The standard Sattolo result interprets `a` as the permutation itself:
  // perm[i] = a[i]. It is guaranteed to be a single n-cycle with no fixed point.
  return a;
}

/**
 * Build the twist routing for a round.
 * Each author's answer is routed to a DIFFERENT player who writes the twist.
 * Uses Sattolo so the routing is a single cycle: nobody twists their own answer,
 * and every answer is twisted exactly once (full coverage).
 *
 * @param {string[]} authorIds   ids of players who answered (n>=2)
 * @param {function} [rng]
 * @returns {Map<string,string>} author id → twister id (twister !== author)
 */
export function routeTwists(authorIds, rng = Math.random) {
  const n = authorIds.length;
  const map = new Map();
  if (n < 2) return map; // can't derange a single author
  const perm = sattolo(n, rng);
  // perm is a single cycle over positions. Route author[i]'s answer to author[perm[i]].
  for (let i = 0; i < n; i++) {
    map.set(authorIds[i], authorIds[perm[i]]);
  }
  return map;
}

/**
 * Score one round of twisted items.
 *
 * Each item: {
 *   id,
 *   originalAuthorId,   // who wrote the original answer (may be GENE)
 *   twistAuthorId,      // who wrote the twist (may be GENE)
 * }
 * votes: Map<voterId, itemId>  (one vote per voter).
 *
 * Rules:
 *   - TWIST_VOTE_PTS (100) per vote → the twist author (skipped if Gene-authored).
 *   - AUTHOR_PITY_PTS (20) per vote → the original author (skipped if Gene-authored).
 *   - BEST_BURN_PTS (150) → the twist author of the most-voted item (skipped if
 *     that item's twist is Gene-authored; Gene votes can't win best-burn).
 *   - Votes on a Gene-authored twist pay NOBODY (no twist pts, no pity, can't be
 *     best-burn). Gene-authored originals get NO pity.
 *
 * @returns {Map<string, number>} playerId → point delta (Gene id never present).
 */
export function scoreRound(items, votes, consts = {}) {
  const TWIST_VOTE_PTS = consts.TWIST_VOTE_PTS ?? 100;
  const AUTHOR_PITY_PTS = consts.AUTHOR_PITY_PTS ?? 20;
  const BEST_BURN_PTS = consts.BEST_BURN_PTS ?? 150;

  const deltas = new Map();
  const add = (id, pts) => {
    if (!id || id === GENE) return; // Gene never scores
    if (pts === 0) return;
    deltas.set(id, (deltas.get(id) || 0) + pts);
  };

  // Tally votes per item.
  const votesByItem = new Map(); // itemId → count
  for (const [, itemId] of votes) {
    votesByItem.set(itemId, (votesByItem.get(itemId) || 0) + 1);
  }

  // Per-item payouts. Votes on a Gene-authored twist are discarded (the
  // `add` guard drops both twist pts and pity since one or both authors are Gene,
  // but we must ALSO discard pity to the human original when the TWIST is Gene's,
  // because a Gene-authored twist "pays nobody").
  for (const it of items) {
    const count = votesByItem.get(it.id) || 0;
    if (count === 0) continue;
    const twistByGene = it.twistAuthorId === GENE;
    if (twistByGene) continue; // votes on Gene-authored twist pay nobody at all
    // Twist author earns per-vote.
    add(it.twistAuthorId, TWIST_VOTE_PTS * count);
    // Original author earns pity per-vote (skipped automatically if Gene-authored).
    add(it.originalAuthorId, AUTHOR_PITY_PTS * count);
  }

  // Best burn: the single most-voted item whose twist is human-authored and got
  // at least one vote. Gene-authored top items cannot win the bonus.
  let bestItem = null;
  let bestCount = 0;
  for (const it of items) {
    if (it.twistAuthorId === GENE) continue; // Gene can't take best-burn
    const count = votesByItem.get(it.id) || 0;
    if (count > bestCount) {
      bestCount = count;
      bestItem = it;
    }
  }
  if (bestItem && bestCount > 0) {
    add(bestItem.twistAuthorId, BEST_BURN_PTS);
  }

  return deltas;
}

// ─── Bank block extraction ───────────────────────────────────────────────────

/** The bank groups items into blocks: pull the prompts[] block. */
function bankPrompts(bank) {
  const block = (bank.items || []).find((b) => b._block === "prompts");
  return block?.prompts || [];
}

/** Pull the 5 platform templates[] block. */
function bankTemplates(bank) {
  const block = (bank.items || []).find((b) => b._block === "templates");
  return block?.templates || [];
}

/** Short template "type" string the TV uses to pick a card render. */
function templateType(tpl) {
  // template ids look like "survive__template_review" → "review"
  const id = tpl.id || "";
  const m = id.match(/template_(\w+)$/);
  if (m) {
    // crowdfund template id ends in _crowdfund → "crowdfunding"
    if (m[1] === "crowdfund") return "crowdfunding";
    return m[1];
  }
  return id;
}

/** Real Pablo meme photos the "photo" template can reference (TV loads from /assets/survive_memes/). */
const SURVIVE_MEMES = [
  "meme_souk_group.jpeg",
  "meme_shaggy_mirror.jpeg",
  "meme_womens_restroom.jpeg",
  "meme_marx_flag.jpeg",
];

// ─── Module state factory ─────────────────────────────────────────────────────

const PROMPTS_PER_GAME = 2; // ~2 rounds for time

function makeSurviveState() {
  return {
    subState: "idle",
    prompts: [],          // shuffled prompt items for this game
    templates: [],         // the 5 platform templates
    roundIdx: 0,           // which prompt/round we are on
    // per-round ephemeral:
    prompt: null,          // current prompt item
    answers: new Map(),    // authorId → { text } (the innocent answer; GENE filled too)
    answerOrder: [],       // author ids in the routing cycle order (humans + Gene fillers)
    routing: new Map(),    // authorId → twisterId
    twists: new Map(),     // twisterId → { itemId, templateId, text } (one twist per twister)
    items: [],             // built voteable items [{id, originalAuthorId, twistAuthorId, template, ...}]
    votes: new Map(),      // voterId → itemId
    answerDeadline: 0,
    twistDeadline: 0,
    voteDeadline: 0,
  };
}

function pickPrompts(bank, count) {
  const prompts = [...bankPrompts(bank)];
  for (let i = prompts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [prompts[i], prompts[j]] = [prompts[j], prompts[i]];
  }
  return prompts.slice(0, Math.min(count, prompts.length));
}

// ─── Sub-state: ANSWER ────────────────────────────────────────────────────────

function startAnswer(state, ctx) {
  state.subState = "answer";
  state.answers.clear();
  state.answerOrder = [];
  state.routing = new Map();
  state.twists.clear();
  state.items = [];
  state.votes.clear();

  const q = state.prompts[state.roundIdx];
  state.prompt = q;

  const answerSeconds = ctx.config.answer_seconds ?? ctx.config.write_seconds ?? 50;
  const maxLen = q.max_len ?? ctx.config.answer_char_limit ?? 80;
  state.answerDeadline = Date.now() + answerSeconds * 1000;

  const prompt = ctx.resolveTokens(q.text);
  const placeholder = ctx.resolveTokens(q.placeholder || "Escribe algo inocente...");
  const total = ctx.players().length;

  ctx.setSubState("answer");
  ctx.cue(CUE.WHOOSH);

  ctx.tv(SCENE.SURVIVE, {
    state: "answer",
    prompt,
    count: 0,
    total,
    ...ctx.deadlinePayload(state.answerDeadline),
  });

  ctx.promptAll(() => ({
    screen: SCREEN.TEXT_ENTRY,
    data: {
      prompt,
      placeholder,
      maxLen,
      seconds: answerSeconds,
      action: "submit_answer",
    },
  }));

  ctx.after(answerSeconds, () => {
    if (state.subState === "answer") advanceToTwist(state, ctx);
  });
}

// ─── Sub-state: TWIST ─────────────────────────────────────────────────────────

function advanceToTwist(state, ctx) {
  state.subState = "twist";
  state.twists.clear();

  const q = state.prompt;

  // Fill missing human answers with Gene (CPU) so routing has full coverage.
  // Every CONNECTED player is an author; non-submitters get a Gene answer.
  const geneAnswers = (q.gene_answers || []).map((s) => ctx.resolveTokens(s));
  let geneAnswerIdx = 0;
  for (const p of ctx.players()) {
    if (!state.answers.has(p.id)) {
      const ga = geneAnswers.length
        ? geneAnswers[geneAnswerIdx++ % geneAnswers.length]
        : "(sin respuesta)";
      // A non-submitting human still authors their slot, but with Gene-supplied
      // text. The CONTRACT's "Gene-authored original" rule applies to slots that
      // are genuinely Gene's (added below for coverage), not to a human who
      // simply timed out — they remain the human author and keep pity rights.
      state.answers.set(p.id, { text: ga, byGene: false });
    }
  }

  // Routing author order = all current answerers. If only ONE answer exists,
  // add a Gene author so Sattolo (n>=2) is satisfiable and routing has coverage.
  let authorIds = [...state.answers.keys()];
  if (authorIds.length < 2) {
    const geneAns = geneAnswers.length ? geneAnswers[0] : "(Gene)";
    state.answers.set(GENE, { text: geneAns, byGene: true });
    authorIds = [...state.answers.keys()];
  }
  state.answerOrder = authorIds;

  // Sattolo routing: author → twister (twister !== author, single cycle).
  state.routing = routeTwists(authorIds);

  const twistSeconds = ctx.config.twist_seconds ?? 50;
  const total = authorIds.length;
  // Arm the deadline BEFORE the initial TV emit so deadlinePayload carries the
  // real absolute deadlineTs (skew-proof from frame 1), not 0/stale.
  state.twistDeadline = Date.now() + twistSeconds * 1000;

  ctx.setSubState("twist");
  ctx.cue(CUE.WHOOSH);

  ctx.tv(SCENE.SURVIVE, {
    state: "twist",
    count: 0,
    total: ctx.players().length,
    ...ctx.deadlinePayload(state.twistDeadline),
  });

  // For each HUMAN twister, send the answer they must twist + a template to fill.
  // (Gene-as-twister slots are auto-filled at advanceToVote.)
  // Invert routing: twisterId → authorId.
  const twisterToAuthor = new Map();
  for (const [authorId, twisterId] of state.routing) {
    twisterToAuthor.set(twisterId, authorId);
  }

  // Assign each human twister a template deterministically by round + player.
  for (const p of ctx.players()) {
    const authorId = twisterToAuthor.get(p.id);
    if (authorId === undefined) {
      // This player authored only; nobody routed to them as twister (shouldn't
      // happen in a single cycle, but guard anyway).
      ctx.promptPlayer(p.id, SCREEN.WAIT, { message: "Espera tu turno…" });
      continue;
    }
    const tpl = pickTemplate(state, ctx, p.id);
    const originalAnswer = state.answers.get(authorId)?.text || "";
    const author = authorName(ctx, authorId);
    const instruction = ctx.resolveTokens(tpl.caption_instruction || "Escribe el contexto.");
    const placeholder = ctx.resolveTokens(tpl.caption_placeholder || "");
    ctx.promptPlayer(p.id, SCREEN.TEXT_ENTRY, {
      prompt: instruction,
      originalAnswer,
      author,
      template: templateType(tpl),
      templateId: tpl.id,
      platformLabel: ctx.resolveTokens(tpl.platform_label || tpl.name || ""),
      placeholder,
      maxLen: tpl.caption_max_len ?? 90,
      seconds: twistSeconds,
      action: "submit_caption",
    });
  }

  ctx.after(twistSeconds, () => {
    if (state.subState === "twist") advanceToVote(state, ctx);
  });
}

/** Deterministically pick a template for a twister (stable per round + player). */
function pickTemplate(state, ctx, twisterId) {
  const templates = state.templates;
  if (!templates.length) return {};
  const seed = `${state.prompt?.id || "p"}_${twisterId}`;
  const idx = Math.floor(mulberry32(seed)() * templates.length);
  return templates[idx];
}

function authorName(ctx, authorId) {
  if (authorId === GENE) return GENE_NAME;
  return ctx.player(authorId)?.name || "?";
}

/**
 * Human twisters still EXPECTED to submit this round: routed a twist, not Gene,
 * and still CONNECTED. Used by BOTH the onIntent close-early gate and the
 * onPlayerLeave disconnect re-check so they agree on the same denominator. A
 * twister whose connection dropped (connected===false) is excluded immediately —
 * even though their player record lingers during the disconnect grace — so the
 * twist phase advances early instead of hanging to twistDeadline. (Mirrors the
 * answer/vote branches, which exclude the just-disconnected player via the
 * connected filter inside ctx.players()/expectedSubmitters.)
 */
function liveHumanTwisters(state, ctx) {
  return [...state.routing.values()].filter(
    (tid) => tid !== GENE && ctx.player(tid)?.connected === true
  );
}

// ─── Sub-state: VOTE ──────────────────────────────────────────────────────────

function advanceToVote(state, ctx) {
  state.subState = "vote";
  state.votes.clear();

  const q = state.prompt;

  // Invert routing for any unfilled twists: twisterId → authorId.
  const twisterToAuthor = new Map();
  for (const [authorId, twisterId] of state.routing) {
    twisterToAuthor.set(twisterId, authorId);
  }

  // Fill any twister slots that have no submitted twist with Gene content.
  // This covers: (a) Gene authors who are twisters, (b) humans who didn't submit.
  for (const [twisterId, authorId] of twisterToAuthor) {
    if (state.twists.has(twisterId)) continue;
    const tpl = pickTemplate(state, ctx, twisterId);
    const geneTwists = (tpl.gene_twists || []).map((s) => ctx.resolveTokens(s));
    const text = geneTwists.length ? geneTwists[0] : "(Gene retorció esto)";
    state.twists.set(twisterId, {
      templateId: tpl.id,
      text,
      byGene: true, // filled by Gene → votes on it pay nobody
    });
  }

  // Build voteable items. One item per twist (per author's answer twisted once).
  const items = [];
  let n = 0;
  for (const [twisterId, twist] of state.twists) {
    const authorId = twisterToAuthor.get(twisterId);
    if (authorId === undefined) continue;
    const tpl = state.templates.find((t) => t.id === twist.templateId) || {};
    const answerSlot = state.answers.get(authorId) || { text: "" };
    const originalAnswer = answerSlot.text;
    const twistByGene = !!twist.byGene;
    const originalByGene = !!answerSlot.byGene;

    const item = {
      id: `it_${state.roundIdx}_${n++}`,
      template: templateType(tpl),
      templateId: tpl.id,
      platformLabel: ctx.resolveTokens(tpl.platform_label || tpl.name || ""),
      originalAnswer,
      twistText: twist.text,
      author: authorName(ctx, authorId),
      // scoring identity (server-internal, also sent so TV/debug can see):
      originalAuthorId: originalByGene ? GENE : authorId,
      twistAuthorId: twistByGene ? GENE : twisterId,
    };
    // The photo template references a real Pablo meme so the TV can load it.
    if (item.template === "photo") {
      item.photo = SURVIVE_MEMES[n % SURVIVE_MEMES.length];
    }
    items.push(item);
  }

  // Stable display shuffle so the order isn't routing-revealing.
  state.items = deterministicShuffle(items, `vote_${q?.id || ""}_${state.roundIdx}`);

  const voteSeconds = ctx.config.vote_seconds ?? 25;
  state.voteDeadline = Date.now() + voteSeconds * 1000;

  ctx.setSubState("vote");
  ctx.cue(CUE.DRUMROLL);

  // TV: full fake-website data per item (TV renders each card).
  ctx.tv(SCENE.SURVIVE, {
    state: "vote",
    items: state.items.map((it) => ({
      id: it.id,
      template: it.template,
      platformLabel: it.platformLabel,
      originalAnswer: it.originalAnswer,
      twistText: it.twistText,
      author: it.author,
      ...(it.photo ? { photo: it.photo } : {}),
    })),
    count: 0,
    ...ctx.deadlinePayload(state.voteDeadline),
  });

  // Each player votes; they cannot vote for an item built from THEIR OWN twist.
  for (const p of ctx.players()) {
    const options = state.items.map((it) => ({
      id: it.id,
      label: `${it.author}: ${it.twistText}`,
      disabled: it.twistAuthorId === p.id,
    }));
    ctx.promptPlayer(p.id, SCREEN.VOTE, {
      prompt: "¿Cuál es el más cruel?",
      options,
      seconds: voteSeconds,
      action: "vote",
    });
  }

  ctx.after(voteSeconds, () => {
    if (state.subState === "vote") advanceToReveal(state, ctx);
  });
}

// ─── Sub-state: REVEAL ────────────────────────────────────────────────────────

function advanceToReveal(state, ctx) {
  state.subState = "reveal";

  const consts = bankConsts(ctx);
  const deltas = scoreRound(
    state.items.map((it) => ({
      id: it.id,
      originalAuthorId: it.originalAuthorId,
      twistAuthorId: it.twistAuthorId,
    })),
    state.votes,
    consts
  );

  // Apply score deltas (Gene never appears in deltas).
  for (const [pid, delta] of deltas) {
    if (delta > 0) ctx.addScore(pid, delta);
  }

  // Vote counts per item.
  const votesByItem = new Map();
  for (const [, itemId] of state.votes) {
    votesByItem.set(itemId, (votesByItem.get(itemId) || 0) + 1);
  }

  // ── AWARD stats (ceremony) ──────────────────────────────────────────────────
  // twistVotes = votes earned by twists YOU wrote → "El Troll" (the marquee roast).
  for (const it of state.items) {
    if (it.twistAuthorId === GENE) continue;
    const c = votesByItem.get(it.id) || 0;
    if (c > 0) ctx.recordStat?.(it.twistAuthorId, "twistVotes", c, "add");
  }

  // Best burn = most-voted human-authored item (matches scoreRound's logic).
  let bestItem = null, bestCount = 0;
  for (const it of state.items) {
    if (it.twistAuthorId === GENE) continue;
    const c = votesByItem.get(it.id) || 0;
    if (c > bestCount) { bestCount = c; bestItem = it; }
  }
  // gotBuried = a twist MADE FROM YOUR words won the round → "El Enterrado" (you looked worst).
  if (bestItem && bestCount > 0 && bestItem.originalAuthorId && bestItem.originalAuthorId !== GENE) {
    ctx.recordStat?.(bestItem.originalAuthorId, "gotBuried", 1, "add");
  }
  const bestBurn = bestItem && bestCount > 0
    ? { author: bestItem.author, twistAuthorId: bestItem.twistAuthorId,
        twistText: bestItem.twistText, votes: bestCount }
    : null;

  const revealItems = state.items.map((it) => {
    const voteCounts = votesByItem.get(it.id) || 0;
    const twistByGene = it.twistAuthorId === GENE;
    const scores = twistByGene
      ? { twist: 0, pity: 0, bestBurn: 0 }
      : {
          twist: voteCounts * consts.TWIST_VOTE_PTS,
          pity: it.originalAuthorId === GENE ? 0 : voteCounts * consts.AUTHOR_PITY_PTS,
          bestBurn: bestItem && it.id === bestItem.id ? consts.BEST_BURN_PTS : 0,
        };
    return {
      id: it.id,
      template: it.template,
      platformLabel: it.platformLabel,
      originalAnswer: it.originalAnswer,
      twistText: it.twistText,
      author: it.author,
      ...(it.photo ? { photo: it.photo } : {}),
      voteCounts,
      scores,
    };
  });

  // Pablo spotlight: did Pablo's answer get twisted into the winning burn?
  const pablo = ctx.pablo();
  if (pablo && bestItem && bestItem.originalAuthorId === pablo.id) {
    ctx.cue(CUE.WIN_FANFARE);
    ctx.flagCallback(bestItem.twistText, {
      game: GAME.SURVIVE, pivot: "pablo_burned", round: state.roundIdx,
    });
  } else {
    ctx.cue(CUE.REVEAL_STING);
  }

  ctx.setSubState("reveal");
  ctx.tv(SCENE.SURVIVE, { state: "reveal", items: revealItems, bestBurn });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira la tele" } }));

  ctx.after(6, () => {
    state.roundIdx++;
    if (state.roundIdx < state.prompts.length) {
      ctx.cue(CUE.WHOOSH);
      ctx.toScoreboard({
        partial: true,
        roundIdx: state.roundIdx,
        total: state.prompts.length,
        rows: ctx.scoreboard(),
      });
      ctx.after(5, () => startAnswer(state, ctx));
    } else {
      ctx.toScoreboard({ rows: ctx.scoreboard() });
    }
  });
}

function bankConsts(ctx) {
  const bank = ctx.bank();
  const sc = bank?.scoring_constants || {};
  return {
    TWIST_VOTE_PTS: sc.TWIST_VOTE_PTS ?? 100,
    AUTHOR_PITY_PTS: sc.AUTHOR_PITY_PTS ?? 20,
    BEST_BURN_PTS: sc.BEST_BURN_PTS ?? 150,
  };
}

// ─── Module object ────────────────────────────────────────────────────────────

const surviveTheInternet = {
  id: GAME.SURVIVE,
  minPlayers: 2,

  init(room, ctx) {
    const state = makeSurviveState();
    this._state = state;

    const bank = ctx.bank();
    if (!bank) {
      console.error("[survive] No bank!");
      ctx.endGame({});
      return;
    }

    state.prompts = pickPrompts(bank, PROMPTS_PER_GAME);
    state.templates = bankTemplates(bank);

    if (!state.prompts.length || !state.templates.length) {
      console.error("[survive] Bank missing prompts or templates!");
      ctx.endGame({});
      return;
    }

    ctx.cue(CUE.WHOOSH);
    startAnswer(state, ctx);
  },

  onIntent(player, action, payload, ctx) {
    const state = this._state;
    if (!state) return;

    if (action === "submit_answer" && state.subState === "answer") {
      const q = state.prompt;
      const maxLen = q.max_len ?? ctx.config.answer_char_limit ?? 80;
      const text = String(payload.text || "").trim().slice(0, maxLen);
      if (!text) return;
      if (state.answers.has(player.id)) return;

      state.answers.set(player.id, { text, byGene: false });
      ctx.cue(CUE.SUBMIT_BLIP);
      ctx.promptPlayer(player.id, SCREEN.WAIT, {
        message: "¡Enviado! Ahora alguien lo va a retorcer…",
      });

      const total = ctx.expectedSubmitters();
      const count = state.answers.size;
      ctx.tv(SCENE.SURVIVE, {
        state: "answer",
        prompt: ctx.resolveTokens(q.text),
        count,
        total,
        ...ctx.deadlinePayload(state.answerDeadline),
      });
      ctx.updateWaiting(count, total); // live "X/Y listos" on every waiting phone

      ctx.maybeAdvanceWhen(count, total, () => {
        ctx.cue(CUE.EVERYONE_IN);
        advanceToTwist(state, ctx);
      });
      return;
    }

    if (action === "submit_caption" && state.subState === "twist") {
      // Resolve which template this twister was assigned.
      const tpl = pickTemplate(state, ctx, player.id);
      const maxLen = tpl.caption_max_len ?? 90;
      const text = String(payload.text || "").trim().slice(0, maxLen);
      if (!text) return;
      if (state.twists.has(player.id)) return;

      // Player must actually be routed a twist.
      const twisterToAuthor = new Set([...state.routing.values()]);
      if (!twisterToAuthor.has(player.id)) return;

      state.twists.set(player.id, { templateId: tpl.id, text, byGene: false });
      ctx.cue(CUE.SUBMIT_BLIP);
      ctx.promptPlayer(player.id, SCREEN.WAIT, {
        message: "¡Zasca enviado! A ver si cuela…",
      });

      // Count human twists vs human twisters expected. A twister counts only if
      // they were routed a twist AND are still CONNECTED — a disconnected twister
      // can never submit, so leaving them in the denominator would hang the phase.
      const humanTwisters = liveHumanTwisters(state, ctx);
      const submitted = [...state.twists.keys()].filter((tid) => tid !== GENE).length;
      ctx.tv(SCENE.SURVIVE, {
        state: "twist",
        count: submitted,
        total: humanTwisters.length,
        ...ctx.deadlinePayload(state.twistDeadline),
      });
      ctx.updateWaiting(submitted, humanTwisters.length); // live "X/Y listos" on every waiting phone

      ctx.maybeAdvanceWhen(submitted, humanTwisters.length, () => {
        ctx.cue(CUE.EVERYONE_IN);
        advanceToVote(state, ctx);
      });
      return;
    }

    if (action === "vote" && state.subState === "vote") {
      const choiceId = String(payload.choice || payload.choiceId || "");
      if (!choiceId) return;
      if (state.votes.has(player.id)) return;

      const item = state.items.find((it) => it.id === choiceId);
      if (!item) return;
      if (item.twistAuthorId === player.id) return; // can't vote your own twist

      state.votes.set(player.id, choiceId);
      ctx.cue(CUE.VOTE_TICK);
      ctx.promptPlayer(player.id, SCREEN.WAIT, {
        message: "¡Voto registrado! Espera el veredicto…",
      });

      ctx.tv(SCENE.SURVIVE, {
        state: "vote",
        items: state.items.map((it) => ({
          id: it.id,
          template: it.template,
          platformLabel: it.platformLabel,
          originalAnswer: it.originalAnswer,
          twistText: it.twistText,
          author: it.author,
          ...(it.photo ? { photo: it.photo } : {}),
        })),
        count: state.votes.size,
        ...ctx.deadlinePayload(state.voteDeadline),
      });

      const eligibleVoters = ctx.expectedSubmitters();
      ctx.updateWaiting(state.votes.size, eligibleVoters); // live "X/Y listos" on every waiting phone
      ctx.maybeAdvanceWhen(state.votes.size, eligibleVoters, () => {
        ctx.cue(CUE.EVERYONE_IN);
        advanceToReveal(state, ctx);
      });
    }
  },

  tick(dt, ctx) {
    // Timers driven by ctx.after — no manual tick needed.
  },

  onPlayerJoin(player, ctx) {
    const state = this._state;
    if (!state) return;

    if (state.subState === "answer") {
      if (state.answers.has(player.id)) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Ya respondiste! Espera…" });
      } else {
        const q = state.prompt;
        const remaining = Math.max(0, Math.round((state.answerDeadline - Date.now()) / 1000));
        ctx.promptPlayer(player.id, SCREEN.TEXT_ENTRY, {
          prompt: ctx.resolveTokens(q.text),
          placeholder: ctx.resolveTokens(q.placeholder || "Escribe algo inocente..."),
          maxLen: q.max_len ?? ctx.config.answer_char_limit ?? 80,
          seconds: remaining,
          action: "submit_answer",
        });
      }
    } else {
      ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Mira la tele" });
    }
  },

  onPlayerLeave(player, ctx) {
    const state = this._state;
    if (!state) return;

    // A disconnected player can never submit — re-check the all-in condition so
    // the phase advances EARLY instead of hanging to the hard timer. The
    // ctx.after(...) timer remains the inviolable backstop in every case.
    if (state.subState === "answer") {
      // expected = remaining connected non-spectator players (leaver excluded).
      const expected = ctx.expectedSubmitters();
      if (expected > 0 && state.answers.size >= expected) {
        advanceToTwist(state, ctx);
      }
    } else if (state.subState === "twist") {
      // Mirror the onIntent twist gate: count human twisters still CONNECTED.
      // On the immediate-drop path the leaver's record still exists (grace not
      // expired) but connected===false, so we must exclude by connectedness — not
      // record presence — to drop them from the denominator NOW (matches answer/vote).
      const humanTwisters = liveHumanTwisters(state, ctx);
      const submitted = [...state.twists.keys()].filter((tid) => tid !== GENE).length;
      if (humanTwisters.length > 0 && submitted >= humanTwisters.length) {
        advanceToVote(state, ctx);
      }
    } else if (state.subState === "vote") {
      const eligibleVoters = ctx.expectedSubmitters();
      if (eligibleVoters > 0 && state.votes.size >= eligibleVoters) {
        advanceToReveal(state, ctx);
      }
    }
  },

  teardown(ctx) {
    this._state = null;
  },
};

export default surviveTheInternet;
