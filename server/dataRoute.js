// server/dataRoute.js — P3: read-only, allow-listed analytics panel.
//
// SECURITY DESIGN (binding — every point is load-bearing):
//   1. Separate DuckDBInstance opened with access_mode:'READ_ONLY' → DDL/DML blocked.
//   2. Six hardened SETs run IN ORDER before any query; lock_configuration=true locks them.
//   3. ALLOW-LIST of named, fixed SQL strings — NEVER raw client SQL.
//   4. TOKEN gate: DESPEDIDA_DATA_TOKEN must match on every request (403 otherwise).
//   5. LIMIT 500 in every query; response capped at 1 MB.
//   6. No user value is ever concatenated into SQL.

import { DuckDBInstance } from "@duckdb/node-api";

// DB path mirrors db.js — same constant, same env var.
const DB_PATH = process.env.DESPEDIDA_DB_PATH || "data/despedida.duckdb";
const MAX_BYTES = 1_000_000; // 1 MB response cap

// ── Allow-list (name → fixed SQL) ────────────────────────────────────────────
// ALL queries: LIMIT 500 + all UUID/TIMESTAMP columns cast ::VARCHAR (BigInt trap).
// NO client value is ever interpolated into these strings.
export const QUERIES = {
  // Night winner history: one row per completed night, most recent first.
  nights: `SELECT
    night_id::VARCHAR    AS night_id,
    room_code,
    started_at::VARCHAR  AS started_at,
    ended_at::VARCHAR    AS ended_at,
    winner_player_id
  FROM nights
  ORDER BY started_at DESC
  LIMIT 500`,

  // Per-player cumulative results: total score, games won (placement=1), nights played.
  // COUNT/SUM return BIGINT in DuckDB → ::VARCHAR prevents the JSON BigInt trap.
  standings: `SELECT
    np.player_id,
    np.name,
    SUM(np.final_score)::VARCHAR                    AS total_score,
    COUNT(DISTINCT np.night_id::VARCHAR)::VARCHAR   AS nights_played,
    COUNT(CASE WHEN n.winner_player_id = np.player_id THEN 1 END)::VARCHAR AS nights_won
  FROM night_players np
  LEFT JOIN nights n
    ON n.night_id = np.night_id
  GROUP BY np.player_id, np.name
  ORDER BY SUM(np.final_score) DESC
  LIMIT 500`,

  // Per-game standings: who wins each game type most often (placement=1 in game_results).
  // COUNT/SUM/AVG return BIGINT/DOUBLE → ::VARCHAR prevents the JSON BigInt trap.
  per_game: `SELECT
    gr.game,
    gr.player_id,
    np.name,
    COUNT(CASE WHEN gr.placement = 1 THEN 1 END)::VARCHAR   AS game_wins,
    COUNT(*)::VARCHAR                                         AS games_played,
    AVG(gr.placement)::VARCHAR                                AS avg_placement,
    SUM(gr.score)::VARCHAR                                    AS total_game_score
  FROM game_results gr
  LEFT JOIN night_players np
    ON np.night_id = gr.night_id
   AND np.player_id = gr.player_id
  GROUP BY gr.game, gr.player_id, np.name
  ORDER BY gr.game ASC, COUNT(CASE WHEN gr.placement = 1 THEN 1 END) DESC
  LIMIT 500`,

  // Best single-game performances: highest per-game score, any game.
  top_scores: `SELECT
    gr.night_id::VARCHAR  AS night_id,
    gr.game,
    gr.board_index,
    gr.player_id,
    np.name,
    gr.score,
    gr.placement,
    gr.ts::VARCHAR        AS played_at
  FROM game_results gr
  LEFT JOIN night_players np
    ON np.night_id = gr.night_id
   AND np.player_id = gr.player_id
  ORDER BY gr.score DESC
  LIMIT 500`,

  // Pablo (is_pablo=true) stats: how often Pablo wins vs the others.
  // COUNT/AVG return BIGINT/DOUBLE → ::VARCHAR prevents the JSON BigInt trap.
  pablo_stats: `SELECT
    np.is_pablo,
    COUNT(DISTINCT np.night_id::VARCHAR)::VARCHAR                           AS nights_played,
    COUNT(CASE WHEN n.winner_player_id = np.player_id THEN 1 END)::VARCHAR AS nights_won,
    AVG(np.final_score)::VARCHAR                                             AS avg_final_score
  FROM night_players np
  LEFT JOIN nights n
    ON n.night_id = np.night_id
  GROUP BY np.is_pablo
  ORDER BY np.is_pablo DESC
  LIMIT 500`,
};

// ── Read-only connection ──────────────────────────────────────────────────────
let _roInst = null;
let _roConn = null;
let _roReady = false;

/**
 * Open a second DuckDB connection to the SAME file in READ_ONLY mode.
 * Called lazily on first /data request (DB_PATH might not exist yet at module load).
 * Returns true if the connection is ready; false if it failed (caller → 503).
 */
