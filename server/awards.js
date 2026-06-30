// server/awards.js
// Night-end AWARDS computation (the ceremony superlatives). PURE functions — no I/O,
// deterministic, unit-tested. Fed by an in-memory accumulator the GameManager fills as
// each game ends (placements + per-game stat counters), so awards survive a DB outage.
//
// Design (from the Jackbox-expert spec, see memory night-awards-spec):
//   • Each award = pick a winner by max/min of a stat, with explicit tiebreaks.
//   • Funny-bad awards have a `min` qualifying threshold — if nobody qualifies, the award
//     is DROPPED (never shown empty).
//   • DEDUPE: once a player holds an award, they're excluded from the NEXT minor award so
//     the spotlight spreads (the marquee Campeón/Farolillo/Subcampeón ignore dedupe).
//   • Deterministic tiebreak fallback = earliest joinIndex, so re-renders are stable.
//
// Shape of the accumulator (nightStats):
//   {
//     players: [{ id, name, character, color, isPablo, joinIndex }],
//     games:   [{ game, placements: { playerId: place(1..N) } }],   // one per finished game
//     stats:   { playerId: { statKey: number, ... } },              // summed across games
//   }
// Output: [{ key, title, subtitle, winnerId, value, kind:"good"|"bad"|"crown" }]

// ── award catalog ────────────────────────────────────────────────────────────
// stat   : the stat field to rank on (or a derived "@..." virtual, computed below)
// dir    : "max" | "min"
// min    : (optional) winner's value must be ≥ this to qualify, else drop the award
// kind   : "crown" (winner/runner) | "good" | "bad" (funny-bad)
// game   : label for the subtitle
// fmt    : (optional) (value)=>string for a funny number line; omit to hide the number
const CATALOG = [
  // ── per-game: good ──
  { key: "best_liar",    title: "Mentiroso Mayor",   game: "El Cousón",      stat: "lieFools",      dir: "max", min: 1, kind: "good", fmt: (v) => `engañó ${v} ${v === 1 ? "vez" : "veces"}` },
  { key: "detective",    title: "Detective de Couso", game: "El Cousón",     stat: "truthFinds",    dir: "max", min: 1, kind: "good", fmt: (v) => `${v} verdades` },
  { key: "quickdraw",    title: "Gatillo Fácil",      game: "El Cousón",     stat: "fastestTruthMs", dir: "min", kind: "good", fmt: (v) => `${(v / 1000).toFixed(1)}s` },
  { key: "divisive",     title: "El Más Divisivo",    game: "Divide a Couso", stat: "splitDistance", dir: "min", kind: "good" },
  { key: "bigbrain",     title: "La Mente",           game: "Cous-Orden",     stat: "orderError",    dir: "min", kind: "good" },
  { key: "troll",        title: "El Troll",           game: "Sobrevive a Couso", stat: "twistVotes", dir: "max", min: 1, kind: "good", fmt: (v) => `${v} votos` },
  { key: "opinador",     title: "Rey de las Opiniones", game: "La Cousa Mayor", stat: "roundsAdvanced", dir: "max", min: 1, kind: "good" },
  { key: "highroller",   title: "El Apostador",       game: "La Cousa Mayor", stat: "betWinnings",   dir: "max", min: 1, kind: "good" },
  { key: "artist",       title: "El Artista",         game: "Couso K.O.",     stat: "shirtVotes",    dir: "max", min: 1, kind: "good", fmt: (v) => `${v} votos` },
  { key: "wordsmith",    title: "Pluma de Oro",       game: "Couso K.O.",     stat: "sloganVotes",   dir: "max", min: 1, kind: "good", fmt: (v) => `${v} votos` },
  // ── per-game: funny-bad (each needs ≥1 to qualify) ──
  { key: "cheater",      title: "El Tramposo",        game: "El Cousón",      stat: "trampas",       dir: "max", min: 1, kind: "bad", fmt: (v) => `${v} ${v === 1 ? "trampa" : "trampas"}` },
  { key: "capitanobvio", title: "Capitán Obvio",      game: "Divide a Couso", stat: "landslidePct",  dir: "max", min: 80, kind: "bad", fmt: (v) => `${Math.round(v)}% de acuerdo` },
  { key: "perdido",      title: "Perdido del Todo",   game: "Cous-Orden",     stat: "worstOrderError", dir: "max", min: 1, kind: "bad" },
  { key: "buried",       title: "El Enterrado",       game: "Sobrevive a Couso", stat: "gotBuried",  dir: "max", min: 1, kind: "bad", fmt: (v) => `enterrado ${v}x` },
  { key: "earlyout",     title: "Eliminado Pronto",   game: "La Cousa Mayor", stat: "firstRoundOuts", dir: "max", min: 1, kind: "bad" },
  { key: "worstshirt",   title: "La Peor Camiseta",   game: "Couso K.O.",     stat: "zeroVoteShirts", dir: "max", min: 1, kind: "bad", fmt: (v) => `${v} sin votos` },
  // ── cross-game (derived virtuals, computed in deriveStats) ──
  { key: "constant",     title: "El Constante",       game: "toda la noche",  stat: "@negPlaceVar", dir: "max", kind: "good" },
  { key: "comeback",     title: "Rey de la Remontada", game: "toda la noche", stat: "@comeback",    dir: "max", min: 1, kind: "good", fmt: (v) => `+${v} puestos` },
  { key: "erratic",      title: "El Veleta",          game: "toda la noche",  stat: "@placeSpread", dir: "max", min: 2, kind: "bad" },
  { key: "neverwon",     title: "Nunca Ganó Nada",    game: "toda la noche",  stat: "@neverWon",    dir: "max", min: 1, kind: "bad" },
];

