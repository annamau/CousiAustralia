// server/games/tee_ko.js
// Tee K.O. / COUSO K.O. — THE FINALE GAME (is_finale_game:true).
//
// Five sub-states, in order:
//   "draw"     — each player draws TWO things on their phone canvas (draw_seconds).
//                A "Dame una idea" button serves a random no-repeat draw_idea.
//                Phone sends ACTION.DRAW_DONE {png} (a dataURL) per finished drawing.
//                Server collects each player's art PNGs.
//   "slogan"   — each player writes TWO slogans (slogan_seconds). "Dame una frase"
//                serves a random slogan_idea. Phone sends ACTION.SUBMIT_TEXT {text}.
//   (DEAL)     — pure dealPieces(): Sattolo-style derangement shuffles ALL arts +
//                ALL slogans so every player BUILDS from OTHER people's pieces.
//                Tops up from house_shirt entries when a 3-player game is short.
//   "build"    — each player assembles ONE shirt = pick an art + a slogan from their
//                dealt hand (SCREEN.BUILD {arts,slogans,seconds}; ACTION.BUILD_SHIRT).
//   "gauntlet" — single-elim shirt-vs-shirt; the room votes each matchup
//                (SCREEN.VOTE between two shirts), winner stays; ODD shirt gets a BYE;
//                a sudden-death (shorter) vote window past the ~18-min cutoff.
//                The CHAMPION shirt freezes → ctx.flagCallback(...,{role:"finale_draw"}).
//   "champion" — ceremony hold of the winning shirt, then score + scoreboard.
//
// PNG / maxPayload discipline (RESEARCH §A + §C): the ws server already sets
// maxPayload ~500KB. We NEVER broadcast all shirt PNGs at once. The draw/slogan/build
// TV payloads carry NO pngs (only counts). The gauntlet TV payload carries ONLY the
// two competing shirts' pngs per round. The build hand carries the (small, ≤150KB)
// dealt art pngs for just that one player. Champion carries one png.
//
// Wire shapes emitted via ctx.tv(SCENE.TEEKO, {state,...}):
//   "draw"        → { state, count, total, seconds }
//   "slogan"      → { state, count, total, seconds }
//   "build"       → { state, count, total, seconds }
//   "gauntlet"    → { state, round, shirtA:{id,png,slogan,author}, shirtB:{...}|null,
//                     bye:bool, count, total, seconds, suddenDeath:bool }
//   "match_reveal"→ { state, winner:{id,png,slogan,author}, votesA, votesB }
//   "champion"    → { state, shirt:{id,png,slogan,author}, drinkRule? }
//
// S2C.PROMPT screens per player:
//   SCREEN.DRAW   → { suggestion, seconds, index, total, action:ACTION.DRAW_DONE }
//   SCREEN.SLOGAN → { suggestion, seconds, index, total, maxLen, action:ACTION.SUBMIT_TEXT }
//   SCREEN.BUILD  → { arts:[{id,png}], slogans:[{id,text}], seconds, action:ACTION.BUILD_SHIRT }
//   SCREEN.VOTE   → { prompt, options:[{id,label,disabled?}], seconds, action:ACTION.VOTE }
//   SCREEN.WAIT   → { message }
//
// Pure functions exported for tests:
//   sattolo(n,rng)                              → single n-cycle derangement of [0..n-1].
//   dealPieces(playerIds, artsByPlayer, slogansByPlayer, houseShirts?, rng?)
//                                               → Map<playerId,{arts,slogans}> hands where
//                                                  no player's hand is ONLY their own pieces.
//   gauntletPairing(shirtIds)                   → { pairs:[[a,b],...], bye:id|null }.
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
 * Pair up shirts for ONE gauntlet round (winner-stays single-elim).
 * Even count → perfect pairs, no bye. Odd count → last shirt gets a BYE
 * (advances free to the next round).
 *
 * @param {string[]} shirtIds  ids of shirts still in the running (order = display)
 * @returns {{ pairs: Array<[string,string]>, bye: string|null }}
 */
