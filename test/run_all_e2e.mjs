// Serial E2E runner — one game at a time, each against its OWN fresh server.
//
// WHY a fresh server PER game (load-bearing):
//   • The Room is a process singleton; score/coins persist across games. Reusing a
//     server would leak cumulative score into the next game's scoreboard and
//     false-pass the "non-empty rows" assertion.
//   • A fresh DESPEDIDA_DB_PATH per game also dodges DuckDB's exclusive-lock (two
//     live servers can't open the same file).
//
// Per game, in sequence:
//   1. unique PORT + temp DESPEDIDA_DB_PATH.
//   2. seed that DB:  node scripts/seed-banks.mjs   (with the env).
//   3. start the server, wait for the "servidor en marcha" boot banner (~up to 30s).
//   4. run the game's *_e2e.mjs with E2E_URL=ws://127.0.0.1:<port>/ws.
//   5. capture pass/fail, kill the server, clean the DB, then the next game.
// Finally: print a summary table (game → PASS/FAIL).

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import net from "node:net";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

// game id → its harness file. fibbage first (the proven template), then the 5 new.
const GAMES = [
  ["fibbage",              "fibbage_e2e.mjs"],
  ["split_the_room",       "split_the_room_e2e.mjs"],
  ["quixort",              "quixort_e2e.mjs"],
  ["survive_the_internet", "survive_the_internet_e2e.mjs"],
  ["bracketeering",        "bracketeering_e2e.mjs"],
  ["tee_ko",               "tee_ko_e2e.mjs"],
];

const BASE_PORT = Number(process.env.E2E_BASE_PORT) || 8200;
const BOOT_BANNER = "servidor en marcha";
const BOOT_TIMEOUT_MS = 30000;
const TEST_TIMEOUT_MS = Number(process.env.E2E_TEST_TIMEOUT_MS) || 240000;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Is a TCP port free to bind right now? (probe by trying to listen, then close).
function portFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "0.0.0.0");
  });
}

// Wait until a port frees up (a just-killed previous server can hold it briefly, and a
// stray server from an aborted run would otherwise cause EADDRINUSE on boot).
async function waitForPortFree(port, timeout = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await portFree(port)) return true;
    await wait(250);
  }
  return false;
}

// Start a long-lived server; resolve once the boot banner appears (or reject on timeout).
function startServer(env) {
  return new Promise((resolve, reject) => {
    const child = spawn("node", ["server/index.js"], { cwd: ROOT, env: { ...process.env, ...env } });
    let booted = false;
    let log = "";
    const onData = (d) => {
      log += d.toString();
      if (!booted && log.includes(BOOT_BANNER)) {
        booted = true;
        resolve({ child, log: () => log });
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("close", (code) => {
      if (!booted) reject(new Error(`server exited before boot (code ${code})\n${log.trim().split("\n").slice(-6).join(" | ")}`));
    });
    setTimeout(() => {
      if (!booted) { try { child.kill("SIGKILL"); } catch {}; reject(new Error(`server boot timeout\n${log}`)); }
    }, BOOT_TIMEOUT_MS);
  });
}

function runTest(file, env) {
  return new Promise((resolve) => {
    const child = spawn("node", [join("test", file)], { cwd: ROOT, env: { ...process.env, ...env } });
    let out = "";
    const killer = setTimeout(() => { try { child.kill("SIGKILL"); } catch {} }, TEST_TIMEOUT_MS);
    child.stdout.on("data", (d) => { const t = d.toString(); out += t; process.stdout.write(t); });
    child.stderr.on("data", (d) => { const t = d.toString(); out += t; process.stderr.write(t); });
    child.on("close", (code) => { clearTimeout(killer); resolve({ code, out }); });
  });
}

const results = [];

for (let i = 0; i < GAMES.length; i++) {
  const [game, file] = GAMES[i];
  const port = BASE_PORT + i;
  const dbDir = mkdtempSync(join(tmpdir(), `e2e_${game}_`));
  const dbPath = join(dbDir, `${game}.duckdb`);
  const env = { PORT: String(port), DESPEDIDA_DB_PATH: dbPath };

  console.log(`\n${"━".repeat(70)}`);
  console.log(`▶  ${game}   (port ${port})`);
  console.log(`${"━".repeat(70)}`);

  let serverHandle = null;
  let status = "FAIL";
  let detail = "";

  try {
    // 1b) make sure the port is free (a just-killed previous server, or a stray from an
    //     aborted run, can hold it briefly → EADDRINUSE on boot).
    if (!(await waitForPortFree(port))) {
      throw new Error(`port ${port} still in use after wait — kill any stray 'node server/index.js'`);
    }

    // 2) seed this game's DB (all banks — cheap, idempotent).
    const seed = await new Promise((resolve) => {
      const c = spawn("node", ["scripts/seed-banks.mjs"], { cwd: ROOT, env: { ...process.env, ...env } });
      let e = "";
      c.stderr.on("data", (d) => { e += d.toString(); });
      c.on("close", (code) => resolve({ code, e }));
    });
    if (seed.code !== 0) throw new Error(`seed failed (code ${seed.code}): ${seed.e}`);

    // 3) start the server, wait for boot.
    serverHandle = await startServer(env);
    await wait(500); // small settle after the banner

    // 4) run the harness.
    const e2eEnv = { ...env, E2E_URL: `ws://127.0.0.1:${port}/ws` };
    const res = await runTest(file, e2eEnv);

    // Parse "RESULT: N passed, M failed" if present; otherwise trust the exit code.
    const m = res.out.match(/RESULT:\s*(\d+)\s*passed,\s*(\d+)\s*failed/i);
    if (m) {
      const passed = Number(m[1]), failed = Number(m[2]);
      detail = `${passed} passed, ${failed} failed`;
      status = (failed === 0 && res.code === 0) ? "PASS" : "FAIL";
    } else {
      detail = `exit ${res.code} (no RESULT line)`;
      status = res.code === 0 ? "PASS" : "FAIL";
    }
  } catch (e) {
    detail = String(e.message || e).split("\n")[0];
    status = "FAIL";
  } finally {
    // 5) kill the server + clean the DB dir.
    if (serverHandle?.child) {
      try { serverHandle.child.kill("SIGKILL"); } catch {}
    }
    await wait(400); // let the OS release the port + DuckDB lock before the next game
    try { rmSync(dbDir, { recursive: true, force: true }); } catch {}
  }

  results.push({ game, port, status, detail });
  console.log(`◀  ${game}: ${status} — ${detail}`);
}

// ── Summary table ─────────────────────────────────────────────────────────────
console.log(`\n${"═".repeat(70)}`);
console.log("  E2E SOCKET-ROUND SUMMARY");
console.log("═".repeat(70));
const wGame = Math.max(...results.map((r) => r.game.length), 4);
for (const r of results) {
  const badge = r.status === "PASS" ? "✓ PASS" : "✗ FAIL";
  console.log(`  ${r.game.padEnd(wGame)}  ${badge.padEnd(7)}  ${r.detail}`);
}
console.log("═".repeat(70));
const passedCount = results.filter((r) => r.status === "PASS").length;
console.log(`  ${passedCount}/${results.length} games passed their socket round.\n`);

process.exit(passedCount === results.length ? 0 : 1);