/** Build a per-player derived-stat table (real counters + cross-game "@" virtuals). */
function deriveStats(nightStats) {
  const { players, games, stats } = nightStats;
  const N = players.length;
  const out = new Map(); // id -> { ...stats, @virtuals }
  for (const p of players) {
    const base = { ...(stats[p.id] || {}) };
    // collect this player's placements across games, in game order
    const places = games.map((g) => g.placements?.[p.id]).filter((x) => typeof x === "number");
    const wins = places.filter((x) => x === 1).length;
    if (places.length) {
      const mean = places.reduce((a, b) => a + b, 0) / places.length;
      const variance = places.reduce((a, b) => a + (b - mean) ** 2, 0) / places.length;
      base["@negPlaceVar"] = -variance; // max(-variance) = most consistent
      base["@placeSpread"] = Math.max(...places) - Math.min(...places);
      // comeback: avg placement first half vs second half (lower place = better → improvement is positive)
      const half = Math.floor(games.length / 2);
      const firstHalf = games.slice(0, half).map((g) => g.placements?.[p.id]).filter((x) => typeof x === "number");
      const secondHalf = games.slice(half).map((g) => g.placements?.[p.id]).filter((x) => typeof x === "number");
      if (firstHalf.length && secondHalf.length) {
        const a = firstHalf.reduce((s, x) => s + x, 0) / firstHalf.length;
        const b = secondHalf.reduce((s, x) => s + x, 0) / secondHalf.length;
        base["@comeback"] = Math.round((a - b) * 10) / 10; // positive = improved (moved toward 1st)
      }
      // never won = qualifies if they played all games and never placed 1st
      base["@neverWon"] = (places.length === games.length && wins === 0 && games.length >= 2) ? places.length : 0;
    }
    out.set(p.id, base);
  }
  return out;
}

/**
 * Compute the night's awards. PURE + deterministic.
 * @param {object} nightStats  the accumulator (see top-of-file shape)
 * @param {Array}  standings   final standings [{id,name,score,...}] sorted score desc (the leaderboard)
 * @param {string} winnerId    the crowned night winner
 * @returns {Array<{key,title,subtitle,winnerId,winnerName,value,kind}>}
 */