export function gauntletPairing(shirtIds) {
  const ids = [...shirtIds];
  let bye = null;
  if (ids.length % 2 === 1) {
    bye = ids.pop(); // odd one out advances on a bye
  }
  const pairs = [];
  for (let i = 0; i < ids.length; i += 2) {
    pairs.push([ids[i], ids[i + 1]]);
  }
  return { pairs, bye };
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

const DRAWINGS_PER_PLAYER = 2;
const SLOGANS_PER_PLAYER = 2;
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

    // collected pieces
    artsByPlayer: new Map(),        // playerId → [{id,png}]
    slogansByPlayer: new Map(),     // playerId → [{id,text}]

    // dealt hands + built shirts
    hands: new Map(),               // playerId → {arts,slogans}
    shirts: new Map(),              // shirtId → {id,author,authorId,png,drawId,slogan,sloganId}
    builtBy: new Map(),             // playerId → shirtId

    // gauntlet bracket
    bracketIds: [],                 // shirt ids still alive (this round's display order)
    roundPairs: [],                 // [[a,b],...] for the current round
    roundBye: null,                 // shirtId or null
    pairIdx: 0,                     // which pair we're voting on
    nextRoundIds: [],               // winners accumulate here
    votes: new Map(),               // voterId → "A"|"B"
    champion: null,                 // shirtId of the winner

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

// ─── Sub-state: DRAW ──────────────────────────────────────────────────────────

function startDraw(state, ctx) {
  state.subState = "draw";
  state.artsByPlayer.clear();

  const drawSeconds = ctx.config.draw_seconds ?? 150;
  state.drawDeadline = Date.now() + drawSeconds * 1000;

  ctx.setSubState("draw");
  ctx.cue(CUE.WHOOSH);

  const total = ctx.players().length;
  ctx.tv(SCENE.TEEKO, { state: "draw", count: 0, total, ...ctx.deadlinePayload(state.drawDeadline) });

  for (const p of ctx.players()) {
    ctx.promptPlayer(p.id, SCREEN.DRAW, {
      suggestion: nextDrawSuggestion(state, ctx, p.id),
      seconds: drawSeconds,
      index: 0,
      total: DRAWINGS_PER_PLAYER,
      action: ACTION.DRAW_DONE,
    });
  }

  ctx.after(drawSeconds, () => {
    if (state.subState === "draw") startSlogan(state, ctx);
  });
}

function drawsExpected(ctx) {
  // Per-player base excludes spectators (they can't submit) — spectators must
  // never inflate the denominator or the draw phase hangs to drawDeadline.
  return ctx.expectedSubmitters() * DRAWINGS_PER_PLAYER;
}

function drawsCollected(state) {
  let c = 0;
  for (const list of state.artsByPlayer.values()) c += list.length;
  return c;
}

// ─── Sub-state: SLOGAN ────────────────────────────────────────────────────────

function startSlogan(state, ctx) {
  state.subState = "slogan";
  state.slogansByPlayer.clear();

  const sloganSeconds = ctx.config.slogan_seconds ?? 60;
  state.slogDeadline = Date.now() + sloganSeconds * 1000;

  ctx.setSubState("slogan");
  ctx.cue(CUE.WHOOSH);

  const total = ctx.players().length;
  ctx.tv(SCENE.TEEKO, { state: "slogan", count: 0, total, ...ctx.deadlinePayload(state.slogDeadline) });

  for (const p of ctx.players()) {
    ctx.promptPlayer(p.id, SCREEN.SLOGAN, {
      suggestion: nextSloganSuggestion(state, ctx, p.id),
      seconds: sloganSeconds,
      index: 0,
      total: SLOGANS_PER_PLAYER,
      maxLen: ctx.config.slogan_char_limit ?? 60,
      action: ACTION.SUBMIT_TEXT,
    });
  }

  ctx.after(sloganSeconds, () => {
    if (state.subState === "slogan") advanceToBuild(state, ctx);
  });
}

function slogansCollected(state) {
  let c = 0;
  for (const list of state.slogansByPlayer.values()) c += list.length;
  return c;
}

// ─── DEAL + Sub-state: BUILD ──────────────────────────────────────────────────

function advanceToBuild(state, ctx) {
  state.subState = "build";
  state.hands.clear();
  state.shirts.clear();
  state.builtBy.clear();

  const playerIds = ctx.players().map((p) => p.id);

  // DEAL: derangement of owners so each builds from OTHERS' pieces.
  state.hands = dealPieces(playerIds, state.artsByPlayer, state.slogansByPlayer, state.houseShirts);

  const buildSeconds = ctx.config.build_seconds ?? 90;
  state.buildDeadline = Date.now() + buildSeconds * 1000;

  ctx.setSubState("build");
  ctx.cue(CUE.WHOOSH);

  const total = playerIds.length;
  ctx.tv(SCENE.TEEKO, { state: "build", count: 0, total, ...ctx.deadlinePayload(state.buildDeadline) });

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

function advanceToGauntlet(state, ctx) {
  // Auto-build a shirt for anyone who didn't finish, so they're still in the ring.
  for (const p of ctx.players()) {
    if (!state.builtBy.has(p.id)) {
      autoBuildShirt(state, ctx, p.id);
    }
  }

  // Seed the bracket from all built shirts in a stable shuffled order.
  const allShirtIds = [...state.shirts.keys()];
  state.bracketIds = deterministicShuffle(allShirtIds, `bracket_${allShirtIds.length}`);
  state.nextRoundIds = [];

  if (state.bracketIds.length === 0) {
    // No shirts at all (shouldn't happen) — end cleanly.
    finishGame(state, ctx);
    return;
  }
  if (state.bracketIds.length === 1) {
    crownChampion(state, ctx, state.bracketIds[0]);
    return;
  }

  startGauntletRound(state, ctx);
}

function autoBuildShirt(state, ctx, playerId) {
  const hand = state.hands.get(playerId) || { arts: [], slogans: [] };
  const art = hand.arts[0] || null;
  const slogan = hand.slogans[0] || null;
  commitShirt(state, ctx, playerId, art, slogan);
}

function commitShirt(state, ctx, playerId, art, slogan) {
  const author = ctx.player(playerId);
  const shirtId = `shirt_${playerId}`;
  const shirt = {
    id: shirtId,
    authorId: playerId,
    author: author?.name || "?",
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
  };
  state.shirts.set(shirtId, shirt);
  state.builtBy.set(playerId, shirtId);
  return shirt;
}

function startGauntletRound(state, ctx) {
  const { pairs, bye } = gauntletPairing(state.bracketIds);
  state.roundPairs = pairs;
  state.roundBye = bye;
  state.pairIdx = 0;
  state.nextRoundIds = [];
  if (bye) state.nextRoundIds.push(bye); // bye shirt advances for free

  if (pairs.length === 0) {
    // Only a bye left → it's the champion.
    crownChampion(state, ctx, bye || state.bracketIds[0]);
    return;
  }
  startMatch(state, ctx);
}

function isSuddenDeath(state) {
  return Date.now() - state.gameStartMs >= SUDDEN_DEATH_AFTER_MS;
}

function startMatch(state, ctx) {
  state.subState = "gauntlet";
  state.votes.clear();

  const [idA, idB] = state.roundPairs[state.pairIdx];
  const shirtA = state.shirts.get(idA);
  const shirtB = state.shirts.get(idB);

  const sudden = isSuddenDeath(state);
  const voteSeconds = sudden
    ? (ctx.config.sudden_death_seconds ?? 12)
    : (ctx.config.vote_seconds ?? 20);
  state.voteDeadline = Date.now() + voteSeconds * 1000;

  ctx.setSubState("gauntlet");
  ctx.cue(CUE.DRUMROLL);

  // Only the TWO competing shirts go on the wire (keeps payload < maxPayload).
  ctx.tv(SCENE.TEEKO, {
    state: "gauntlet",
    round: state.nextRoundIds.length ? undefined : undefined, // round index optional
    shirtA: shirtCard(shirtA),
    shirtB: shirtCard(shirtB),
    bye: !!state.roundBye && state.pairIdx === 0,
    byeAuthor: state.roundBye ? (state.shirts.get(state.roundBye)?.author || null) : null,
    count: 0,
    total: ctx.players().length,
    ...ctx.deadlinePayload(state.voteDeadline),
    suddenDeath: sudden,
  });

  // Everyone votes A vs B. You cannot vote for your OWN shirt; if both shirts are
  // yours (tiny rooms can't happen at min 3, but guard), you're locked out.
  for (const p of ctx.players()) {
    const ownsA = shirtA?.authorId === p.id;
    const ownsB = shirtB?.authorId === p.id;
    const options = [
      { id: "A", label: shirtA?.slogan || shirtA?.author || "Camiseta A", disabled: ownsA },
      { id: "B", label: shirtB?.slogan || shirtB?.author || "Camiseta B", disabled: ownsB },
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
  };
}

function resolveMatch(state, ctx) {
  // Re-entry guard: only resolve while actually in the gauntlet vote. A late vote, or
  // the vote-window timer firing after an early-advance, must be inert (the substate is
  // flipped to "match_reveal" here, mirroring bracketeering, so both paths short-circuit).
  if (state.subState !== "gauntlet") return;
  state.subState = "match_reveal";
  if (state._voteTimer) { state._voteTimer.cancel?.(); state._voteTimer = null; }

  const [idA, idB] = state.roundPairs[state.pairIdx];
  const shirtA = state.shirts.get(idA);
  const shirtB = state.shirts.get(idB);

  const { winner, votesA, votesB } = tallyVotes(state.votes);
  const winId = winner === "B" ? idB : idA;
  const winShirt = state.shirts.get(winId);
  if (winShirt) winShirt.wins = (winShirt.wins || 0) + 1;
  state.nextRoundIds.push(winId);

  // +1 night score per duel won (drives the final scoreboard).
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
  if (shirtB) creditShirt(shirtB, votesB); // shirtB null on a bye → no matchup, no credit

  ctx.cue(CUE.REVEAL_STING);
  ctx.tv(SCENE.TEEKO, {
    state: "match_reveal",
    winner: shirtCard(winShirt),
    votesA,
    votesB,
  });
  ctx.promptAll(() => ({ screen: SCREEN.WAIT, data: { message: "Mira la tele" } }));

  ctx.after(4, () => {
    state.pairIdx++;
    if (state.pairIdx < state.roundPairs.length) {
      startMatch(state, ctx);
    } else {
      // Round complete → set up next round from winners (+ any bye already added).
      state.bracketIds = [...state.nextRoundIds];
      if (state.bracketIds.length <= 1) {
        crownChampion(state, ctx, state.bracketIds[0]);
      } else {
        ctx.cue(CUE.WHOOSH);
        startGauntletRound(state, ctx);
      }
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

    // ── DRAW: collect finished PNGs (up to DRAWINGS_PER_PLAYER per player) ──
    if (action === ACTION.DRAW_DONE && state.subState === "draw") {
      const png = typeof payload.png === "string" ? payload.png : "";
      if (!png || !png.startsWith("data:image")) return;

      const list = state.artsByPlayer.get(player.id) || [];
      if (list.length >= DRAWINGS_PER_PLAYER) {
        // Already done with both — acknowledge but ignore extras.
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Ya enviaste tus dos obras!" });
        return;
      }
      list.push({ id: `art_${player.id}_${list.length}`, png });
      state.artsByPlayer.set(player.id, list);
      ctx.cue(CUE.SUBMIT_BLIP);

      if (list.length < DRAWINGS_PER_PLAYER) {
        // Serve the next canvas + a fresh suggestion.
        ctx.promptPlayer(player.id, SCREEN.DRAW, {
          suggestion: nextDrawSuggestion(state, ctx, player.id),
          seconds: Math.max(0, Math.round((state.drawDeadline - Date.now()) / 1000)),
          index: list.length,
          total: DRAWINGS_PER_PLAYER,
          action: ACTION.DRAW_DONE,
        });
      } else {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Obras maestras enviadas. Picasso llora." });
      }

      // TV count = players who finished BOTH drawings.
      const done = [...state.artsByPlayer.values()].filter((l) => l.length >= DRAWINGS_PER_PLAYER).length;
      ctx.tv(SCENE.TEEKO, {
        state: "draw",
        count: done,
        total: ctx.players().length,
        ...ctx.deadlinePayload(state.drawDeadline),
      });
      ctx.updateWaiting(done, ctx.players().length); // live "X/Y listos" on every waiting phone

      ctx.maybeAdvanceWhen(drawsCollected(state), drawsExpected(ctx), () => {
        ctx.cue(CUE.EVERYONE_IN);
        startSlogan(state, ctx);
      });
      return;
    }

    // ── SLOGAN: collect up to SLOGANS_PER_PLAYER text slogans per player ──
    if (action === ACTION.SUBMIT_TEXT && state.subState === "slogan") {
      const maxLen = ctx.config.slogan_char_limit ?? 60;
      const text = String(payload.text || "").trim().slice(0, maxLen);
      if (!text) return;

      const list = state.slogansByPlayer.get(player.id) || [];
      if (list.length >= SLOGANS_PER_PLAYER) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Ya enviaste tus dos frases!" });
        return;
      }
      list.push({ id: `slog_${player.id}_${list.length}`, text });
      state.slogansByPlayer.set(player.id, list);
      ctx.cue(CUE.SUBMIT_BLIP);

      if (list.length < SLOGANS_PER_PLAYER) {
        ctx.promptPlayer(player.id, SCREEN.SLOGAN, {
          suggestion: nextSloganSuggestion(state, ctx, player.id),
          seconds: Math.max(0, Math.round((state.slogDeadline - Date.now()) / 1000)),
          index: list.length,
          total: SLOGANS_PER_PLAYER,
          maxLen,
          action: ACTION.SUBMIT_TEXT,
        });
      } else {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Frases enviadas. Que arda Troya." });
      }

      const done = [...state.slogansByPlayer.values()].filter((l) => l.length >= SLOGANS_PER_PLAYER).length;
      ctx.tv(SCENE.TEEKO, {
        state: "slogan",
        count: done,
        total: ctx.players().length,
        ...ctx.deadlinePayload(state.slogDeadline),
      });
      ctx.updateWaiting(done, ctx.players().length); // live "X/Y listos" on every waiting phone

      ctx.maybeAdvanceWhen(slogansCollected(state), ctx.expectedSubmitters() * SLOGANS_PER_PLAYER, () => {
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

      // Cannot vote for your own shirt.
      const [idA, idB] = state.roundPairs[state.pairIdx];
      const shirtA = state.shirts.get(idA);
      const shirtB = state.shirts.get(idB);
      if (choice === "A" && shirtA?.authorId === player.id) return;
      if (choice === "B" && shirtB?.authorId === player.id) return;

      state.votes.set(player.id, choice);
      ctx.cue(CUE.VOTE_TICK);
      ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "Voto echado. A ver quién sobrevive." });

      // Eligible voters = connected NON-SPECTATOR players who don't own EITHER
      // shirt in this match. Spectators can't vote (gated out of onIntent), so
      // counting them would make `votes.size >= eligible` unsatisfiable → hang.
      const eligible = ctx.players().filter(
        (p) => !p.spectator && shirtA?.authorId !== p.id && shirtB?.authorId !== p.id
      ).length;

      ctx.tv(SCENE.TEEKO, {
        state: "gauntlet",
        shirtA: shirtCard(shirtA),
        shirtB: shirtCard(shirtB),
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
      const list = state.artsByPlayer.get(player.id) || [];
      if (list.length >= DRAWINGS_PER_PLAYER) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Ya enviaste tus obras!" });
      } else {
        ctx.promptPlayer(player.id, SCREEN.DRAW, {
          suggestion: nextDrawSuggestion(state, ctx, player.id),
          seconds: Math.max(0, Math.round((state.drawDeadline - Date.now()) / 1000)),
          index: list.length,
          total: DRAWINGS_PER_PLAYER,
          action: ACTION.DRAW_DONE,
        });
      }
    } else if (state.subState === "slogan") {
      const list = state.slogansByPlayer.get(player.id) || [];
      if (list.length >= SLOGANS_PER_PLAYER) {
        ctx.promptPlayer(player.id, SCREEN.WAIT, { message: "¡Ya enviaste tus frases!" });
      } else {
        ctx.promptPlayer(player.id, SCREEN.SLOGAN, {
          suggestion: nextSloganSuggestion(state, ctx, player.id),
          seconds: Math.max(0, Math.round((state.slogDeadline - Date.now()) / 1000)),
          index: list.length,
          total: SLOGANS_PER_PLAYER,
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
      const expected = drawsExpected(ctx);
      if (expected > 0 && drawsCollected(state) >= expected) {
        startSlogan(state, ctx);
      }
      return;
    }
    if (state.subState === "slogan") {
      const expected = ctx.expectedSubmitters() * SLOGANS_PER_PLAYER;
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
    // Mirror the onIntent gauntlet gate EXACTLY (non-spectator, non-owner) so the
    // re-check and the close-early agree on the same eligible-voter denominator.
    if (state.subState === "gauntlet") {
      const [idA, idB] = state.roundPairs[state.pairIdx] || [];
      const shirtA = state.shirts.get(idA);
      const shirtB = state.shirts.get(idB);
      const eligible = ctx.players().filter(
        (p) => !p.spectator && shirtA?.authorId !== p.id && shirtB?.authorId !== p.id
      ).length;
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