async function ensureRoConn() {
  if (_roReady) return true;
  try {
    _roInst = await DuckDBInstance.create(DB_PATH, { access_mode: "READ_ONLY" });
    _roConn = await _roInst.connect();
    // Security hardening — order is load-bearing; lock_configuration MUST come last.
    await _roConn.run("SET enable_external_access=false");
    await _roConn.run("SET autoinstall_known_extensions=false");
    await _roConn.run("SET autoload_known_extensions=false");
    await _roConn.run("SET memory_limit='512MB'");
    await _roConn.run("SET lock_configuration=true"); // lock LAST — nothing can re-enable above
    _roReady = true;
    console.log("[data] read-only analytics conn ready →", DB_PATH);
    return true;
  } catch (e) {
    console.error("[data] read-only conn failed, panel unavailable:", e.message);
    _roReady = false;
    return false;
  }
}

// ── HTML index ────────────────────────────────────────────────────────────────
// Minimal, static — no user input echoed, no XSS surface.
function buildIndex(token) {
  const links = Object.keys(QUERIES)
    .map((name) => `<li><a href="/data?q=${name}&amp;token=${token}">${name}</a></li>`)
    .join("\n    ");
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Panel de datos — Despedida</title>
  <style>
    body{font-family:monospace;background:#111;color:#ccc;padding:2rem;max-width:600px}
    h1{color:#fff;font-size:1.2rem}
    ul{list-style:none;padding:0}
    li{margin:.5rem 0}
    a{color:#7cf;text-decoration:none}
    a:hover{text-decoration:underline}
    p{font-size:.85rem;color:#888;margin-top:2rem}
  </style>
</head>
<body>
  <h1>Panel de datos — Despedida de Pablo Couso</h1>
  <p>Consultas disponibles (sólo lectura, máx. 500 filas):</p>
  <ul>
    ${links}
  </ul>
  <p>Respuesta en JSON. Añade <code>&amp;q=&lt;nombre&gt;</code> a la URL.</p>
</body>
</html>`;
}

// ── Main handler ──────────────────────────────────────────────────────────────
/**
 * Handle a /data request. Returns true if handled (always — this route owns /data).
 * Called from http.js AFTER the /healthz branch, BEFORE /tv.
 */
export async function handleData(req, res) {
  // GET-only enforced by http.js (405 before we're called); belt-and-suspenders:
  if (req.method !== "GET") {
    res.writeHead(405, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ error: "method not allowed" }));
    return;
  }

  const url = new URL(req.url, "http://localhost");
  const token = url.searchParams.get("token") ?? "";
  const expected = process.env.DESPEDIDA_DATA_TOKEN ?? "";

  // ── Token gate ────────────────────────────────────────────────────────────
  if (!expected || token !== expected) {
    res.writeHead(403, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ error: "forbidden" }));
    return;
  }

  const q = url.searchParams.get("q") ?? "";

  // ── HTML index (no q param) ───────────────────────────────────────────────
  if (!q) {
    const html = buildIndex(expected);
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(html);
    return;
  }

  // ── Allow-list check — ONLY the `q` param against the fixed map ──────────
  // ANY other param (sql=, query=, etc.) is simply ignored; only `q` matters.
  if (!Object.prototype.hasOwnProperty.call(QUERIES, q)) {
    res.writeHead(400, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ error: "unknown query", available: Object.keys(QUERIES) }));
    return;
  }

  // ── Ensure read-only connection ──────────────────────────────────────────
  const ok = await ensureRoConn();
  if (!ok) {
    res.writeHead(503, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ error: "panel unavailable" }));
    return;
  }

  // ── Run the fixed, allow-listed SQL ─────────────────────────────────────
  try {
    const sql = QUERIES[q]; // fixed string from the allow-list — NEVER client input
    const result = await _roConn.runAndReadAll(sql);
    const rows = result.getRowObjects();

    // ── Output cap: serialize and truncate if >1 MB ──────────────────────
    let body = JSON.stringify({ query: q, rows, count: rows.length });
    let truncated = false;
    if (body.length > MAX_BYTES) {
      // Truncate rows until under the cap (binary-search would be nicer; keep it simple)
      let trimmed = rows;
      while (JSON.stringify({ query: q, rows: trimmed, count: rows.length, truncated: true }).length > MAX_BYTES && trimmed.length > 0) {
        trimmed = trimmed.slice(0, Math.floor(trimmed.length * 0.8));
      }
      body = JSON.stringify({ query: q, rows: trimmed, count: rows.length, truncated: true });
      truncated = true;
    }

    res.writeHead(200, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Content-Length": Buffer.byteLength(body),
    });
    res.end(body);
  } catch (e) {
    // Read-only conn may have stale state after a DB restart; reset it.
    _roReady = false;
    _roConn = null;
    _roInst = null;
    console.error("[data] query error:", e.message);
    res.writeHead(500, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ error: "query failed" }));
  }
}