export function computeAwards(nightStats, standings, winnerId) {
  if (!nightStats || !Array.isArray(nightStats.players) || !nightStats.players.length) return [];
  const players = nightStats.players;
  const byId = new Map(players.map((p) => [p.id, p]));
  const joinIndex = (id) => (byId.get(id)?.joinIndex ?? 999);
  const derived = deriveStats(nightStats);
  const awarded = new Set(); // playerIds already holding an award (for dedupe of minor ones)
  const out = [];

  // helper: pick the winner of one catalog entry. `dedupe` PREFERS un-awarded players to
  // spread the spotlight, but never DROPS an otherwise-valid award: if every qualifier is
  // already awarded, fall back to the true (possibly-repeat) winner. Two passes.
  const pickPass = (entry, skipAwarded) => {
    let best = null; // {id, value}
    for (const p of players) {
      if (skipAwarded && awarded.has(p.id)) continue;
      const v = derived.get(p.id)?.[entry.stat];
      if (typeof v !== "number" || Number.isNaN(v)) continue;
      if (entry.min !== undefined && v < entry.min) continue; // qualifying threshold
      if (!best) { best = { id: p.id, value: v }; continue; }
      const better = entry.dir === "min" ? v < best.value : v > best.value;
      const tie = v === best.value;
      if (better || (tie && joinIndex(p.id) < joinIndex(best.id))) best = { id: p.id, value: v };
    }
    return best;
  };
  const pick = (entry, { dedupe }) =>
    (dedupe ? pickPass(entry, true) : null) || pickPass(entry, false);

  const mk = (entry, winId, value) => ({
    key: entry.key, title: entry.title, subtitle: entry.game,
    winnerId: winId, winnerName: byId.get(winId)?.name || "?",
    value: entry.fmt ? entry.fmt(value) : null, raw: value, kind: entry.kind,
  });

  // 1) CROWN awards first (winner + last place + runner-up) — they ignore dedupe but seed it.
  // Campeón = the crowned winner (or top of standings).
  const champId = winnerId || standings?.[0]?.id || players[0].id;
  out.push({ key: "champion", title: "Campeón de la Noche", subtitle: "toda la noche",
    winnerId: champId, winnerName: byId.get(champId)?.name || "?", value: null, raw: null, kind: "crown" });
  awarded.add(champId);
  // Farolillo Rojo = highest sum of placements (overall last). Fall back to bottom of standings.
  let farolId = null, farolWorst = -1;
  for (const p of players) {
    const places = nightStats.games.map((g) => g.placements?.[p.id]).filter((x) => typeof x === "number");
    if (!places.length) continue;
    const sum = places.reduce((a, b) => a + b, 0);
    if (sum > farolWorst || (sum === farolWorst && joinIndex(p.id) < joinIndex(farolId))) { farolWorst = sum; farolId = p.id; }
  }
  if (!farolId && standings?.length) farolId = standings[standings.length - 1].id;
  if (farolId && farolId !== champId) {
    out.push({ key: "farolillo", title: "Farolillo Rojo", subtitle: "el Couson de la noche",
      winnerId: farolId, winnerName: byId.get(farolId)?.name || "?", value: null, raw: null, kind: "bad" });
    awarded.add(farolId);
  }
  // Subcampeón = 2nd in standings (if distinct + exists)
  const runnerId = standings?.[1]?.id;
  if (runnerId && !awarded.has(runnerId)) {
    out.push({ key: "runnerup", title: "Subcampeón", subtitle: "toda la noche",
      winnerId: runnerId, winnerName: byId.get(runnerId)?.name || "?", value: null, raw: null, kind: "crown" });
    awarded.add(runnerId);
  }

  // 2) the rest of the catalog, dedupe ON so the spotlight spreads. Good before bad so the
  //    nicer awards get first pick of un-awarded players.
  const rest = [...CATALOG].sort((a, b) => (a.kind === "good" ? -1 : 1) - (b.kind === "good" ? -1 : 1));
  for (const entry of rest) {
    const best = pick(entry, { dedupe: true });
    if (!best) continue; // nobody qualified → drop the award (never shown empty)
    out.push(mk(entry, best.id, best.value));
    awarded.add(best.id);
  }

  return out;
}

// Export the catalog for tests/inspection.
export const AWARD_CATALOG = CATALOG;
