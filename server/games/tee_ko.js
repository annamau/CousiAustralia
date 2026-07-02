// server/games/tee_ko.js
// Tee K.O. / COUSO K.O. — THE FINALE GAME (is_finale_game:true).
//
// A 3-GAUNTLET-ROUND structure (real Jackbox 3 Tee K.O., not a single bracket
// pass): state.gauntletRound walks 1 → 2 → 3(finals). Rounds 1 and 2 each run
// the FULL sub-state pipeline below down to a round champion + streak winner;
// round 3 (finals) skips draw/slogan/build entirely and re-fights the up-to-4
// round-1/round-2 champions+streak-winners. NO point escalation between rounds
// (real Tee K.O. is pure elimination, no multiplier) — duel_win_points stays flat.
//
// Sub-states, in order (rounds 1 & 2 run all of them; round 3 starts at "gauntlet"):
//   "draw"     — each player draws (drawingsThisRound(state) per player; round 1
//                full, round 2 lighter) on their phone canvas (draw_seconds).
//                A "Dame una idea" button serves a random no-repeat draw_idea.
//                Phone sends ACTION.DRAW_DONE {png} (a dataURL) per finished drawing.
//                Server collects each player's art PNGs, tagged {round}.
//   "slogan"   — each player writes (slogansThisRound(state) per player) slogans
//                (slogan_seconds). "Dame una frase" serves a random slogan_idea.
//                Phone sends ACTION.SUBMIT_TEXT {text}, tagged {round}.
//   (DEAL)     — pure dealPieces(): Sattolo-style derangement shuffles THIS round's
//                dealable pool (round 1: round-1 pieces only; round 2: round-2's
//                fresh pieces + any round-1 piece nobody built into a shirt — the
//                "recycling" — see dealablePool/usedArtIds/usedSloganIds) so every
//                player BUILDS from OTHER people's pieces. Tops up from house_shirt
//                entries when a game is short on pieces.
//   "build"    — each player assembles ONE shirt = pick an art + a slogan from their
//                dealt hand (SCREEN.BUILD {arts,slogans,seconds}; ACTION.BUILD_SHIRT).
//                commitShirt() marks the chosen pieces USED (usedArtIds/usedSloganIds)
//                and namespaces the shirt id by round (shirt_<player>_r<round>) so
//                round 3 can address round-1 AND round-2 shirts simultaneously.
//   "gauntlet" — WINNER-STAYS, not a standard bracket: one shirt (state.ringHolderId)
//                holds the ring and faces challengers from state.challengerQueue ONE
//                AT A TIME; the room votes each matchup (SCREEN.VOTE between two
//                shirts, self-voting allowed per §4 fidelity); the winner of each
//                match STAYS in the ring (its streak/wins continue climbing) to face
//                the next challenger, the loser is OUT; a sudden-death (shorter) vote
//                window past the ~18-min cutoff. The round ends when challengerQueue
//                is empty — whichever shirt still holds the ring is this round's
//                winner. When a round ends, finishGauntletRound routes: round 1→2
//                (rebuild), round 2→3 (advanceToFinals, no new content), round
//                3→crownChampion (the ONE true crowning).
//   "finalists_reveal" — round-3-only beat (advanceToFinals): a brief TV-only hold
//                listing the (≤4) finalist shirts before the finals matches begin.
//   "champion" — ceremony hold of the OVERALL winning shirt (fires once, end of
//                round 3), then score + scoreboard. The shirt freezes →
//                ctx.flagCallback(...,{role:"finale_draw"}).
//
// PNG / maxPayload discipline (RESEARCH §A + §C): the ws server already sets
// maxPayload ~500KB. We NEVER broadcast all shirt PNGs at once. The draw/slogan/build
// TV payloads carry NO pngs (only counts). The gauntlet TV payload carries ONLY the
// two competing shirts' pngs per round (+ small no-png survivor/streak metadata).
// The build hand carries the (small, ≤150KB) dealt art pngs for just that one
// player. The finalists_reveal payload carries only the ≤4 finalists' pngs (still
// well under budget). Champion carries one png.
//
// Wire shapes emitted via ctx.tv(SCENE.TEEKO, {state,...}):
//   "draw"        → { state, round, count, total, seconds }
//   "slogan"      → { state, round, count, total, seconds }
//   "build"       → { state, round, count, total, seconds }
//   "gauntlet"    → { state, round, shirtA:{id,png,slogan,author,streak,wins},
//                     shirtB:{...} (the ring holder is ALWAYS shirtA in winner-stays
//                     — no byes, every match is a real challenger vs. the ring holder),
//                     survivors:[{playerId,author,wins,alive}], count, total, seconds,
//                     suddenDeath:bool }
//   "match_reveal"→ { state, round, winner:{id,png,slogan,author,authorCharacter,streak},
//                     loser:{id,png,slogan,author,authorCharacter}, votesA, votesB }
//   "finalists_reveal" → { state, finalists:[{id,png,slogan,author}] }  (round 3 only)
//   "champion"    → { state, shirt:{id,png,slogan,author}, drinkRule? }
//
// S2C.PROMPT screens per player:
//   SCREEN.DRAW   → { suggestion, seconds, index, total, action:ACTION.DRAW_DONE }
//   SCREEN.SLOGAN → { suggestion, seconds, index, total, maxLen, action:ACTION.SUBMIT_TEXT }
//   SCREEN.BUILD  → { arts:[{id,png}], slogans:[{id,text}], seconds, action:ACTION.BUILD_SHIRT }
//   SCREEN.VOTE   → { prompt, options:[{id,label}], seconds, action:ACTION.VOTE }
//   SCREEN.WAIT   → { message }
//
// Pure functions exported for tests:
//   sattolo(n,rng)                              → single n-cycle derangement of [0..n-1].
//   dealPieces(playerIds, artsByPlayer, slogansByPlayer, houseShirts?, rng?)
//                                               → Map<playerId,{arts,slogans}> hands where
//                                                  no player's hand is ONLY their own pieces.
//   winnerStaysQueue(shirtIds)                  → { ringHolder, challengers:[...] } (WINNER-STAYS
//                                                  gauntlet seed — real Tee K.O., not a bracket).
//   tallyVotes(votes)                           → { winner, votesA, votesB } (majority; ties→A).

import { GAME, SCREEN, SCENE, CUE, ACTION } from "../../src/shared/protocol.js";

// ─── mulberry32 PRNG (same helper as survive_the_internet.js / quixort.js) ───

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
  const rand = mulberry32(seed || "tee_ko");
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
 * @returns {number[]} perm where following i → perm[i] visits all n indices in one
 *                     cycle and perm[i] !== i.
 */
