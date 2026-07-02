// Entry: HTTP static (dist/) + ws bootstrap + LAN-IP autodetect + host banner.
// One room per process. (SERVER_PHONE_SPEC §1)
//
// P0 scope: lobby works end-to-end (TV shows QR+roster, phones join/reconnect, host
// sets Pablo). The GameManager + game modules land in P2+. Host actions beyond the
// lobby are accepted but a no-op until then.
import { createServer } from "node:http";
import os from "node:os";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { serveStatic } from "./http.js";
import { RoomManager } from "./RoomManager.js";
import { GameManager } from "./GameManager.js";
import { BotDriver } from "./BotDriver.js";
import { startWS } from "./ws.js";
import { loadContent, loadContentFromDb } from "./content.js";
import { loadUsedFromDb } from "./contentHistory.js";
import { initDb } from "./db.js";
import * as snapshots from "./snapshots.js";
import { toTV, broadcastRoster } from "./send.js";
import { pushCharacterSelect, handleSelectCharacter, refreshAllSelects } from "./characterFlow.js";
import { HOST, SCENE, ACTION, PHASE, LIMITS } from "../src/shared/protocol.js";
import { characterById } from "../src/shared/characters.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST = join(__dirname, "..", "dist");
const PORT = Number(process.env.PORT) || 8080;
const SAY_PHRASE_COOLDOWN_MS = 8000;

// P3: data-panel token. Prefer an explicit env var (for production deployments);
// otherwise generate a random 8-char token at boot and store it in env so
// dataRoute.js (which reads process.env.DESPEDIDA_DATA_TOKEN) picks it up.
if (!process.env.DESPEDIDA_DATA_TOKEN) {
  process.env.DESPEDIDA_DATA_TOKEN = crypto.randomUUID().slice(0, 8);
}
const DATA_TOKEN = process.env.DESPEDIDA_DATA_TOKEN;

function lanIP() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(ifaces)) {
    for (const ni of ifaces[name] || []) {
      if (ni.family !== "IPv4" || ni.internal) continue;
      candidates.push(ni.address);
    }
  }
  const isPrivate = (a) =>
    /^192\.168\./.test(a) || /^10\./.test(a) || /^172\.(1[6-9]|2\d|3[01])\./.test(a);
  return candidates.find(isPrivate) || candidates[0] || "127.0.0.1";
}

const IP = process.env.HOST_IP || lanIP();

loadContent(); // JSON banks + token_values → _banks (always-present fallback)

const rm = new RoomManager({ ip: IP, port: PORT });
const gm = new GameManager(rm);
rm._gameManager = gm;

// Push the lobby scene to the TV (QR + roster + cumulative night standings).
// standings is sorted score desc, joinIndex asc — mirrors buildCeremonyPayload.
// We read directly from room.allPlayers() (no ctx between games).
async function pushLobby() {
  const { dataUrl, url } = await rm.room.qr();
  const standings = [...rm.room.allPlayers()]
    .sort((a, b) => (b.score || 0) - (a.score || 0) || (a.joinIndex || 0) - (b.joinIndex || 0))
    .map((p) => ({
      id: p.id,
      name: p.name,
      score: p.score || 0,
      color: p.displayColor || p.color || "#888888",
      isPablo: !!p.isPablo,
    }));
  toTV(rm, SCENE.LOBBY, {
    qr: dataUrl,
    url,
    code: rm.room.code,
    players: rm.room.roster().players,
    standings,
  });
}

const safeLobby = () => pushLobby().catch((e) => console.error("pushLobby failed:", e));

// P4: send the resume prompt to the TV on first connection if a recent snapshot exists.
// The TV's BrokenRoomScene/boot flow shows the prompt when WELCOME carries resumable:true.
// The snapshot is stashed on rm._bootSnap at boot; consumed once when the host picks
// RESUME_NIGHT (hydrate) or FRESH_NIGHT (discard).

