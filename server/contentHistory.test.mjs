// server/contentHistory.test.mjs — self-running tests for cross-game/cross-night
// content exclusion (filterUnused/markUsed/resetNight).
// Run: node server/contentHistory.test.mjs  → "RESULTS: N PASS, 0 FAIL"
//
// No DuckDB setup needed: initDb() is never called, so isDbReady()===false and
// every DB-touching call inside contentHistory.js (via tryDB) safely no-ops —
// this file exercises the pure in-memory exclusion/reset logic only. The DB
// read/write side is exercised live by the game E2E suite against a real server.
import { filterUnused, markUsed, resetNight } from "./contentHistory.js";

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; } else { fail++; console.log("  FAIL:", msg); } };

console.log("\n=== contentHistory pure-logic tests ===\n");

// ── basic exclusion: a marked-used item is filtered out next time ────────────
{
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const first = filterUnused("g1", "p1", items);
  ok(first.length === 3, `first pick sees all 3 candidates (got ${first.length})`);
  markUsed("g1", "p1", ["a"]);
  const second = filterUnused("g1", "p1", items);
  ok(second.length === 2, `after marking 'a' used, next pick sees 2 (got ${second.length})`);
  ok(!second.some((it) => it.id === "a"), "'a' is excluded from the second pick");
  ok(second.some((it) => it.id === "b") && second.some((it) => it.id === "c"), "'b' and 'c' still present");
}

// ── filterUnused never returns the caller's own array reference ──────────────
// (regression: the reset path used to `return items` directly — the caller's
// own bank.items array — which a subsequent in-place shuffle would corrupt.)
{
  const bankItems = [{ id: "x" }, { id: "y" }];
  const before = JSON.stringify(bankItems);
  const returned = filterUnused("g2", "p1", bankItems); // fresh pool, no exclusion yet
  ok(returned !== bankItems, "filterUnused never returns the SAME array reference as the input (even unfiltered)");
  returned.reverse();
  ok(JSON.stringify(bankItems) === before, "mutating the returned array never mutates the caller's original array");
}

// ── reset-and-reshuffle on exhaustion (default minNeeded=1) ──────────────────
{
  const items = [{ id: "p" }, { id: "q" }];
  markUsed("g3", "single", ["p", "q"]); // exhaust both
  const afterExhaust = filterUnused("g3", "single", items);
  ok(afterExhaust.length === 2, `exhausted pool resets to the full 2 candidates (got ${afterExhaust.length})`);
  // Confirm the reset actually cleared exclusion — 'p' is pickable again.
  ok(afterExhaust.some((it) => it.id === "p"), "'p' is available again after the pool reset");
}

// ── reset-and-reshuffle on UNDER-supply (minNeeded > available unused) ───────
// (regression target: a pool with SOME but not ENOUGH unused items must reset,
// not silently under-supply the caller — e.g. fibbage needs 3 questions; handing
// back 1 unused one would silently run a shorter game instead of visibly cycling.)
{
  const items = [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }, { id: "5" }];
  markUsed("g4", "multi", ["1", "2", "3", "4"]); // only "5" remains unused
  const under = filterUnused("g4", "multi", items, 3); // need 3, only 1 is unused
  ok(under.length === 5, `pool with 1 unused but minNeeded=3 resets to full 5 (got ${under.length})`);
}
{
  // sanity: the SAME under-supply scenario does NOT reset when minNeeded is met.
  const items = [{ id: "1" }, { id: "2" }, { id: "3" }];
  markUsed("g5", "multi", ["1"]); // 2 remain unused
  const enough = filterUnused("g5", "multi", items, 2); // need 2, 2 are unused — exactly enough
  ok(enough.length === 2, `pool with exactly minNeeded unused does NOT reset (got ${enough.length})`);
  ok(!enough.some((it) => it.id === "1"), "the used item ('1') stays excluded when no reset was needed");
}

// ── pools are independent per (gameId, pool) key ──────────────────────────────
{
  const itemsA = [{ id: "shared" }];
  markUsed("g6", "poolA", ["shared"]);
  const stillFreeInB = filterUnused("g6", "poolB", itemsA);
  ok(stillFreeInB.length === 1, "marking an id used in poolA does not exclude it from poolB (same gameId, different pool)");

  const itemsC = [{ id: "shared" }];
  markUsed("g7", "poolA", ["shared"]); // different gameId, same pool name as g6
  const stillFreeAcrossGames = filterUnused("gDifferent", "poolA", itemsC);
  ok(stillFreeAcrossGames.length === 1, "marking an id used in one gameId does not exclude it in a different gameId");
}

// ── markUsed with no ids is a safe no-op ──────────────────────────────────────
{
  const items = [{ id: "z" }];
  markUsed("g8", "p1", []);
  markUsed("g8", "p1", null);
  markUsed("g8", "p1", undefined);
  const still = filterUnused("g8", "p1", items);
  ok(still.length === 1, "markUsed with empty/null/undefined ids never excludes anything");
}

// ── resetNight() clears ALL games/pools, not just one ─────────────────────────
{
  markUsed("gA", "p1", ["1"]);
  markUsed("gB", "p2", ["2"]);
  resetNight();
  const a = filterUnused("gA", "p1", [{ id: "1" }]);
  const b = filterUnused("gB", "p2", [{ id: "2" }]);
  ok(a.length === 1 && a[0].id === "1", "resetNight() clears exclusion for gameA");
  ok(b.length === 1 && b[0].id === "2", "resetNight() clears exclusion for gameB (a DIFFERENT game)");
}

// ── items without an .id are tolerated (filtered defensively, not crashed) ───
{
  const items = [{ id: "ok" }, { notAnId: true }, null];
  let threw = false;
  let result;
  try { result = filterUnused("g9", "p1", items); } catch { threw = true; }
  ok(!threw, "filterUnused tolerates malformed items (missing .id, null) without throwing");
  ok(Array.isArray(result), "still returns an array when input contains malformed items");
}

console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
if (fail > 0) process.exit(1);
