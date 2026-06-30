# Plan — DuckDB integration (content source + analytics + crash-recovery + query panel)

> Goal: DuckDB backs 4 roles — (A) night analytics, (B) the SINGLE SOURCE of game content,
> (C) crash-recovery state snapshots + startup resume, (D) a read-only /data query panel —
> WITHOUT ever breaking gameplay (graceful degradation to the JSON banks on any DB failure),
> all 6 game suites staying green. Gear: FULL (new native dep, embedded DB as content source +
> persistence, ≥3 phases, touches the critical content path of all 6 games).

## Expert team (researched 2026-06-29)
1. Embedded-DB / DuckDB-Node architect — agent `a2114ad9ee7b795f4`
2. Server content & state integration engineer — agent `a4eb933425bc536c6`
3. App-security & dependency engineer (security seat) — agent `a21f23bdd047591c7`

---

## Step 4 — Conflicts, scope, surprises, and the decisions that are YOURS

### STRONG CONVERGENCE (all three agree — settled, low-risk)
- **Package = `@duckdb/node-api@1.5.4-r.1`** (the maintained Neo client; legacy `duckdb` is sunset). Its binary is an **N-API `.node` prebuilt add-on → ABI-stable across Node majors → Node 25 needs NO recompile / NO `engines` gate / NO build-from-source.** darwin-arm64 prebuilt ships via platform-specific optionalDependencies (esbuild-style).
- **Content storage = a whole-doc `JSON` column** (`banks(game VARCHAR PK, doc JSON, updated_at)`), NOT shredded/relationalized columns. The 6 banks are genuinely distinct (bracketeering has NO `items` key; survive's items are `_block/note/prompts`) — only a whole-doc store round-trips identically. `bankFor` does `SELECT doc WHERE game=? → JSON.parse` → byte-identical object. **This resolves the relationalize-vs-preserve tension: store JSON (preserve the object) AND you can still `json_extract` for analytics queries.**
- **`bankFor(gameId)` must return a byte-identical object → ZERO game-module changes.** The game's only door is `ctx.bank()`→`bankFor()` + `ctx.config` (captured once, context.js:205-206); 60+ deep call sites across the 6 modules. A parity test `deepEqual(db.getBank(g), JSON.parse(file))` ×6 is the regression gate. `bankFor` falls back to the cached JSON on any DB failure/null.
- **Snapshot (role C) + analytics (role A) writes fire from ONE chokepoint: the tail of `_setPhase` (GameManager.js:263, after the broadcast)**, as **fire-and-forget** `void db.x(...).catch(e => console.error(...))`. CRITICAL (Node 15+ crashes the process on an unhandled rejection): every DB call from the event loop MUST `.catch()` at the call site AND the DB layer must NEVER throw synchronously. Matches the codebase's existing defensive style (repushTV try/catch, safeLobby swallow).
- **Graceful degradation = a `server/db.js` module** owning one instance+connection, an `async initDb()` (try `DuckDBInstance.fromCache(path)` → `dbReady=true`; on ANY throw → log, `dbReady=false`, return), a `tryDB(fn, fallback)` wrapper, and a `SIGINT/SIGTERM` → `closeSync()` (flush WAL). Content reads fall back to JSON; analytics/snapshots no-op when `!dbReady`. **A DB failure never crashes the party.**
- **`/data` = an ALLOW-LIST of named pre-written read-only queries — NEVER raw client SQL.** `GET /data?q=<name>` → a hardcoded `{name→SQL}` map; unknown name → 400; client values only via prepared-statement params. Slots into `serveStatic()` before the asset block (~http.js:111), GET-only (405s non-GET already), `application/json` + `no-store`.
- **Security hard requirements (binding):** (1) the `/data` connection opened `access_mode=READ_ONLY` + `SET enable_external_access=false` + extensions off + `memory_limit='512MB'` + `lock_configuration=true` (so a query can't re-enable anything, and can't read arbitrary files). (2) PIN EXACT versions (no `^`) for `@duckdb/node-api` + `@duckdb/node-bindings`, commit the lockfile w/ integrity hashes, `npm ci`, verify it never resolves to the malicious `1.3.3` (CVE-2025-59037). (3) DB file at `data/despedida.duckdb` — OUTSIDE `dist/` (else the path-traversal guard, which keeps you INSIDE distDir, would include the DB), path is a server constant, never from a request. (4) `data/` → `.gitignore` (absent today).

### ⚑ THE SCOPE DECISION — role C depth (this needs YOUR call)
**Mid-GAME crash recovery is effectively impossible without rewriting all 6 game modules.** The live round's
state (`this._state`: lies/votes/dilemmas/bracket tree) + timers live on the **singleton module + `_ctx`,
NOT on the Room**. `_setPhase` only fires on phase BOUNDARIES, so a crash *during* "write"/"vote" loses the
sub-state regardless. Resuming INTO `phase=GAME` would be a dead game (no module init, onIntent early-returns).

**D1 — What does "resume the night" mean?**
- (A) **NIGHT-level recovery (recommended by Expert 2).** Snapshot + restore scores/roster/Cousos/board
  position. On resume, COERCE a GAME/INTRO/TUTORIAL/SCOREBOARD snapshot down to **GAME_SELECT** — the host
  re-picks the next game. The NIGHT survives (standings + everyone's Couso + who's winning); the one
  in-progress ROUND is dropped back to the board. Cheap, safe, no module changes.
- (B) **Full mid-round recovery.** Persist each module's `this._state` + remaining timer deadlines → a large
  new contract on all 6 game modules (touches the critical path again). Buys recovering a half-played round.
  High risk + high effort, the opposite of "robustness for the party."

**D2 — Resume UX (how the host is offered the resume):**
- (A) **Host TV prompt** ("¿Retomar la noche anterior? / Empezar de cero") — a small new TV choice, gated on
  `loadSnapshot()` returning non-null. Clear, but a tiny bit of new TV scene work.
- (B) **Auto-restore silently** if a recent snapshot exists (no prompt) — simpler, but the host can't choose a
  fresh start without clearing the DB.
- (C) **No auto-resume yet** — snapshots are WRITTEN (the data persists) but startup resume is deferred; you
  recover manually later. Lowest risk for role C now.

### Gaps no expert fully owned (I'll cover in v1)
- **PII / retention** (Expert 3 flagged, nobody owns): player names + 18+ answers stored. v1 adds a note +
  an easy wipe (delete `data/despedida.duckdb`) + caps `/data` output (LIMIT 500 + byte cap). Who wipes +
  whether to auto-rotate after the night → minor, I'll default to "manual wipe + documented."
- **`/data` localhost-only vs LAN** (Expert 3 open Q): the allow-list is safe LAN-wide, but if the panel is
  only opened on the host laptop, binding it localhost-only removes guest exposure. v1 default: serve on the
  existing port (LAN) since it's allow-listed + read-only; note the localhost option.
- **The Node-25 binary smoke test** (Expert 1 open Q): couldn't confirm an explicit "Node 25 tested" string;
  N-API makes it work by design. v1 makes a 1-line install+import smoke test the FIRST gate of phase 1.

### Surprising findings (mostly de-risking)
- **The binary works on Node 25 by design** (N-API ABI stability) — the scariest unknown (native compile on
  bleeding-edge Node) evaporates. ✅
- **Whole-doc JSON gives BOTH** the byte-identical `bankFor` object AND queryability (`json_extract`) — the
  conflict I expected (relationalize vs preserve) dissolves. ✅
- **One chokepoint (`_setPhase`)** covers every phase transition for both snapshots + analytics. ✅
- **This package was a REAL supply-chain target** (CVE-2025-59037, wallet-drainer in `1.3.3`) — so the
  pin+lockfile+`npm ci` discipline isn't bureaucratic, it's load-bearing. ⚠️
- **Content swap is genuinely zero-risk to gameplay** IF the object is byte-identical — the parity test makes
  that falsifiable, and `bankFor` falls back to JSON if the DB is even slightly off. ✅

---

## Step 4 — DECISIONS (resolved by the user 2026-06-29)
- **D1 → NIGHT-level recovery** (Expert 2's recommendation). Snapshot restores scores/roster/Cousos/board
  position; on resume a GAME/INTRO/TUTORIAL/SCOREBOARD snapshot is COERCED to GAME_SELECT (host re-picks).
  The night survives; the in-progress round is dropped to the board. NO game-module changes for persistence.
- **D2 → Resume via a TV prompt** ("¿Retomar la noche anterior? / Empezar de cero"), gated on `loadSnapshot()`
  returning a recent non-null snapshot. A small new TV choice surface.
- **Order:** finish THIS plan (v1→v2 + greenlight) before the separate 6-game Chrome-connector E2E (queued next:
  6 subagents, each driving TV+phones over real sockets through a full round with per-phase assertions).

---

# v1 PLAN

## Goal
DuckDB backs content (single source, byte-identical bankFor), append-only night analytics, night-level
crash-recovery snapshots with a TV resume prompt, and a read-only allow-listed /data panel — with a
hard graceful-degradation fallback to the JSON banks, all 6 game suites (878 tests) staying green.

## Current state (verified, file:line)
- Content: `server/content.js` loadContent/bankFor (returns the parsed object)/resolveTokens; called once at
  `server/index.js:43`. Game door: `ctx.bank()`→bankFor + `ctx.config` captured once (context.js:205-206);
  60+ deep call sites across `server/games/*.js`. Banks: `content/banks/*.json` (6 distinct shapes).
- State: `Room` (Room.js:11-27) + `Player` (Player.js:9-24). Phase chokepoint `_setPhase` (GameManager.js:256-264).
  In-round state lives on the singleton module's `this._state` + `_ctx` (NOT the Room) → not snapshot-able.
- HTTP: `server/http.js` serveStatic (path-traversal guard :119-121); `/data` slots before the asset block.
- No DB, no `data/`, Node v25.8.2. `@duckdb/node-api@1.5.4-r.1` (official, N-API prebuilt, darwin-arm64 ships).

## Phases (vertical slices; each independently shippable + verified + committed)

### P1 — DB foundation + CONTENT as single source (walking skeleton)
**Changes:** add `@duckdb/node-api` + `@duckdb/node-bindings` PINNED EXACT (no `^`) to package.json; `npm ci`-clean
lockfile w/ integrity hashes; verify not `1.3.3`. New `server/db.js`: one `DuckDBInstance.fromCache("data/despedida.duckdb")`
+ connection, `async initDb()` (try → `dbReady=true`; ANY throw → log + `dbReady=false`), `tryDB(fn,fallback)`,
`SIGINT/SIGTERM`→`closeSync()`. Schema: `banks(game VARCHAR PK, doc JSON, updated_at TIMESTAMP)`. A `scripts/seed-banks.mjs`
loads the 6 JSON files into `banks` (idempotent upsert). `server/content.js` `bankFor` becomes: `tryDB(() => getBankFromDb(g), _banks[g])`
where getBankFromDb does `SELECT doc WHERE game=$g → JSON.parse`. `initDb()` awaited at `index.js:43` before loadContent's role shifts; `data/`→`.gitignore`.
**Why first:** it's the foundation + the highest-risk (binary on Node 25, the content swap). Prove it end-to-end before anything builds on it.
**Risk:** MED-HIGH (new native dep + the content path). Primary risk: the binary doesn't load on Node 25, OR the round-trip is lossy. Mitigated by the smoke test (gate 0) + the parity test + the JSON fallback.
**Diff:** ~180 lines. **Drives:** Expert 1 reqs 1-2,5; Expert 2 req 1.

### P2 — ANALYTICS (append-only night logging, off the hot path)
**Changes:** schema `nights`/`night_players`/`game_results` (Expert 1 req 3). `db.logEvent(...)`/`db.startNight`/`db.endNight`
(fire-and-forget, `void ....catch()`, no-op when `!dbReady`). Hook the tail of `_setPhase` (GameManager.js:263) + the
scoreboard/ceremony to log: night start (on first START_GAME), per-player Couso pick, per-game results+placements,
the winner. NEVER awaited; NEVER rejects into the loop.
**Why second:** pure addition on the P1 foundation; cannot affect gameplay; gives data for the /data panel (P3).
**Risk:** LOW. Primary risk: a write rejecting into the ws loop. Mitigated by the `void ....catch()` contract + a misuse test (a logEvent that rejects must not crash).
**Diff:** ~150 lines. **Drives:** Expert 2 reqs 2-3.

### P3 — /data QUERY PANEL (read-only, allow-listed)
**Changes:** a 2nd DuckDB connection opened `access_mode=READ_ONLY` + `SET enable_external_access=false` + extensions
off + `memory_limit='512MB'` + `lock_configuration=true`. `server/dataRoute.js`: a hardcoded `{name→SQL}` allow-list
(historical standings, top-fooling lies, per-Couso stats, night list) each `LIMIT 500`; `GET /data?q=<name>` → JSON;
unknown name → 400; a minimal HTML index at `/data` listing the queries. Wired into `serveStatic` before the asset block
(http.js ~:111), GET-only, `no-store`. Client values (if any) only via prepared params.
**Why third:** needs P2's tables to query; isolated read-only surface.
**Risk:** LOW-MED (a public-ish route). Primary risk: arbitrary SQL/file read. Mitigated by the allow-list + READ_ONLY + enable_external_access=false + the misuse tests (`?sql=`, `?q=DROP…`, a read_csv attempt all → 400/error, zero state change).
**Diff:** ~160 lines. **Drives:** Expert 3 reqs 1-2,4-5.

### P4 — CRASH-RECOVERY snapshots + TV resume prompt (night-level, D1+D2)
**Changes:** schema `snapshots(night_id, room_code, phase, board_index, characters_locked, host_id, players JSON, saved_at)`.
`db.saveSnapshot(serializeRoom(room))` at the tail of `_setPhase` (fire-and-forget). `serializeRoom` = room scalars +
`players.map(toPersist)` (id/token/name/joinIndex/score/coins/character/isPablo — NOT transport state). On boot:
`db.loadSnapshot()` (most recent); if non-null + recent, the TV shows a "¿Retomar / De cero?" prompt (new tiny TV surface
or reuse the broken-room/an overlay). On "retomar": `hydrateRoom(rm, snap)` reconstructs Room + Players (connected=false
until token-RESUME) + restores `_joinSeq` above max joinIndex + COERCES phase to GAME_SELECT (never GAME). On "de cero":
clear/ignore the snapshot. Phones reconnect by token (existing lifecycle).
**Why last:** the fiddliest (rehydration + a new TV prompt); depends on the snapshot schema + builds on the 727f6a6 reconnect work; lowest-value-if-cut so it's safe to land last.
**Risk:** MED. Primary risk: resuming into a dead GAME phase, or a rehydrated room with stale `_joinSeq`/all-disconnected players. Mitigated by the phase-coercion + the rehydration tests + `connectedPlayers()` tolerance.
**Diff:** ~280 lines (flag: if the TV prompt scene pushes it over ~400, split the server rehydration from the TV prompt). **Drives:** D1, D2, Expert 2 reqs 4-5.

## Math/scale sanity
- Tests: 878 game-suite + the arcade suites today → each phase ADDS tests, never removes; ≥ that green after each phase.
- Write volume: ~10 phase transitions/night × (1 snapshot + a few analytics rows) = ~dozens of sub-ms writes/night — trivially within an embedded DB, and all off the hot path.
- /data: LLIMIT 500 + 512MB memory cap + read-only → a single query can't OOM the party process.
- Content read: bankFor is called once per game at context construction (context.js:205) → 6 reads/night, cached in the module after; the DB read is not on any per-frame path.

## Threat model (P1 new dep; P3 input route + DB file)
- **Spoofing/privilege:** a guest phone GETs `/data` — it's read-only + allow-listed, returns only the same data already on the TV. Covered by: P3 misuse test (unknown `q`→400) + the READ_ONLY connection.
- **Tampering/injection:** `?sql=`/`?q=DROP TABLE`/multi-statement/`read_csv('/etc/passwd')` → MUST be rejected/error, zero state change. Covered by: P3 misuse tests + allow-list + enable_external_access=false + lock_configuration.
- **Supply-chain (the real one):** a malicious dep version (CVE-2025-59037, `1.3.3` wallet-drainer). Covered by: P1 gate — pin exact, commit lockfile w/ integrity, `npm ci`, assert resolved ≠ 1.3.3 + `npm audit` clean.
- **Info-disclosure/PII:** player names + 18+ answers in the DB. Covered by: DB outside dist/ (no static-serve), `/data` LIMIT 500 + byte cap, a documented manual wipe (`rm data/despedida.duckdb`).
- **Path traversal to the .duckdb:** DB outside `dist/` so the static guard (keeps you INSIDE distDir) can't reach it; path is a server constant. Covered by: P1 placement + a misuse test (GET `/data/../despedida.duckdb` → 403/404).

## Operational readiness
- Observability: `initDb()` logs `dbReady` true/false at boot; each degraded fallback logs once; `/data?q=health` returns row counts.
- Rollout: single LAN deploy; each phase a commit on main; rollback = `git revert`. The whole feature is behind `dbReady` — if DuckDB misbehaves at the party, it degrades to the JSON banks automatically (the game runs exactly as today).
- Kill switch: an env `DESPEDIDA_NO_DB=1` forces `dbReady=false` (pure JSON path) without code changes.
- Runbook: `npm ci` → `node scripts/seed-banks.mjs` (once) → `./start.sh`. To wipe data: `rm data/despedida.duckdb`. To inspect: open `/data`.

## Test-first scaffold (write BEFORE prod code, per phase)
- **P1:** gate-0 SMOKE: `node -e "import('@duckdb/node-api').then(()=>console.log('ok'))"` loads on Node 25. unit — `initDb()` sets dbReady; on a forced-bad path it sets dbReady=false + does NOT throw; `tryDB(fn,fb)` returns fb when !dbReady. **PARITY (the gate): `deepEqual(getBankFromDb(g), JSON.parse(file(g)))` for ALL 6 games** (after seeding). integration — the 6 game suites pass with bankFor sourced from the DB (run them with the DB seeded). misuse — bankFor with the DB closed mid-run falls back to JSON (no throw).
- **P2:** unit — logEvent/startNight/endNight no-op when !dbReady; a row lands when dbReady. integration — a simulated night writes nights+night_players+game_results rows with correct values. misuse — **a logEvent whose write REJECTS does not crash the process** (the `void ...catch()` holds) + is never awaited on a phase transition.
- **P3:** unit — the allow-list maps names→SQL; an unknown name → 400. integration — each named query returns JSON with ≤500 rows. misuse (adversarial) — `GET /data?sql=SELECT 1` → 400; `?q=DROP TABLE banks` → 400 + banks intact; a named query can't `read_csv`/`ATTACH` (external access off); `/data/../despedida.duckdb` → not served.
- **P4:** unit — serializeRoom captures scalars + toPersist players (no socketId/graceTimer); hydrateRoom restores them + `_joinSeq` > max joinIndex + coerces GAME→GAME_SELECT. integration — save a snapshot, simulate a restart, loadSnapshot + hydrateRoom → scores/Cousos/board restored, players connected=false until a token-RESUME binds one. misuse — a snapshot with phase=GAME never resumes into a dead game (always coerced to GAME_SELECT).

## Open questions (for the cross-check)
1. The Node-25 binary: confirmed-by-design (N-API) but not by an explicit test string — P1 gate-0 smoke test converts it. (Non-blocking; the fallback covers a failure.)
2. `/data` LAN vs localhost-only — v1 serves LAN (allow-listed+read-only). Confirm that's acceptable or bind localhost.
3. The TV resume prompt surface — a new minimal scene vs an overlay on the broken-room. P4 picks the lighter one; cross-check confirms it doesn't collide with the 727f6a6 reconnect-resume logic.

## Team Roster (for phases-execution)
- **Embedded-DB / DuckDB-Node architect** — agent `a2114ad9ee7b795f4`. Binding: `@duckdb/node-api@1.5.4-r.1` pinned; whole-doc JSON content column; one instance+connection + `dbReady` + `tryDB` + SIGINT close; fire-and-forget writes; the schemas (banks/analytics/snapshots). Owns: server/db.js, scripts/seed-banks.mjs, package.json deps. Does-not-touch: game modules, TV/phone.
- **Server content & state integration engineer** — agent `a4eb933425bc536c6`. Binding: bankFor returns a byte-identical object (parity test ×6, JSON fallback); snapshot/analytics fire ONLY from the `_setPhase` tail as `void ...catch()`; serializeRoom excludes transport state; hydrateRoom coerces phase to GAME_SELECT + restores `_joinSeq`; ZERO game-module changes. Owns: server/content.js, the `_setPhase` hooks in GameManager.js, the hydrate path in lifecycle/index. Does-not-touch: the 6 game modules' logic, the DuckDB API internals.
- **App-security & dependency engineer** — agent `a21f23bdd047591c7`. Binding: `/data` = allow-listed named read-only queries (no raw SQL); READ_ONLY + enable_external_access=false + extensions off + memory cap + lock_configuration; pin exact + lockfile + `npm ci` + ≠1.3.3; DB outside dist/ mode 600; LIMIT 500 + byte cap; documented wipe. Owns: server/dataRoute.js, the /data branch in http.js, the dep-pin in package.json. Does-not-touch: game logic, the snapshot schema internals.

---

# v2 — HARDENED (deltas on v1, after the 4-verifier cross-check)

All 4 verifiers (3 lane cross-checks + fresh-eyes) confirmed the architecture is SOUND — and the DuckDB
architect **ran `@duckdb/node-api@1.5.4-r.1` on Node 25.8.2 for real**: installs with a prebuilt binary, NO
build-from-source, `npm audit` clean, and the whole-doc JSON round-trip is **byte-identical for all 6 banks**.
The corrections below are precise, not structural.

## What v1 got wrong (quote → correction → proof)
1. **v1: "verify resolved version ≠ 1.3.3" (P1 dep gate).** → FACTUALLY WRONG. CVE-2025-59037 (the wallet-drainer `1.3.3`) was in the **legacy unscoped `duckdb`** package — `@duckdb/node-api` **never had a 1.3.x version** (its lineage starts 1.4.x). The "≠1.3.3" assertion is meaningless for our package. → **CORRECTION:** the real guard is "install ONLY `@duckdb/node-api` + `@duckdb/node-bindings`; assert `npm ls duckdb` returns EMPTY (the dangerous mistake is `npm install duckdb` — the sunset package that DOES have 1.3.3 and isn't Neo-API-compatible)." Slopsquat names to AVOID: `duckdb` (legacy), `node-duckdb` (unrelated project), `duckdb-node-api` (nonexistent). (security cross-check, live registry)
2. **v1: "P1 combines the dep foundation + the content swap."** → Two distinct risks bundled (binary-load vs lossy-round-trip). → **CORRECTION: SPLIT P1 → P1a (dep + db.js skeleton + schema + seed + the Node-25 smoke test) and P1b (bankFor swap + the parity test ×6).** A content-swap failure becomes a standalone rollback, not a full-P1 revert. (fresh-eyes)
3. **v1: read paths use `getRowObjects()` on any column.** → REAL BUG (architect ran it): `getRowObjects()` throws `"Do not know how to serialize a BigInt"` on **UUID / TIMESTAMP** columns. The `JSON`-column `doc` read is FINE; the snapshot/analytics reads that touch `saved_at`/UUID are NOT. → **CORRECTION: every read of a TIMESTAMP or UUID column MUST `SELECT col::VARCHAR`** (e.g. `loadSnapshot` casts `saved_at::VARCHAR`, `night_id::VARCHAR`).
4. **v1: "/data slots in before the asset block (~:111)" (ambiguous).** → If inserted in the `else` branch, `GET /data?q=unknown` **falls through to the SPA fallback → returns index.html with HTTP 200 instead of 400** (verified: `/data` satisfies both `!startsWith('/assets')` and `!startsWith('/tv')`, http.js:140). → **CORRECTION: `/data` is a NEW top-level `if (pathname.startsWith('/data'))` AFTER `/healthz` (http.js:106), BEFORE the `/tv` block (:111).** Not nested in `else`.
5. **v1: `lock_configuration=true` only on the /data READ_ONLY connection.** → The fresh-eyes verifier flagged it's a named security requirement but absent from `server/db.js`'s WRITE connection. → **CORRECTION:** the write connection also sets `enable_external_access=false` + `lock_configuration=true` at init (it never needs external file access; locking prevents any query re-enabling it). (Content reads still work — they're plain SELECTs.)
6. **v1 omitted `_nightWinnerId` from the snapshot schema.** → If a night reaches CEREMONY before a crash and resumes, the winner is re-rolled (it's a dynamic Room prop set in buildCeremonyPayload, cleared in newNight). → **CORRECTION: add `night_winner_id VARCHAR` to the snapshots schema + serializeRoom/hydrateRoom.**

## Numbers / facts the cross-check corrected
- **Proven (not assumed):** `@duckdb/node-api@1.5.4-r.1` + `@duckdb/node-bindings@1.5.4-r.1`, 425KB prebuilt darwin-arm64, `select 42`→`[{"x":42}]`, **0 npm-audit vulns**, fire-and-forget insert = **0.008ms dispatch / 0.4ms total**, 100 parallel inserts = 10ms. `fromCache` + WAL replays cleanly on reopen. `lock_configuration=true` blocks subsequent `SET`. All 6 banks deepStrictEqual + byte-identical raw string.
- **The 878 tests do NOT cover `bankFor`** — the 6 `server/games/*.test.mjs` read `content/banks/*.json` directly via `readFileSync` (fibbage.test.mjs:21-23), never through `bankFor`/`loadContent`. So the parity test + a NEW integration test ("run a game suite with bankFor sourced from the DB") are the ONLY protection for the content swap — they MUST be written; they are NOT in the 878 count.
- The 13 phase transitions ALL funnel through `_setPhase` (broadcast at GameManager.js:263) — confirmed line-by-line. `onIntent` early-returns at GameManager.js:759 if `!_module` → resuming into phase=GAME is a dead game (coerce to GAME_SELECT confirmed correct).

## Real failure modes → how v2 addresses each
- **Player.id collision on rehydration (load-bearing).** `Player.js:5` has a module-level `let _seq=0`; `new Player()` after a restart yields `p7,p8…` not the snapshot's `p1…p6`. Token-RESUME binds, but `_pushBoardRemote` does `toPlayer(rm, p.id, …)` → prompts go nowhere if ids shifted. → **v2 P4:** `hydrateRoom` injects player objects with their ORIGINAL ids (Map.set(snap.id, obj), NOT `new Player()`) AND sets `Player._seq = max(snapped numeric ids)` before the server accepts connections. Covered by a P4 test asserting hydrated ids == snapshot ids + a fresh post-resume join gets a non-colliding id.
- **A synchronous throw from the binding escaping into `_setPhase`.** `void db.x(...).catch()` does NOT catch a SYNC throw (e.g. binding throws on a closed connection during a SIGTERM race). → **v2:** `tryDB`/the write helpers wrap the call as `Promise.resolve().then(() => fn()).catch(...)` so NO synchronous throw can reach `_setPhase`. Covered by a misuse test (a helper whose underlying call throws synchronously does not crash `_setPhase`).
- **`data/` not created / accidentally committed.** `fromCache('data/…')` throws if `data/` is missing; the DB holds names + 18+ answers. → **v2 P1a FIRST actions:** add `data/` to `.gitignore` (verified absent) BEFORE seeding, and `fs.mkdirSync('data', {recursive:true})` before `fromCache`.
- **`/data` reachable by any guest phone (PII).** No HTTP auth exists (ws host-gate is socket-id only). The LIMIT-500 cap is a DoS guard, not privacy; 18+ answers + real names served LAN-wide. → **v2 P3:** gate `/data` behind a startup secret — `GET /data?...&token=<DESPEDIDA_DATA_TOKEN>` (a value printed once at boot), missing/wrong → 403. (Friendlier than localhost-bind, keeps the panel usable from the host's phone.) Covered by a misuse test (no/wrong token → 403).

## Missing edge cases now covered (→ named test)
- **Parity-as-GATE (not just a test):** v1 listed the parity test but never named it a BLOCKING phase-completion criterion. → v2 P1b acceptance: "P1b does not ship unless `deepEqual(getBankFromDb(g), JSON.parse(file(g)))` passes for ALL 6 games." Explicit gate.
- **SIGINT/closeSync flush untested:** → v2 P1a adds a test that a clean shutdown calls `closeSync()` (flush) and that `closeSync` throwing doesn't break a subsequent startup.
- **`ctx.bank()` called LIVE mid-game (bracketeering: bank.js calls at 6 sites mid-round):** the parity test must assert `ctx.bank()` over N calls returns an equal object (the in-memory cache makes it the same ref — confirm it's not re-querying the DB each call). → v2 P1b test note.

## What the cross-check CONFIRMED was right (do not thrash)
Whole-doc JSON column (byte-identical, proven); `bankFor` byte-identical + JSON fallback; `_setPhase` as the single chokepoint; fire-and-forget `void ...catch()` is the correct Node-15+ pattern + fits the codebase style; coerce-to-GAME_SELECT for recovery; the DB-hydrate-at-boot-before-any-client ordering eliminates the 727f6a6 reconnect race; DB outside dist/ (the static guard can't reach it); READ_ONLY + enable_external_access=false + lock_configuration blocks `read_text('/etc/passwd')` at two layers; the allow-list /data design; `fromCache` for a long-running process.

## Corrected sequencing (the v2 phase list)
**P1a** (dep + skeleton): pin `@duckdb/node-api`+`@duckdb/node-bindings` EXACT, `.gitignore` data/, `npm ci` + assert `npm ls duckdb` empty, the Node-25 smoke test (gate 0), `server/db.js` (one instance+conn via `fromCache`, `mkdirSync data/`, `enable_external_access=false`+`lock_configuration=true` on the write conn, `dbReady`, `tryDB` with the sync-throw guard, SIGINT/SIGTERM closeSync), the 3 schemas (banks/analytics/snapshots incl. `night_winner_id`), `scripts/seed-banks.mjs`. ~170 lines.
**P1b** (content swap): `bankFor → tryDB(getBankFromDb, _banks[g])`; the parity test ×6 AS THE GATE; the new integration test (a game suite with DB-sourced bankFor). ~80 lines.
**P2** (analytics): logEvent/startNight/endNight fire-and-forget from the `_setPhase` tail + scoreboard/ceremony; UUID/TIMESTAMP reads cast `::VARCHAR`. ~150 lines.
**P3** (/data): the READ_ONLY 2nd connection + the allow-list + the top-level `if` insertion + the `?token=` gate + LIMIT 500. ~170 lines.
**P4** (snapshots + resume): saveSnapshot at the `_setPhase` tail; serializeRoom (+`_nightWinnerId`, exclude transport); hydrateRoom (original ids + `_seq` advance + coerce to GAME_SELECT); loadSnapshot (`::VARCHAR` casts); the TV "¿Retomar / De cero?" prompt. ~280 lines.

New order: **P1a → P1b → P2 → P3 → P4** (P1a proves the binary + skeleton; P1b swaps content behind the proven foundation; the rest stack as before).

## Updated test-first scaffold (deltas only)
- **P1a:** gate-0 smoke (binary loads on Node 25); `npm ls duckdb` empty; initDb sets dbReady / a forced-bad path sets dbReady=false without throwing; `tryDB` returns fallback when !dbReady AND swallows a SYNCHRONOUS throw from fn; closeSync called on SIGINT + a throwing closeSync doesn't break next startup; `mkdirSync data/` before fromCache.
- **P1b:** PARITY GATE `deepEqual(getBankFromDb(g), JSON.parse(file(g)))` ×6; integration — a game suite runs green with bankFor DB-sourced; bankFor falls back to JSON when the DB is closed mid-run.
- **P2:** + UUID/TIMESTAMP reads cast `::VARCHAR` (a read that selects `saved_at` doesn't throw); + a logEvent whose underlying call throws SYNCHRONOUSLY doesn't crash `_setPhase`.
- **P3:** + no/wrong `?token=` → 403; + `/data?q=unknown` → 400 (NOT index.html/200 — proves the top-level insertion); + `?sql=`/`?q=DROP`/read_csv all rejected, banks intact.
- **P4:** + hydrated player ids == snapshot ids + a post-resume fresh join gets a non-colliding id; + `_nightWinnerId` restored (no re-roll on resume); + phase=GAME snapshot always resumes to GAME_SELECT.

## Ready-to-start step (ONE action)
Begin **P1a**: `npm i @duckdb/node-api@1.5.4-r.1 @duckdb/node-bindings@1.5.4-r.1` (pinned, exact), add `data/` to `.gitignore`, run the gate-0 smoke test, and scaffold `server/db.js` (instance+conn via `fromCache` with `mkdirSync data/`, the hardened write connection, `dbReady`/`tryDB` with the sync-throw guard, SIGINT close) + the 3 schemas + `scripts/seed-banks.mjs`. Write the P1a tests first. Then hand to phases-execution.

> NOTE (separate, deferred): a **Makefile** for one-command startup (user pivoted away from Docker — `npm ci` + the prebuilt binary need no container), and the **6-game Chrome-connector E2E** (queued, task #29) come AFTER this plan ships.