const hooks = {
  onTvConnected: () => {
    // On TV (re)connect, repaint whatever scene is live so a mid-night reload doesn't
    // land on a blank/stale screen. LOBBY → push the QR/roster/standings; any other
    // phase → ask the GameManager to re-emit that phase's TV payload (board, game, …).
    if (rm.room.phase === "lobby") safeLobby();
    else gm.repushTV();
  },
  onPlayerJoin: (player, isResume) => {
    if (rm.room.phase === "lobby") {
      safeLobby();
      // In the lobby, every non-spectator with unlocked characters should be on the
      // picker, including RESUME after a fresh-night reset.
      if (!player.spectator && !rm.room.charactersLocked) pushCharacterSelect(rm, player);
    }
    gm.onPlayerJoin(player, isResume);
  },
  onPlayerLeave: (player) => {
    if (rm.room.phase === "lobby") safeLobby();
    if (rm.room.phase === "lobby") refreshAllSelects(rm);
    gm.onPlayerLeave(player);
  },
  onPlayerDrop: (player) => {
    if (rm.room.phase === "lobby") safeLobby();
    gm.onPlayerDrop(player);
  },
  onHost: (action, payload, sockEntry) => {
    // P4: resume-prompt responses — host picks RESUME or FRESH before the night begins.
    if (action === HOST.RESUME_NIGHT) {
      if (rm._bootSnap) {
        snapshots.hydrateRoom(rm, rm._bootSnap);
        rm._bootSnap = null; // consumed
      }
      gm.onHost(HOST.RESUME_NIGHT, payload, sockEntry);
      return;
    }
    if (action === HOST.FRESH_NIGHT) {
      rm._bootSnap = null; // discard
      gm.onHost(HOST.FRESH_NIGHT, payload, sockEntry);
      safeLobby();
      return;
    }
    if (action === HOST.NEW_NIGHT) {
      gm.onHost(HOST.NEW_NIGHT, payload, sockEntry);
      safeLobby();
      return;
    }
    // SET_PABLO: always valid in lobby + game_select; also handled inside GameManager
    if (action === HOST.SET_PABLO && payload.playerId) {
      rm.room.setPablo(payload.playerId);
      broadcastRoster(rm);
      if (rm.room.phase === "lobby") {
        safeLobby();
        refreshAllSelects(rm);
      } else if (rm.room.phase === PHASE.GAME_SELECT) {
        gm.repushTV();
      }
      return;
    }
    // ADD_BOT: drop a CPU bot in (solo/duo playtesting). Joinable phases only.
    if (action === HOST.ADD_BOT) {
      const JOINABLE = new Set([PHASE.LOBBY, PHASE.GAME_SELECT, PHASE.GAME_LOBBY]);
      if (!JOINABLE.has(rm.room.phase)) return;
      if (rm.room.connectedPlayers().length >= LIMITS.MAX_PLAYERS) return;
      const bot = rm.room.addBot(nextBotName());
      broadcastRoster(rm);
      if (rm.room.phase === PHASE.LOBBY) safeLobby();
      // hand the bot to the GameManager lifecycle so it joins the game-lobby flow
      // (gets the picker, emotes, counts toward readiness) just like a real joiner.
      gm.onPlayerJoin(bot, false);
      return;
    }
    // All other host actions go through the GameManager
    gm.onHost(action, payload, sockEntry);
  },
  onIntent: (player, action, payload) => {
    // platform-level: character selection is handled here, not by a game module
    if (action === ACTION.SELECT_CHARACTER) {
      const picked = handleSelectCharacter(rm, player, payload);
      if (rm.room.phase === PHASE.LOBBY) {
        safeLobby(); // re-push the LOBBY TV scene (QR + roster)
        // D3: a lobby pick also notifies the GameManager for roster refresh consistency
        if (picked) gm.onCharacterPicked(player);
      }
      // refresh the per-game lobby TV so picked Pablos show on the roster live, and
      // trigger this Pablo-dino's emote on the TV (server-queued, one at a time).
      // Only on a pick that actually landed (a rejected "taken" pick changes nothing).
      else if (picked && rm.room.phase === PHASE.GAME_LOBBY) gm.onCharacterPicked(player);
      return;
    }
    // A player taps "say my phrase" → speak their persona's one-liner aloud on the TV.
    // Throttled per-player (2s) so it can't be spammed to stack voice lines.
    if (action === ACTION.SAY_PHRASE) {
      const ch = player.character ? characterById(player.character) : null;
      if (ch && ch.oneliner) {
        const now = Date.now();
        if (!player._lastPhraseAt || now - player._lastPhraseAt > SAY_PHRASE_COOLDOWN_MS) {
          player._lastPhraseAt = now;
          // Enqueue on the server voice queue (one line plays at a time). The queue
          // fires the COUSO_LINE cue for the head and only releases the next when the
          // TV ACKs HOST.CUE_DONE — so lines never overlap, even across players.
          gm.enqueueVoice({ playerId: player.id, character: ch.id, name: ch.name, text: ch.oneliner });
        }
      }
      return;
    }
    // P3: VIP phone drives the board highlight via BOARD_NAV / BOARD_PICK intents.
    // The isPablo + GAME_SELECT phase gate is the load-bearing authz line — a non-VIP
    // BOARD_NAV must change ZERO state. The 120ms throttle stops a held arrow flooding.
    if (action === ACTION.BOARD_NAV) {
      const boardControl = rm.room.phase === PHASE.GAME_SELECT || rm.room.phase === PHASE.SCOREBOARD || rm.room.phase === PHASE.PORTAL;
      if (player.isPablo && boardControl &&
          (payload?.dir === "up" || payload?.dir === "down")) {
        const now = Date.now();
        if (!player._lastNavAt || now - player._lastNavAt > 120) {
          player._lastNavAt = now;
          gm.boardNav(payload.dir);
        }
      }
      return;
    }
    if (action === ACTION.BOARD_PICK) {
      const boardPickPhase = rm.room.phase === PHASE.GAME_SELECT || rm.room.phase === PHASE.SCOREBOARD || rm.room.phase === PHASE.PORTAL;
      if (player.isPablo && boardPickPhase) gm.boardPick();
      return;
    }
    if (action === ACTION.BOARD_SHOW_ALL) {
      const canShowBoard = rm.room.phase === PHASE.GAME_SELECT || rm.room.phase === PHASE.SCOREBOARD || rm.room.phase === PHASE.PORTAL;
      if (player.isPablo && canShowBoard) {
        if (rm.room.phase === PHASE.GAME_SELECT) gm.repushTV();
        else gm.skip();
      }
      return;
    }
    // VIP toggles the MARCADOR (cumulative standings) on the TV board on demand.
    if (action === ACTION.SHOW_SCORE) {
      if (player.isPablo && rm.room.phase === PHASE.GAME_SELECT) gm.toggleScoreboard();
      return;
    }
    // VIP ends the whole night → ceremony/credits (winner + leaderboard + awards).
    // Allowed from the board between games (GAME_SELECT) — the natural "we're done" point.
    if (action === ACTION.END_NIGHT) {
      if (player.isPablo && rm.room.phase === PHASE.GAME_SELECT) gm.toCeremony();
      return;
    }
    // VIP presses EMPEZAR from the main lobby → open the game board (start())
    // VIP presses EMPEZAR from a per-game lobby → start round 1 (empezar())
    if (action === HOST.EMPEZAR) {
      if (player.isPablo && rm.room.phase === PHASE.LOBBY) {
        // D3: in the main lobby the EMPEZAR intent opens the board, same as HOST.START_GAME
        gm.start();
      } else if (player.isPablo && rm.room.phase === PHASE.GAME_LOBBY) {
        gm.empezar(player);
      }
      return;
    }
    // VIP presses SALTAR during the tutorial to start the game now (non-VIP ignored)
    if (action === HOST.SKIP_TUTORIAL) {
      if (player.isPablo && rm.room.phase === PHASE.TUTORIAL) gm.skipTutorial(player);
      return;
    }
    gm.onIntent(player, action, payload);
  },
};