export function sattolo(n, rng = Math.random) {
  if (n < 2) throw new Error("sattolo requires n >= 2");
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < n - 1; i++) {
    const j = i + 1 + Math.floor(rng() * (n - 1 - i));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

/**
 * Deal arts + slogans to players so each player BUILDS from OTHER people's pieces.
 *
 * Strategy (derangement-of-owners):
 *   - Collect every art piece (each tagged with its owner) and every slogan piece.
 *   - Build a single-cycle Sattolo derangement over the player order. Player at
 *     position i receives the ART POOL of the player at perm[i] (a DIFFERENT player)
 *     plus the SLOGAN POOL of the player at perm2[i] (also different). Using two
 *     independent derangements means a hand never consists solely of one player's
 *     own pieces — and never solely of the builder's own pieces.
 *   - When a hand would be empty (a player who drew/wrote nothing, or a 3-player
 *     game with too few pieces), TOP UP from houseShirts so every hand has at least
 *     one art and one slogan. House pieces are owned by "HOUSE" (never the builder).
 *
 * Guarantee (tested): for every player, the union of owners across their dealt
 * arts+slogans contains at least one id that is NOT the builder. I.e. nobody gets a
 * hand of ONLY their own pieces.
 *
 * @param {string[]} playerIds              player ids (n>=2; n>=3 in practice)
 * @param {Map<string,Array>} artsByPlayer  ownerId → [{id,png}, ...]
 * @param {Map<string,Array>} slogansByPlayer ownerId → [{id,text}, ...]
 * @param {Array} [houseShirts]             [{id,draw_text,slogan_text}, ...] top-up pool
 * @param {function} [rng]
 * @returns {Map<string,{arts:Array,slogans:Array}>} builderId → dealt hand
 */
export function dealPieces(playerIds, artsByPlayer, slogansByPlayer, houseShirts = [], rng = Math.random) {
  const hands = new Map();
  const ids = [...playerIds];
  const n = ids.length;
  if (n === 0) return hands;

  // Tag helper: every dealt piece carries an `owner` so callers/tests can verify
  // a hand isn't only the builder's own pieces.
  const tagArts = (owner, list) => (list || []).map((a) => ({ ...a, owner }));
  const tagSlogans = (owner, list) => (list || []).map((s) => ({ ...s, owner }));

  // House top-up pools (round-robin). owner "HOUSE" is never a builder.
  let houseArtCursor = 0;
  let houseSloganCursor = 0;
  const nextHouseArt = () => {
    if (!houseShirts.length) return null;
    const h = houseShirts[houseArtCursor++ % houseShirts.length];
    return { id: `house_art_${h.id}_${houseArtCursor}`, png: null, drawText: h.draw_text, owner: "HOUSE" };
  };
  const nextHouseSlogan = () => {
    if (!houseShirts.length) return null;
    const h = houseShirts[houseSloganCursor++ % houseShirts.length];
    return { id: `house_slog_${h.id}_${houseSloganCursor}`, text: h.slogan_text, owner: "HOUSE" };
  };

  if (n < 2) {
    // Single player (degenerate): deal house pieces only.
    const ha = nextHouseArt();
    const hs = nextHouseSlogan();
    hands.set(ids[0], { arts: ha ? [ha] : [], slogans: hs ? [hs] : [] });
    return hands;
  }

  // Two independent single-cycle derangements over player positions.
  const permArt = sattolo(n, rng);
  let permSlog = sattolo(n, rng);
  // Make the slogan derangement differ from the art one where possible so a builder
  // doesn't always get the same other-player for both pools (more variety; still a
  // valid derangement either way).
  // (No hard requirement — both are already fixed-point-free.)

  for (let i = 0; i < n; i++) {
    const builder = ids[i];
    const artOwner = ids[permArt[i]];      // !== builder (Sattolo: no fixed point)
    const slogOwner = ids[permSlog[i]];    // !== builder

    let arts = tagArts(artOwner, artsByPlayer.get(artOwner));
    let slogans = tagSlogans(slogOwner, slogansByPlayer.get(slogOwner));

    // Top up empty pools so every builder can assemble a shirt. House pieces are
    // never owned by the builder, so the derangement property is preserved.
    if (arts.length === 0) {
      const ha = nextHouseArt();
      if (ha) arts = [ha];
    }
    if (slogans.length === 0) {
      const hs = nextHouseSlogan();
      if (hs) slogans = [hs];
    }

    hands.set(builder, { arts, slogans });
  }

  return hands;
}

/**
 * Seed ONE gauntlet round in WINNER-STAYS format (real Tee K.O., not a standard
 * bracket): the first shirt in `shirtIds` holds the ring; every other shirt
 * queues up as a challenger, in order. The ring holder faces challengers ONE AT
 * A TIME — the winner of each match STAYS in the ring (its streak continues)
 * and faces the NEXT challenger; the loser is eliminated. The round ends when
 * the challenger queue is empty; whichever shirt is STILL holding the ring at
 * that point is the round's winner.
 *
 * Degenerate cases: 0 shirts → both fields empty (caller must handle — see
 * advanceToGauntlet's `length === 0` branch). 1 shirt → that shirt holds the
 * ring with an EMPTY challenger queue, i.e. it's already the round's winner
 * with no match needed (caller checks `challengers.length === 0`).
 *
 * @param {string[]} shirtIds  ids of shirts entering this round (order = ring-hold priority)
 * @returns {{ ringHolder: string|null, challengers: string[] }}
 */
export function winnerStaysQueue(shirtIds) {
  const ids = [...shirtIds];
  if (ids.length === 0) return { ringHolder: null, challengers: [] };
  const [ringHolder, ...challengers] = ids;
  return { ringHolder, challengers };
}

/**
 * Tally one head-to-head matchup's votes by majority.
 * votes: Map<voterId, "A"|"B"> (or any value === "A"/"B"). Ties resolve to A
 * (the left/first shirt — stable, deterministic).
 *
 * @param {Map<string,string>} votes
 * @returns {{ winner: "A"|"B", votesA: number, votesB: number }}
 */
export function tallyVotes(votes) {
  let votesA = 0, votesB = 0;
  for (const [, v] of votes) {
    if (v === "A") votesA++;
    else if (v === "B") votesB++;
  }
  const winner = votesB > votesA ? "B" : "A"; // tie → A
  return { winner, votesA, votesB };
}

// ─── Bank helpers (items[] heterogeneous, filtered by `kind`) ────────────────

function bankItemsOfKind(bank, kind) {
  return (bank.items || []).filter((it) => it.kind === kind);
}

// ─── Module state factory ─────────────────────────────────────────────────────

// Real Tee K.O. (Jackbox 3) is a 3-round gauntlet, NOT a single bracket pass:
//   GAUNTLET ROUND 1 — full build (DRAWINGS_PER_PLAYER draws + SLOGANS_PER_PLAYER
//     slogans each) → a full gauntlet → a round CHAMPION + a STREAK WINNER (the
//     shirt with the most consecutive wins this round, may be the same shirt).
//   GAUNTLET ROUND 2 — a LIGHTER rebuild (R2_DRAWINGS_PER_PLAYER draw +
//     R2_SLOGANS_PER_PLAYER slogan), explicitly RECYCLING art/slogan pieces from
//     round 1 that nobody picked into a shirt (the `usedArtIds`/`usedSloganIds`
//     tracking below is what makes that recycling possible) → another gauntlet →
//     another champion + streak winner.
//   GAUNTLET ROUND 3 (FINALS) — NO new drawing/writing at all. Seeds directly
//     from the up-to-4 round-1/round-2 champions+streak-winners (deduped) → one
//     final gauntlet → the OVERALL winner. crownChampion() fires exactly once,
//     here, not after round 1.
// There is NO point-escalation between rounds (confirmed: real Tee K.O. has no
// numeric multiplier — pure elimination). `duel_win_points` stays flat across
// all 3 rounds; the rising stakes come from the structure (fewer, higher-value
// matches), not from inflated numbers.
const GAUNTLET_ROUNDS = 3;
const DRAWINGS_PER_PLAYER = 2;
const SLOGANS_PER_PLAYER = 2;
const R2_DRAWINGS_PER_PLAYER = 1;
const R2_SLOGANS_PER_PLAYER = 1;
// ~18-min hard cutoff (RESEARCH §D + bank note). Past this, gauntlet votes go to
// a shorter "sudden-death" window so the finale lands on time.
const SUDDEN_DEATH_AFTER_MS = 18 * 60 * 1000;

function makeTeeKoState() {
  return {
    subState: "idle",
    gameStartMs: 0,

    // bank suggestion pools (resolved lazily, served no-repeat per player)
    drawIdeas: [],
    sloganIdeas: [],
    houseShirts: [],
    // no-repeat suggestion cursors per player
    drawSuggestCursor: new Map(),   // playerId → index into a shuffled deck
    drawSuggestDeck: new Map(),     // playerId → shuffled draw_idea texts
    slogSuggestCursor: new Map(),
    slogSuggestDeck: new Map(),

    // collected pieces — accumulate ACROSS rounds (round 2 tops up round 1's
    // pools instead of clearing them) so unused round-1 art/slogans stay
    // available to recycle into round 2's dealt hands.
    artsByPlayer: new Map(),        // playerId → [{id,png}]   (all rounds' pieces)
    slogansByPlayer: new Map(),     // playerId → [{id,text}]  (all rounds' pieces)
    usedArtIds: new Set(),          // art ids already BUILT into some shirt (any round)
    usedSloganIds: new Set(),       // slogan ids already BUILT into some shirt (any round)

    // dealt hands + built shirts — built shirts ACCUMULATE across all 3 rounds
    // (round 3 reuses round-1/round-2 shirts; ids are namespaced shirt_<player>_r<round>
    // so a player's round-1 and round-2 shirts never collide).
    hands: new Map(),               // playerId → {arts,slogans}  (current round only)
    shirts: new Map(),              // shirtId → {id,author,authorId,png,drawId,slogan,sloganId,wins,streak}
    builtBy: new Map(),             // playerId → shirtId  (current round only)

    // gauntlet round/WINNER-STAYS tracking — real Tee K.O. is a gauntlet, NOT a
    // standard bracket: ONE shirt holds the ring; it faces challengers one at a
    // time; the winner of each match STAYS in the ring (its streak continues)
    // and faces the next challenger; the loser is OUT. The round ends when the
    // challenger queue is empty — the shirt still holding the ring is this
    // round's winner. ringHolderId/challengerQueue replace the old
    // bracketIds/roundPairs/pairIdx/nextRoundIds standard-bracket pairing.
    gauntletRound: 1,               // 1 | 2 | 3(finals) — which gauntlet round is live
    ringHolderId: null,             // shirtId currently holding the ring (faces the next challenger)
    challengerQueue: [],            // shirtIds still waiting to challenge, in order
    roundEntrantIds: [],            // the FULL field THIS gauntlet round started with (fixed
                                     // once by advanceToGauntlet/advanceToFinals; survivalStatus
                                     // diffs against ringHolderId∪challengerQueue to find eliminated)
    votes: new Map(),               // voterId → "A"|"B"
    champion: null,                 // shirtId of the OVERALL winner (set once, round 3 only)

    // within-round win-streak tracking (resets at the start of each gauntlet
    // round — round 1's streak winner and round 2's streak winner are tracked
    // independently, both feed round 3's finalist seed). In winner-stays, the
    // ring holder's streak IS its consecutive-win count this round — streak
    // tracking and ring-holding are now the same concept, kept as two fields
    // for backward-compat with the TV payload's `shirt.streak` field.
    streakHolderId: null,           // shirtId currently on the longest active streak
    streakLen: 0,                   // its current consecutive-win count
    roundChampions: [],             // [{round, shirtId}] — round-1/round-2 winners
    roundStreakWinners: [],         // [{round, shirtId}] — round-1/round-2 streak winners

    // deadlines (ms)
    drawDeadline: 0,
    slogDeadline: 0,
    buildDeadline: 0,
    voteDeadline: 0,
  };
}

// ─── Suggestion serving (random, no-repeat per player) ───────────────────────

function nextDrawSuggestion(state, ctx, playerId) {
  if (!state.drawSuggestDeck.has(playerId)) {
    state.drawSuggestDeck.set(playerId, deterministicShuffle(state.drawIdeas, `draw_${playerId}`));
    state.drawSuggestCursor.set(playerId, 0);
  }
  const deck = state.drawSuggestDeck.get(playerId);
  if (!deck.length) return ctx.resolveTokens("Dibuja lo primero que se te ocurra de {PABLO}.");
  let cur = state.drawSuggestCursor.get(playerId);
  const text = deck[cur % deck.length];
  state.drawSuggestCursor.set(playerId, cur + 1);
  return ctx.resolveTokens(text);
}

function nextSloganSuggestion(state, ctx, playerId) {
  if (!state.slogSuggestDeck.has(playerId)) {
    state.slogSuggestDeck.set(playerId, deterministicShuffle(state.sloganIdeas, `slog_${playerId}`));
    state.slogSuggestCursor.set(playerId, 0);
  }
  const deck = state.slogSuggestDeck.get(playerId);
  if (!deck.length) return ctx.resolveTokens("{APODO} se va a Australia");
  let cur = state.slogSuggestCursor.get(playerId);
  const text = deck[cur % deck.length];
  state.slogSuggestCursor.set(playerId, cur + 1);
  return ctx.resolveTokens(text);
}

// ─── Round-aware piece quotas ─────────────────────────────────────────────────
// Round 1 is the full build (3 draw_idea spec'd designs collapse to the existing
// DRAWINGS_PER_PLAYER=2 in this codebase's established pacing — kept as-is, not
// re-tuned here); round 2 is the explicitly LIGHTER rebuild.

function drawingsThisRound(state) {
  return state.gauntletRound === 2 ? R2_DRAWINGS_PER_PLAYER : DRAWINGS_PER_PLAYER;
}

function slogansThisRound(state) {
  return state.gauntletRound === 2 ? R2_SLOGANS_PER_PLAYER : SLOGANS_PER_PLAYER;
}

// ─── Sub-state: DRAW ──────────────────────────────────────────────────────────

function startDraw(state, ctx) {
  state.subState = "draw";
  // Round 1 starts the pools fresh; round 2 ACCUMULATES on top (so unused round-1
  // pieces stay in artsByPlayer for the recycling pool — see advanceToBuild). Every
  // piece is tagged with the round that produced it (see onIntent), so per-player
  // "done this round?" checks filter by state.gauntletRound instead of needing a
  // separate baseline counter.
  if (state.gauntletRound === 1) state.artsByPlayer.clear();

  const drawSeconds = ctx.config.draw_seconds ?? 150;
  state.drawDeadline = Date.now() + drawSeconds * 1000;

  ctx.setSubState("draw");
  ctx.cue(CUE.WHOOSH);

  const total = ctx.players().length;
  ctx.tv(SCENE.TEEKO, { state: "draw", round: state.gauntletRound, count: 0, total, ...ctx.deadlinePayload(state.drawDeadline) });

  const totalThisRound = drawingsThisRound(state);
  for (const p of ctx.players()) {
    ctx.promptPlayer(p.id, SCREEN.DRAW, {
      suggestion: nextDrawSuggestion(state, ctx, p.id),
      seconds: drawSeconds,
      index: 0,
      total: totalThisRound,
      action: ACTION.DRAW_DONE,
    });
  }

  ctx.after(drawSeconds, () => {
    if (state.subState === "draw") startSlogan(state, ctx);
  });
}

function drawsExpected(ctx, state) {
  // Per-player base excludes spectators (they can't submit) — spectators must
  // never inflate the denominator or the draw phase hangs to drawDeadline.
  return ctx.expectedSubmitters() * drawingsThisRound(state);
}

// THIS round's pieces only — every art is tagged {round} at creation (onIntent),
// so round 2 counting a player's quota never double-counts round 1's leftovers.
function artsThisRound(state, playerId) {
  return (state.artsByPlayer.get(playerId) || []).filter((a) => a.round === state.gauntletRound);
}

function drawsCollected(state) {
  let c = 0;
  for (const playerId of state.artsByPlayer.keys()) c += artsThisRound(state, playerId).length;
  return c;
}

// ─── Sub-state: SLOGAN ────────────────────────────────────────────────────────

function startSlogan(state, ctx) {
  state.subState = "slogan";
  if (state.gauntletRound === 1) state.slogansByPlayer.clear();

  const sloganSeconds = ctx.config.slogan_seconds ?? 60;
  state.slogDeadline = Date.now() + sloganSeconds * 1000;

  ctx.setSubState("slogan");
  ctx.cue(CUE.WHOOSH);

  const total = ctx.players().length;
  ctx.tv(SCENE.TEEKO, { state: "slogan", round: state.gauntletRound, count: 0, total, ...ctx.deadlinePayload(state.slogDeadline) });

  const totalThisRound = slogansThisRound(state);
  for (const p of ctx.players()) {
    ctx.promptPlayer(p.id, SCREEN.SLOGAN, {
      suggestion: nextSloganSuggestion(state, ctx, p.id),
      seconds: sloganSeconds,
      index: 0,
      total: totalThisRound,
      maxLen: ctx.config.slogan_char_limit ?? 60,
      action: ACTION.SUBMIT_TEXT,
    });
  }

  ctx.after(sloganSeconds, () => {
    if (state.subState === "slogan") advanceToBuild(state, ctx);
  });
}

function slogansThisRoundFor(state, playerId) {
  return (state.slogansByPlayer.get(playerId) || []).filter((s) => s.round === state.gauntletRound);
}

function slogansCollected(state) {
  let c = 0;
  for (const playerId of state.slogansByPlayer.keys()) c += slogansThisRoundFor(state, playerId).length;
  return c;
}

// ─── DEAL + Sub-state: BUILD ──────────────────────────────────────────────────

// Build the per-player DEALABLE pools for THIS round: round 1 deals only round-1
// pieces (the normal case); round 2 deals round-2's freshly-made pieces PLUS any
// round-1 pieces nobody built into a shirt (usedArtIds/usedSloganIds is the "was
// this ever picked" ledger, written by commitShirt below). Round 3 has no build
// phase at all — advanceToGauntlet redirects straight past draw/slogan/build.
function dealablePool(state, byPlayerMap, usedIds) {
  const pool = new Map();
  for (const [playerId, pieces] of byPlayerMap) {
    // Round 1: only round-1 pieces (none can be "used" yet). Round 2: round-2's
    // fresh pieces + any round-1 piece still unused (the recycling pool).
    const eligible = pieces.filter((p) => !usedIds.has(p.id) && (state.gauntletRound === 1 ? p.round === 1 : true));
    pool.set(playerId, eligible);
  }
  return pool;
}

function advanceToBuild(state, ctx) {
  state.subState = "build";
  state.hands.clear();
  // state.shirts + usedArtIds/usedSloganIds are NOT cleared — they accumulate
  // across all 3 rounds (round 3 looks up round-1/round-2 champion shirts by id;
  // the recycling pool needs to know what's already been used). builtBy IS
  // per-round bookkeeping (who has built THIS round) and resets every round.
  state.builtBy.clear();

  const playerIds = ctx.players().map((p) => p.id);

  // DEAL: derangement of owners so each builds from OTHERS' pieces, drawn from
  // THIS round's dealable pool (round 2 recycles round 1's unused leftovers).
  const artPool = dealablePool(state, state.artsByPlayer, state.usedArtIds);
  const sloganPool = dealablePool(state, state.slogansByPlayer, state.usedSloganIds);
  state.hands = dealPieces(playerIds, artPool, sloganPool, state.houseShirts);

  const buildSeconds = ctx.config.build_seconds ?? 90;
  state.buildDeadline = Date.now() + buildSeconds * 1000;

  ctx.setSubState("build");
  ctx.cue(CUE.WHOOSH);

  const total = playerIds.length;
  ctx.tv(SCENE.TEEKO, { state: "build", round: state.gauntletRound, count: 0, total, ...ctx.deadlinePayload(state.buildDeadline) });

  // Each player gets THEIR hand only (small payload: a few art pngs + slogan texts).
  for (const p of ctx.players()) {
    pushBuildHand(state, ctx, p.id, buildSeconds);
  }

  ctx.after(buildSeconds, () => {
    if (state.subState === "build") advanceToGauntlet(state, ctx);
  });
}

function pushBuildHand(state, ctx, playerId, seconds) {
  const hand = state.hands.get(playerId) || { arts: [], slogans: [] };
  ctx.promptPlayer(playerId, SCREEN.BUILD, {
    arts: hand.arts.map((a) => ({ id: a.id, png: a.png || null, drawText: a.drawText || null })),
    slogans: hand.slogans.map((s) => ({ id: s.id, text: ctx.resolveTokens(s.text) })),
    seconds,
    action: ACTION.BUILD_SHIRT,
  });
}

function buildsExpected(ctx) {
  // Spectators can't build — exclude them so the build phase doesn't hang.
  return ctx.expectedSubmitters();
}

// ─── GAUNTLET ─────────────────────────────────────────────────────────────────
//
// Three GAUNTLET ROUNDS (state.gauntletRound: 1 → 2 → 3-finals), each running
// its OWN single-elim bracket down to one round-winner:
//   advanceToGauntlet(R1 or R2) → ...startGauntletRound × (bracket shrinks)...
//     → resolveMatch's "bracket exhausted" branch reads state.gauntletRound:
//         R1 done → captureRoundResult(1) → bump to round 2 → startDraw (rebuild)
//         R2 done → captureRoundResult(2) → advanceToFinals (NO draw/slogan/build)
//         R3 done → crownChampion (the ONLY true crowning, fires exactly once)
//
// This function only ever seeds a bracket from THIS round's freshly built shirts
// (round 1 or round 2) — round 3's finals bracket is seeded separately by
// advanceToFinals(), which reuses already-built round-1/round-2 shirts and never
// touches draw/slogan/build at all.

function resetStreakTracking(state) {
  state.streakHolderId = null;
  state.streakLen = 0;
  // Clear any STALE streak badge a prior round's shirts were carrying — a round-1
  // shirt's `.streak` must not still read >0 once round 2 starts (the TV's
  // "GANADORA · xN" tab keys off this field, see TeeKoScene._gauntlet).
  for (const shirt of state.shirts.values()) shirt.streak = 0;
}

function advanceToGauntlet(state, ctx) {
  // Auto-build a shirt for anyone who didn't finish, so they're still in the ring.
  for (const p of ctx.players()) {
    if (!state.builtBy.has(p.id)) {
      autoBuildShirt(state, ctx, p.id);
    }
  }

  resetStreakTracking(state);

  // Seed the WINNER-STAYS queue from THIS round's freshly built shirts only
  // (state.shirts accumulates across rounds, so filter — round 2 must not
  // re-fight round 1's shirts here; round 3's finals seed is built separately
  // by advanceToFinals). The shuffle order decides who holds the ring FIRST and
  // the challenger order — not a seeding/skill order, just who walks in when.
  const allShirtIds = [...state.builtBy.values()];
  const entrants = deterministicShuffle(allShirtIds, `gauntlet_r${state.gauntletRound}_${allShirtIds.length}`);
  state.roundEntrantIds = [...entrants]; // fixed snapshot for survivalStatus()

  if (entrants.length === 0) {
    // No shirts at all (shouldn't happen) — end cleanly.
    finishGame(state, ctx);
    return;
  }

  const { ringHolder, challengers } = winnerStaysQueue(entrants);
  state.ringHolderId = ringHolder;
  state.challengerQueue = challengers;

  if (challengers.length === 0) {
    // Only one shirt entered this round — it wins with no match needed.
    finishGauntletRound(state, ctx, ringHolder);
    return;
  }

  startGauntletRound(state, ctx);
}

// Round 3 (FINALS) — NO new drawing/writing. Seeds directly from the up-to-4
// round-1 + round-2 champions/streak-winners (deduped — a shirt that won BOTH
// its round's champion title AND its round's streak title only enters once).
// If fewer than 2 distinct finalists exist (tiny rooms, or one shirt swept both
// titles in both rounds), the gauntlet degenerately crowns that lone finalist —
// winnerStaysQueue/startGauntletRound already handle a 1-shirt field correctly.
function advanceToFinals(state, ctx) {
  state.gauntletRound = 3;
  resetStreakTracking(state);

  const seedIds = [];
  const seen = new Set();
  for (const entry of [...state.roundChampions, ...state.roundStreakWinners]) {
    if (seen.has(entry.shirtId)) continue;
    seen.add(entry.shirtId);
    seedIds.push(entry.shirtId);
  }

  const entrants = deterministicShuffle(seedIds, `finals_${seedIds.length}`);
  state.roundEntrantIds = [...entrants]; // fixed snapshot for survivalStatus()
  const { ringHolder, challengers } = winnerStaysQueue(entrants);
  state.ringHolderId = ringHolder;
  state.challengerQueue = challengers;

  ctx.cue(CUE.WHOOSH);
  // §7 fidelity beat: a distinct "estos son los finalistas" TV screen before the
  // finals matches begin, listing the (≤4) shirts advancing. Held briefly, then
  // the finals gauntlet starts exactly like any other round.
  const finalistCards = entrants.map((id) => shirtCard(state.shirts.get(id))).filter(Boolean);
  ctx.setSubState("finalists_reveal");
  ctx.tv(SCENE.TEEKO, { state: "finalists_reveal", finalists: finalistCards });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira la tele — ¡los finalistas!" } }));

  const FINALISTS_HOLD_SEC = 4;
  ctx.after(FINALISTS_HOLD_SEC, () => {
    if (!ringHolder) { finishGame(state, ctx); return; }
    if (challengers.length === 0) { crownChampion(state, ctx, ringHolder); return; }
    startGauntletRound(state, ctx);
  });
}

// One GAUNTLET ROUND's bracket has been fully resolved down to a single
// round-winner shirtId. Route based on WHICH gauntlet round just finished:
//   round 1 or 2 → record its champion + streak winner, advance to the next
//     gauntlet round (round 2 rebuilds; round 2→3 skips straight to finals).
//   round 3 (finals) → this IS the overall winner → crownChampion (once, true end).
function finishGauntletRound(state, ctx, winnerShirtId) {
  if (state.gauntletRound === 3) {
    crownChampion(state, ctx, winnerShirtId);
    return;
  }

  const round = state.gauntletRound;
  state.roundChampions.push({ round, shirtId: winnerShirtId });
  // Streak winner = whichever shirt held the longest consecutive-win streak THIS
  // round (tracked live in resolveMatch). Falls back to the champion itself if no
  // streak ever formed (e.g. a 2-shirt round: one match, '1-win streak' = champion).
  const streakWinnerId = state.streakHolderId || winnerShirtId;
  state.roundStreakWinners.push({ round, shirtId: streakWinnerId });

  if (round === 1) {
    // Round 1 → Round 2: a LIGHTER rebuild (recycles round 1's unused pieces).
    ctx.cue(CUE.WHOOSH);
    state.gauntletRound = 2;
    announceRoundStakes(ctx, 2);
    startDraw(state, ctx);
  } else {
    // Round 2 → Round 3 (FINALS): no new content, seed straight from the 4
    // (deduped) round-1/round-2 champions + streak-winners.
    announceRoundStakes(ctx, 3);
    advanceToFinals(state, ctx);
  }
}

// §5 fidelity: round-stakes announcer copy. Since there's no point escalation,
// the copy describes the STRUCTURAL stakes shift (lighter rebuild / no-new-
// content finals), not a score multiplier that doesn't exist in this game.
function announceRoundStakes(ctx, enteringRound) {
  const line = enteringRound === 2
    ? "Ronda 2 — menos piezas, mismo caos. A ver qué sale."
    : "Última ronda. Esta camiseta no es para ganar puntos — es para ganar, punto. Couso, prepárate para verlo en la pantalla del bar para siempre.";
  ctx.cue(CUE.COUSO_LINE, { character: "mc", name: "Couso K.O.", text: ctx.resolveTokens(line) });
}

function autoBuildShirt(state, ctx, playerId) {
  const hand = state.hands.get(playerId) || { arts: [], slogans: [] };
  const art = hand.arts[0] || null;
  const slogan = hand.slogans[0] || null;
  commitShirt(state, ctx, playerId, art, slogan);
}

function commitShirt(state, ctx, playerId, art, slogan) {
  const author = ctx.player(playerId);
  // Namespaced by round so a player's round-1 and round-2 shirts never collide —
  // round 3 needs BOTH to still be addressable by id (it seeds from round-1 AND
  // round-2 champions/streak-winners simultaneously).
  const shirtId = `shirt_${playerId}_r${state.gauntletRound}`;
  const shirt = {
    id: shirtId,
    authorId: playerId,
    author: author?.name || "?",
    // the AUTHOR's (builder's) chosen Couso persona — TeeKoScene renders it under
    // the shirt card so the player who built it is visible, then plays celebrate/
    // hurt expressions on it for the gauntlet's win/lose beats.
    authorCharacter: author?.character || null,
    authorColor: author?.displayColor || null,
    round: state.gauntletRound,
    png: art?.png || null,
    drawText: art?.drawText || null,
    drawId: art?.id || null,
    // who originally DREW the art / WROTE the slogan (mashup → may differ from the builder).
    // "HOUSE" pieces have owner "HOUSE"; recordStat no-ops on unknown ids. Used by the
    // ceremony awards to split "El Artista" (drawing) from "Pluma de Oro" (slogan).
    drawOwnerId: art?.owner || null,
    sloganOwnerId: slogan?.owner || null,
    slogan: slogan ? ctx.resolveTokens(slogan.text) : "",
    sloganId: slogan?.id || null,
    wins: 0,
    streak: 0, // current consecutive-win streak THIS gauntlet round (resets each round)
  };
  state.shirts.set(shirtId, shirt);
  state.builtBy.set(playerId, shirtId);
  // Mark the underlying pieces USED so round 2's recycling pool skips them — this
  // is what makes "unused round-1 pieces" a well-defined, non-duplicating set.
  if (art?.id) state.usedArtIds.add(art.id);
  if (slogan?.id) state.usedSloganIds.add(slogan.id);
  return shirt;
}

// Pop the next challenger and start its match against the current ring holder.
// Caller (advanceToGauntlet/advanceToFinals/resolveMatch) guarantees
// challengerQueue is non-empty before calling this — an empty queue means the
// round is OVER (ring holder wins), handled by finishGauntletRound instead.
function startGauntletRound(state, ctx) {
  startMatch(state, ctx);
}

function isSuddenDeath(state) {
  return Date.now() - state.gameStartMs >= SUDDEN_DEATH_AFTER_MS;
}

function startMatch(state, ctx) {
  state.subState = "gauntlet";
  state.votes.clear();

  // WINNER-STAYS: shirtA is ALWAYS the ring holder; shirtB is the next
  // challenger waiting at the front of the queue (peeked, not popped — popped
  // only once the match actually resolves, in resolveMatch).
  const shirtA = state.shirts.get(state.ringHolderId);
  const shirtB = state.shirts.get(state.challengerQueue[0]);

  const sudden = isSuddenDeath(state);
  const voteSeconds = sudden
    ? (ctx.config.sudden_death_seconds ?? 12)
    : (ctx.config.vote_seconds ?? 20);
  state.voteDeadline = Date.now() + voteSeconds * 1000;

  ctx.setSubState("gauntlet");
  ctx.cue(CUE.DRUMROLL);

  // Only the TWO competing shirts go on the wire (keeps payload < maxPayload).
  // §6: since this game has NO point escalation, the meaningful "stakes" display
  // is survival status (still alive / wins-this-round count), not a point delta —
  // streak/wins ride along on each shirt card; survivalStatus() below gives the
  // TV a small (no-png) roster-wide view of who's still in THIS gauntlet round.
  ctx.tv(SCENE.TEEKO, {
    state: "gauntlet",
    round: state.gauntletRound,
    shirtA: { ...shirtCard(shirtA), streak: shirtA?.streak || 0, wins: shirtA?.wins || 0 },
    shirtB: { ...shirtCard(shirtB), streak: shirtB?.streak || 0, wins: shirtB?.wins || 0 },
    challengersLeft: state.challengerQueue.length - 1, // excludes the one fighting now
    survivors: survivalStatus(state),
    count: 0,
    total: ctx.players().length,
    ...ctx.deadlinePayload(state.voteDeadline),
    suddenDeath: sudden,
  });

  // §4 fidelity: everyone votes A vs B, INCLUDING for their own shirt — real Tee
  // K.O. explicitly allows self-voting ("unlike most Jackbox games, players are
  // able to vote for themselves"), unlike this codebase's prior self-vote block.
  for (const p of ctx.players()) {
    const options = [
      { id: "A", label: shirtA?.slogan || shirtA?.author || "Camiseta A" },
      { id: "B", label: shirtB?.slogan || shirtB?.author || "Camiseta B" },
    ];
    ctx.promptPlayer(p.id, SCREEN.VOTE, {
      prompt: "¿Cuál hace más daño?",
      options,
      seconds: voteSeconds,
      action: ACTION.VOTE,
    });
  }

  // store the vote-window timer so an early-advance (everyone voted) can cancel it,
  // preventing a second resolveMatch firing for the same pair.
  state._voteTimer = ctx.after(voteSeconds, () => {
    if (state.subState === "gauntlet") resolveMatch(state, ctx);
  });
}

function shirtCard(shirt) {
  if (!shirt) return null;
  return {
    id: shirt.id,
    png: shirt.png || null,
    drawText: shirt.drawText || null,
    slogan: shirt.slogan || "",
    author: shirt.author || "?",
    // the builder's chosen Couso persona — TeeKoScene resolves the sprite/color
    // from this id and renders it under the shirt (bottom-left), then plays its
    // celebrate/hurt expression for the gauntlet win/lose beat.
    authorCharacter: shirt.authorCharacter || null,
    authorColor: shirt.authorColor || null,
  };
}

// §6: a roster-wide "still alive in THIS gauntlet round?" view (no pngs — kept
// tiny). Since duel_win_points is flat (no escalating multiplier to display),
// survival status is the meaningful per-player stakes readout: who's still in
// the bracket vs. already eliminated this round, plus their duel-win COUNT
// (not points-with-multiplier, since there is no multiplier).
// Reads state.roundEntrantIds — the FULL field this gauntlet round started with
// (captured once by startGauntletRound, see below), so a shirt that already lost
// an earlier match THIS round still shows up as eliminated rather than vanishing.
// Not derived from state.builtBy: round 3 (finals) never runs a build phase, so
// builtBy stays stale from round 2 there.
function survivalStatus(state) {
  // WINNER-STAYS: a shirt is still alive iff it's the current ring holder OR
  // still waiting in the challenger queue (hasn't fought-and-lost yet). A
  // shirt that fought and lost is in neither set.
  const alive = new Set([state.ringHolderId, ...state.challengerQueue].filter(Boolean));
  return (state.roundEntrantIds || []).map((shirtId) => {
    const shirt = state.shirts.get(shirtId);
    return {
      playerId: shirt?.authorId || null,
      author: shirt?.author || "?",
      wins: shirt?.wins || 0,
      alive: alive.has(shirtId),
    };
  });
}

function resolveMatch(state, ctx) {
  // Re-entry guard: only resolve while actually in the gauntlet vote. A late vote, or
  // the vote-window timer firing after an early-advance, must be inert (the substate is
  // flipped to "match_reveal" here, mirroring bracketeering, so both paths short-circuit).
  if (state.subState !== "gauntlet") return;
  state.subState = "match_reveal";
  if (state._voteTimer) { state._voteTimer.cancel?.(); state._voteTimer = null; }

  // WINNER-STAYS: shirtA is the ring holder, shirtB is the challenger at the
  // FRONT of the queue (peeked in startMatch; popped here now the match is over).
  const idA = state.ringHolderId;
  const idB = state.challengerQueue.shift(); // the challenger who just fought, removed either way
  const shirtA = state.shirts.get(idA);
  const shirtB = state.shirts.get(idB);

  const { winner, votesA, votesB } = tallyVotes(state.votes);
  const winId = winner === "B" ? idB : idA;
  const loseId = winner === "B" ? idA : idB;
  const winShirt = state.shirts.get(winId);
  if (winShirt) winShirt.wins = (winShirt.wins || 0) + 1;
  // The winner STAYS in (or TAKES) the ring — whether it was already the ring
  // holder (shirtA won again) or the challenger just dethroned it (shirtB won).
  state.ringHolderId = winId;

  // ── win-streak tracking (§2 streak-winner seed, §6 survival display) ───────
  // A streak is "consecutive wins for the SAME shirt within THIS gauntlet round" —
  // in winner-stays this is now identical to "how many challengers has the
  // current ring holder beaten in a row," since the ring holder only ever
  // changes when the OLD holder loses (which resets ITS streak to 0 below).
  const loseShirt = state.shirts.get(loseId);
  if (loseShirt) loseShirt.streak = 0;
  if (winShirt) {
    winShirt.streak = state.streakHolderId === winId ? state.streakLen + 1 : 1;
    state.streakHolderId = winId;
    state.streakLen = winShirt.streak;
  }

  // +1 night score per duel won (drives the final scoreboard). FLAT across all 3
  // gauntlet rounds — confirmed real Tee K.O. has no point-escalation multiplier;
  // the rising stakes come from the structure, not from inflated numbers (§3).
  const duelPts = ctx.config.duel_win_points ?? 100;
  if (winShirt && winShirt.authorId) ctx.addScore(winShirt.authorId, duelPts);

  // ── AWARD stats (ceremony) ──────────────────────────────────────────────────
  // Credit the votes each shirt got to its ART owner (shirtVotes → "El Artista") and its
  // SLOGAN owner (sloganVotes → "Pluma de Oro"), split so both skills can win. A shirt
  // that got ZERO votes in its matchup → zeroVoteShirts for its builder ("La Peor Camiseta").
  const creditShirt = (shirt, votes) => {
    if (!shirt) return;
    if (votes > 0) {
      if (shirt.drawOwnerId) ctx.recordStat?.(shirt.drawOwnerId, "shirtVotes", votes, "add");
      if (shirt.sloganOwnerId) ctx.recordStat?.(shirt.sloganOwnerId, "sloganVotes", votes, "add");
    } else if (shirt.authorId) {
      ctx.recordStat?.(shirt.authorId, "zeroVoteShirts", 1, "add");
    }
  };
  creditShirt(shirtA, votesA);
  creditShirt(shirtB, votesB); // every match is a real matchup now (no byes in winner-stays)

  // A streak >1 continuing is a bigger beat than a plain match win (§10) — layer
  // CROWD_OOH on top of the usual REVEAL_STING so it's audibly distinct without
  // needing a brand-new CUE/asset.
  ctx.cue(CUE.REVEAL_STING);
  if (winShirt && winShirt.streak > 1) ctx.cue(CUE.CROWD_OOH);
  ctx.tv(SCENE.TEEKO, {
    state: "match_reveal",
    round: state.gauntletRound,
    winner: { ...shirtCard(winShirt), streak: winShirt?.streak || 0 },
    // the loser rides along (small payload — shirtCard already strips it down to
    // id/png/slogan/author/authorCharacter) so the TV can play a "hurt"/cry
    // expression on its builder's Couso, eliminated from the gauntlet right now.
    loser: shirtCard(loseShirt),
    votesA,
    votesB,
  });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira la tele" } }));

  ctx.after(4, () => {
    if (state.challengerQueue.length > 0) {
      // Another challenger is waiting — the (possibly new) ring holder faces them.
      startMatch(state, ctx);
    } else {
      // No challengers left — whoever holds the ring now wins THIS gauntlet
      // round. Route through finishGauntletRound, which decides round-1/2-
      // advance vs. round-3 true crown.
      finishGauntletRound(state, ctx, state.ringHolderId);
    }
  });
}

// ─── CHAMPION + ceremony hand-off ─────────────────────────────────────────────

function crownChampion(state, ctx, shirtId) {
  if (state.subState === "champion") return; // guard: crown exactly once (no double-flag)
  state.subState = "champion";
  state.champion = shirtId;
  const shirt = state.shirts.get(shirtId);

  ctx.cue(CUE.WIN_FANFARE);

  // The winning shirt FREEZES → hand to the ceremony as the finale draw souvenir.
  if (shirt) {
    ctx.flagCallback(shirt.slogan || shirt.drawText || "", {
      game: GAME.TEEKO,
      role: "finale_draw",
      shirtId: shirt.id,
      authorId: shirt.authorId,
      author: shirt.author,
      png: shirt.png || null,
      slogan: shirt.slogan || "",
      is_finale_game: true,
    });
    // Pablo-on-the-shirt spotlight bonus to the author for the finale beat.
    if (shirt.authorId) ctx.addScore(shirt.authorId, ctx.config.champion_bonus ?? 250);
  }

  const drinkRule = pickDrinkRule(ctx, "shirt_wins_gauntlet");

  ctx.setSubState("champion");
  ctx.tv(SCENE.TEEKO, {
    state: "champion",
    shirt: shirtCard(shirt),
    drinkRule: drinkRule || null,
  });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "¡La camiseta de la despedida!" } }));

  ctx.after(ctx.config.champion_hold_seconds ?? 8, () => finishGame(state, ctx));
}

