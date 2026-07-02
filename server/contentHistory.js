// server/contentHistory.js — cross-game, cross-night "already shown" content
// exclusion. Mirrors content.js's boot-warm-up pattern exactly: DuckDB is the
// async source of truth, but every game-turn call (filterUnused/markUsed) is
// synchronous, reading/writing an in-memory cache that's loaded once at boot.
//
// Scope (5 of the 6 games — see the fidelity/randomization audit this was built
// from): fibbage, split_the_room, quixort (scored pool only — the practice item
// is exempt, it's MEANT to repeat every game), survive_the_internet, and all 3 of
// bracketeering's pools (prompts/blind/triple_blind). tee_ko is deliberately NOT
// wired in: its draw_idea/slogan_idea decks are large wholesale pools (not "N of
// many" picks) and its house_shirt/drink_rule pools are a cyclic top-up fallback
// and a deterministic per-trigger lookup respectively — exclusion would break
// both rather than improve them.
//
// CALLERS (game files): never await these. filterUnused/markUsed are synchronous;
// markUsed fire-and-forgets its DB write the same way analytics.js does.
import { tryDB, DB } from "./db.js";

// gameId -> pool -> Set<itemId>. Populated once at boot by loadUsedFromDb(),
// mutated synchronously thereafter by markUsed/resetNight.
const _used = new Map();

function poolSet(gameId, pool) {
  let byPool = _used.get(gameId);
  if (!byPool) { byPool = new Map(); _used.set(gameId, byPool); }
  let set = byPool.get(pool);
  if (!set) { set = new Set(); byPool.set(pool, set); }
  return set;
}

/**
 * Boot warm-up: read every used_content row into the in-memory cache. Call once
 * at server startup, alongside content.js's loadContentFromDb() (server/index.js).
 * No-ops silently if the DB isn't ready — an empty cache just means "nothing
 * excluded yet," which degrades to today's pure-random behavior, never a crash.
 */
export async function loadUsedFromDb() {
  await tryDB(async () => {
    const r = await DB.conn().runAndReadAll("SELECT game, pool, item_id FROM used_content");
    for (const row of r.getRowObjects()) {
      poolSet(row.game, row.pool).add(row.item_id);
    }
  }, null);
}

/**
 * Filter `items` (must each have an `.id`) down to ones NOT already used this
 * night for (gameId, pool). `minNeeded` is how many the CALLER intends to pick
 * from the result (default 1 — the single-item pickers like bracketeering's
 * blind sets). If fewer than `minNeeded` unused items remain, RESET this pool's
 * exclusion set and return the full, unfiltered `items` — a graceful "start the
 * cycle over" rather than silently under-supplying the caller (e.g. fibbage
 * needs 3 questions; returning 2 unused ones would silently run a shorter game
 * instead of visibly cycling the pool). This is the "reset-and-reshuffle"
 * fallback: a repeat only happens once the ENTIRE pool has been shown once,
 * never from an unlucky early shuffle or a partially-drained pool.
 *
 * @param {string} gameId
 * @param {string} pool     sub-pool key within this game (e.g. "prompts", "blind")
 * @param {Array<{id:string}>} items  full candidate pool for this pick
 * @param {number} [minNeeded]  how many the caller needs to pick from the result
 * @returns {Array} same shape as `items`, filtered (or the full pool if reset)
 */
export function filterUnused(gameId, pool, items, minNeeded = 1) {
  const used = poolSet(gameId, pool);
  const fresh = items.filter((it) => it && !used.has(it.id));
  if (fresh.length >= minNeeded) return fresh;
  // Exhausted (or items had no ids at all — degrade to "no exclusion" rather
  // than silently under-supplying a caller that needs `minNeeded` candidates).
  used.clear();
  void resetPoolInDb(gameId, pool);
  // ALWAYS a fresh copy, never the caller's own array — callers (e.g. fibbage's
  // pickQuestions) shuffle the RETURNED array in place, and `items` here is
  // often the bank's own live array (bank.items). Returning it directly would
  // let that in-place shuffle silently reorder the shared, cached bank object
  // for the rest of the process's lifetime — a real bug this once caught doing.
  return [...items];
}

/**
 * Record that `ids` were just dealt to players for (gameId, pool) — both in the
 * in-memory cache (immediate, synchronous) and DuckDB (fire-and-forget, matches
 * analytics.js's "never await inside gameplay" convention).
 *
 * @param {string} gameId
 * @param {string} pool
 * @param {string[]} ids
 */
export function markUsed(gameId, pool, ids) {
  if (!ids || !ids.length) return;
  const used = poolSet(gameId, pool);
  for (const id of ids) used.add(id);
  void tryDB(async () => {
    for (const id of ids) {
      await DB.conn().run(
        "INSERT INTO used_content (game, pool, item_id) VALUES ($g, $p, $i) ON CONFLICT (game, pool, item_id) DO NOTHING",
        { g: gameId, p: pool, i: id }
      );
    }
  }, null).catch(() => {});
}

/** Fire-and-forget: clear one pool's DB rows after an in-memory reset (filterUnused's exhaustion path). */
async function resetPoolInDb(gameId, pool) {
  await tryDB(
    () => DB.conn().run("DELETE FROM used_content WHERE game=$g AND pool=$p", { g: gameId, p: pool }),
    null
  ).catch(() => {});
}

/**
 * Host-triggered full reset (HOST.NEW_NIGHT — GameManager.js): forget everything
 * shown, in memory AND in DuckDB, so a fresh night starts with every pool fully
 * available again. Fire-and-forget on the DB side, same convention as above.
 */
export function resetNight() {
  _used.clear();
  void tryDB(() => DB.conn().run("DELETE FROM used_content"), null).catch(() => {});
}