// CPU bots (solo/duo playtesting): the driver auto-responds to prompts sent to bots.
// Registered on rm so send.toPlayer can route bot prompts here instead of a socket.
const botDriver = new BotDriver(rm, hooks);
rm._botDriver = botDriver;
const BOT_NAMES = ["Rancaño-bot", "Braña-bot", "Moris-bot", "Pruden-bot", "Sanpedro-bot", "Amandi-bot", "Marta-bot"];
let _botN = 0;
function nextBotName() { return BOT_NAMES[_botN++ % BOT_NAMES.length]; }

const server = createServer(async (req, res) => {
  if (req.method !== "GET") { res.writeHead(405); res.end("method not allowed"); return; }
  try {
    await serveStatic(req, res, DIST);
  } catch (e) {
    res.writeHead(500); res.end("server error");
  }
});

startWS(server, rm, hooks);

// Boot: DB init → DB-sourced banks → used-content warm-up → snapshot check → listen.
// loadContent() already ran above (JSON fallback always in _banks first).
await initDb();
await loadContentFromDb();
await loadUsedFromDb();

// Crash-recovery, DYNAMIC (no resume prompt):
//   • snapshot saved < 30 min ago  → the server was restarted MID-PARTY. Hydrate the
//     room NOW so it boots already in the resumed state; the TV's fast-resume path
//     jumps straight to the live scene. (Back to where we were.)
//   • no snapshot / older          → start fresh at the broken-room. (Back to the start.)
// The boot/resume prompt can still discard a resumed snapshot with HOST.FRESH_NIGHT.
const _bootSnap = await snapshots.loadSnapshot();
if (snapshots.isFreshSnapshot(_bootSnap)) {
  snapshots.hydrateRoom(rm, _bootSnap); // room is now live in the saved phase
  const mins = Math.round((_bootSnap.ageMs || 0) / 60000);
  console.log(`  ↩  Retomando la noche (snapshot de hace ${mins} min) — fase: ${rm.room.phase}`);
}
rm._bootSnap = null; // never surfaced as a prompt anymore

server.listen(PORT, () => {
  const line = "─".repeat(46);
  console.log(`\n${line}`);
  console.log("  🎉  The F.A.B.I.O of one Pablo — servidor en marcha");
  console.log(line);
  console.log(`  📺  TV (anfitrión):  http://${IP}:${PORT}/tv`);
  console.log(`  📱  Móviles:         http://${IP}:${PORT}`);
  console.log(`  🔑  Código de sala:  ${rm.room.code}`);
  console.log(`  🔗  QR/join URL:     ${rm.room.joinUrl}`);
  console.log(`  📊  Panel de datos:  http://${IP}:${PORT}/data?token=${DATA_TOKEN}`);
  console.log(`${line}\n`);
});