function pickDrinkRule(ctx, trigger) {
  const bank = ctx.bank();
  const rule = (bank?.items || []).find((it) => it.kind === "drink_rule" && it.trigger === trigger);
  return rule ? ctx.resolveTokens(rule.text) : null;
}

function finishGame(state, ctx) {
  // Finale game → end the whole pack on the scoreboard (ceremony takes over after).
  ctx.toScoreboard({ rows: ctx.scoreboard(), finale: true });
}

// ─── Module object ────────────────────────────────────────────────────────────

const teeKo = {
  id: GAME.TEEKO,
  minPlayers: 2,

  init(room, ctx) {
    const state = makeTeeKoState();
    this._state = state;
    state.gameStartMs = Date.now();

    const bank = ctx.bank();
    if (!bank || !Array.isArray(bank.items)) {
      console.error("[tee_ko] No bank!");
      ctx.endGame({});
      return;
    }

    state.drawIdeas = bankItemsOfKind(bank, "draw_idea").map((it) => it.text);
    state.sloganIdeas = bankItemsOfKind(bank, "slogan_idea").map((it) => it.text);
    state.houseShirts = bankItemsOfKind(bank, "house_shirt");

    if (!state.drawIdeas.length || !state.sloganIdeas.length) {
      console.error("[tee_ko] Bank missing draw_idea / slogan_idea!");
      ctx.endGame({});
      return;
    }

    ctx.cue(CUE.WHOOSH);
    startDraw(state, ctx);
  },

  onIntent(player, action, payload, ctx) {
    const state = this._state;
    if (!state) return;

    // ── DRAW: collect finished PNGs (up to drawingsThisRound(state) per player) ──
    if (action === ACTION.DRAW_DONE && state.subState === "draw") {
      const png = typeof payload.png === "string" ? payload.png : "";
      if (!png || !png.startsWith("data:image")) return;

      const round = state.gauntletRound;
      const quota = drawingsThisRound(state);
      const fullList = state.artsByPlayer.get(player.id) || [];
      const thisRound = artsThisRound(state, player.id);
      if (thisRound.length >= quota) {
        // Already done with this round's quota — acknowledge but ignore extras.
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Ya enviaste tus obras!" });
        return;
      }
      // Namespace the id by round so round-2 ids never collide with round-1's
      // (both pieces can be simultaneously alive in the recycling pool).
      const piece = { id: `art_${player.id}_r${round}_${thisRound.length}`, png, round };
      fullList.push(piece);
      state.artsByPlayer.set(player.id, fullList);
      ctx.cue(CUE.SUBMIT_BLIP);

      const doneCountThisRound = thisRound.length + 1;
      if (doneCountThisRound < quota) {
        // Serve the next canvas + a fresh suggestion.
        ctx.promptPlayer(player.id, SCREEN.DRAW, {
          suggestion: nextDrawSuggestion(state, ctx, player.id),
          seconds: Math.max(0, Math.round((state.drawDeadline - Date.now()) / 1000)),
          index: doneCountThisRound,
          total: quota,
          action: ACTION.DRAW_DONE,
        });
      } else {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Obras maestras enviadas. Picasso llora." });
      }

      // TV count = players who finished THIS round's quota.
      const done = [...state.artsByPlayer.keys()].filter((id) => artsThisRound(state, id).length >= quota).length;
      ctx.tv(SCENE.TEEKO, {
        state: "draw",
        round,
        count: done,
        total: ctx.players().length,
        ...ctx.deadlinePayload(state.drawDeadline),
      });
      ctx.updateWaiting(done, ctx.players().length); // live "X/Y listos" on every waiting phone

      ctx.maybeAdvanceWhen(drawsCollected(state), drawsExpected(ctx, state), () => {
        ctx.cue(CUE.EVERYONE_IN);
        startSlogan(state, ctx);
      });
      return;
    }

    // ── SLOGAN: collect up to slogansThisRound(state) text slogans per player ──
    if (action === ACTION.SUBMIT_TEXT && state.subState === "slogan") {
      const maxLen = ctx.config.slogan_char_limit ?? 60;
      const text = String(payload.text || "").trim().slice(0, maxLen);
      if (!text) return;

      const round = state.gauntletRound;
      const quota = slogansThisRound(state);
      const fullList = state.slogansByPlayer.get(player.id) || [];
      const thisRound = slogansThisRoundFor(state, player.id);
      if (thisRound.length >= quota) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Ya enviaste tus frases!" });
        return;
      }
      const piece = { id: `slog_${player.id}_r${round}_${thisRound.length}`, text, round };
      fullList.push(piece);
      state.slogansByPlayer.set(player.id, fullList);
      ctx.cue(CUE.SUBMIT_BLIP);

      const doneCountThisRound = thisRound.length + 1;
      if (doneCountThisRound < quota) {
        ctx.promptPlayer(player.id, SCREEN.SLOGAN, {
          suggestion: nextSloganSuggestion(state, ctx, player.id),
          seconds: Math.max(0, Math.round((state.slogDeadline - Date.now()) / 1000)),
          index: doneCountThisRound,
          total: quota,
          maxLen,
          action: ACTION.SUBMIT_TEXT,
        });
      } else {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Frases enviadas. Que arda Troya." });
      }

      const done = [...state.slogansByPlayer.keys()].filter((id) => slogansThisRoundFor(state, id).length >= quota).length;
      ctx.tv(SCENE.TEEKO, {
        state: "slogan",
        round,
        count: done,
        total: ctx.players().length,
        ...ctx.deadlinePayload(state.slogDeadline),
      });
      ctx.updateWaiting(done, ctx.players().length); // live "X/Y listos" on every waiting phone

      ctx.maybeAdvanceWhen(slogansCollected(state), ctx.expectedSubmitters() * quota, () => {
        ctx.cue(CUE.EVERYONE_IN);
        advanceToBuild(state, ctx);
      });
      return;
    }

    // ── BUILD: pick an art + a slogan from the dealt hand → commit ONE shirt ──
    if (action === ACTION.BUILD_SHIRT && state.subState === "build") {
      if (state.builtBy.has(player.id)) return; // one shirt per player
      const hand = state.hands.get(player.id);
      if (!hand) return;

      const art = hand.arts.find((a) => a.id === payload.artId);
      const slogan = hand.slogans.find((s) => s.id === payload.sloganId);
      // Must pick from the dealt hand. Fall back to first piece if a stale id arrives.
      const pickedArt = art || hand.arts[0] || null;
      const pickedSlogan = slogan || hand.slogans[0] || null;
      if (!pickedArt && !pickedSlogan) return;

      commitShirt(state, ctx, player.id, pickedArt, pickedSlogan);
      ctx.cue(CUE.SUBMIT_BLIP);
      ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Camiseta lista para el ring." });

      ctx.tv(SCENE.TEEKO, {
        state: "build",
        count: state.builtBy.size,
        total: ctx.players().length,
        ...ctx.deadlinePayload(state.buildDeadline),
      });
      ctx.updateWaiting(state.builtBy.size, ctx.players().length); // live "X/Y listos" on every waiting phone

      ctx.maybeAdvanceWhen(state.builtBy.size, buildsExpected(ctx), () => {
        ctx.cue(CUE.EVERYONE_IN);
        advanceToGauntlet(state, ctx);
      });
      return;
    }

    // ── GAUNTLET: vote A vs B in the current matchup ──
    if (action === ACTION.VOTE && state.subState === "gauntlet") {
      const choice = String(payload.choice || payload.choiceId || "").toUpperCase();
      if (choice !== "A" && choice !== "B") return;
      if (state.votes.has(player.id)) return;

      // §4 fidelity: self-voting IS allowed (real Tee K.O. permits it) — no
      // owns-A/owns-B block here, matching the SCREEN.VOTE options above.
      // WINNER-STAYS: shirtA is the ring holder; shirtB is PEEKED (not popped —
      // matches startMatch's peek; the actual pop happens once in resolveMatch).
      const idA = state.ringHolderId;
      const idB = state.challengerQueue[0];
      const shirtA = state.shirts.get(idA);
      const shirtB = state.shirts.get(idB);

      state.votes.set(player.id, choice);
      ctx.cue(CUE.VOTE_TICK);
      ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Voto echado. A ver quién sobrevive." });

      // Eligible voters = connected NON-SPECTATOR players (§4: self-voting is now
      // allowed, so shirt ownership no longer excludes anyone — ALL non-spectator
      // players can vote, including a shirt's own author). Spectators can't vote
      // (gated out of onIntent), so counting them would make `votes.size >=
      // eligible` unsatisfiable → hang.
      const eligible = ctx.expectedSubmitters();
      // Live running tally (NOT just count) so the TV's vote bars (_voteBars
      // reads d.votesA/d.votesB) actually fill DURING the vote, not only once
      // match_reveal fires — a pre-existing gap this payload already had a slot
      // for (top-level votesA/votesB) that the live re-push never populated.
      const { votesA: liveA, votesB: liveB } = tallyVotes(state.votes);

      ctx.tv(SCENE.TEEKO, {
        state: "gauntlet",
        round: state.gauntletRound,
        shirtA: { ...shirtCard(shirtA), streak: shirtA?.streak || 0, wins: shirtA?.wins || 0 },
        shirtB: { ...shirtCard(shirtB), streak: shirtB?.streak || 0, wins: shirtB?.wins || 0 },
        survivors: survivalStatus(state),
        votesA: liveA,
        votesB: liveB,
        count: state.votes.size,
        total: ctx.players().length,
        ...ctx.deadlinePayload(state.voteDeadline),
        suddenDeath: isSuddenDeath(state),
      });
      ctx.updateWaiting(state.votes.size, eligible); // live "X/Y listos" on every waiting phone

      // NOTE: kept open-coded (not routed through maybeAdvanceWhen) — the
      // `eligible > 0` guard is load-bearing: with 0 eligible voters,
      // `votes.size (0) >= 0` would wrongly resolve the match. Correctness > uniformity.
      if (eligible > 0 && state.votes.size >= eligible) {
        ctx.cue(CUE.EVERYONE_IN);
        resolveMatch(state, ctx);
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

    if (state.subState === "draw") {
      const quota = drawingsThisRound(state);
      const thisRound = artsThisRound(state, player.id);
      if (thisRound.length >= quota) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Ya enviaste tus obras!" });
      } else {
        ctx.promptPlayer(player.id, SCREEN.DRAW, {
          suggestion: nextDrawSuggestion(state, ctx, player.id),
          seconds: Math.max(0, Math.round((state.drawDeadline - Date.now()) / 1000)),
          index: thisRound.length,
          total: quota,
          action: ACTION.DRAW_DONE,
        });
      }
    } else if (state.subState === "slogan") {
      const quota = slogansThisRound(state);
      const thisRound = slogansThisRoundFor(state, player.id);
      if (thisRound.length >= quota) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Ya enviaste tus frases!" });
      } else {
        ctx.promptPlayer(player.id, SCREEN.SLOGAN, {
          suggestion: nextSloganSuggestion(state, ctx, player.id),
          seconds: Math.max(0, Math.round((state.slogDeadline - Date.now()) / 1000)),
          index: thisRound.length,
          total: quota,
          maxLen: ctx.config.slogan_char_limit ?? 60,
          action: ACTION.SUBMIT_TEXT,
        });
      }
    } else if (state.subState === "build" && state.hands.has(player.id) && !state.builtBy.has(player.id)) {
      pushBuildHand(state, ctx, player.id,
        Math.max(0, Math.round((state.buildDeadline - Date.now()) / 1000)));
    } else {
      ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Mira la tele" });
    }
  },

  onPlayerLeave(player, ctx) {
    const state = this._state;
    if (!state) return;

    // A disconnected player can never submit — re-check the all-in condition so
    // the phase advances EARLY instead of hanging to the hard timer. Each
    // ctx.after(...) timer stays the inviolable backstop. Mirrors the onIntent
    // close-early gates with the leaver already excluded from ctx.players().
    if (state.subState === "draw") {
      const expected = drawsExpected(ctx, state);
      if (expected > 0 && drawsCollected(state) >= expected) {
        startSlogan(state, ctx);
      }
      return;
    }
    if (state.subState === "slogan") {
      const expected = ctx.expectedSubmitters() * slogansThisRound(state);
      if (expected > 0 && slogansCollected(state) >= expected) {
        advanceToBuild(state, ctx);
      }
      return;
    }
    if (state.subState === "build") {
      const expected = buildsExpected(ctx);
      if (expected > 0 && state.builtBy.size >= expected) {
        advanceToGauntlet(state, ctx);
      }
      return;
    }

    // If the room emptied of eligible voters during a match, resolve early.
    // Mirror the onIntent gauntlet gate EXACTLY (§4: self-voting allowed, so
    // eligible = all non-spectators) so the re-check and the close-early agree
    // on the same eligible-voter denominator.
    if (state.subState === "gauntlet") {
      const eligible = ctx.expectedSubmitters();
      if (eligible > 0 && state.votes.size >= eligible) {
        resolveMatch(state, ctx);
      }
    }
  },

  teardown(ctx) {
    this._state = null;
  },
};

export default teeKo;
