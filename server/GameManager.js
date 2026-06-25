// GameManager.js — the PHASE state machine per SERVER_PHONE_SPEC §10.
// Drives the game registry, the active module, and all between-phase transitions.
import {
  PHASE, GAME, HOST, SCREEN, SCENE, LIMITS, CUE,
} from "../src/shared/protocol.js";
import {
  broadcast, broadcastRoster, toTV, cue as sendCue, errorTo, toPlayer,
} from "./send.js";
import { makeContext } from "./context.js";
import { registry } from "./games/index.js";
import { pushCharacterSelect } from "./characterFlow.js";
import { S2C } from "../src/shared/protocol.js";

// How long to hold INTRO before starting the game (title sting)
const INTRO_HOLD_SEC = 4;
// PORTAL auto-advance (matches TIMING.PORTAL_SEC = 7)
const PORTAL_HOLD_SEC = 7;

export class GameManager {
  constructor(rm) {
    this.rm = rm;
    this._module = null; // active game module
    this._ctx = null;    // active context
    this._tick = null;   // setInterval handle for the tick loop
    this._lastTick = Date.now();
    this._introTimer = null;
    this._portalTimer = null;
    this._phase = null;  // mirrors rm.room.phase for convenience
  }

  // ── TICK LOOP ─────────────────────────────────────────────────────────────

  _startTick() {
    if (this._tick) return;
    this._lastTick = Date.now();
    this._tick = setInterval(() => {
      const now = Date.now();
      const dt = (now - this._lastTick) / 1000;
      this._lastTick = now;
      if (this._module && this._ctx) {
        try { this._module.tick(dt, this._ctx); } catch (e) {
          console.error("[GameManager] tick error:", e);
        }
      }
    }, 100);
  }

  _stopTick() {
    if (this._tick) { clearInterval(this._tick); this._tick = null; }
  }

  // ── PHASE TRANSITIONS ────────────────────────────────────────────────────

  _setPhase(phase, game = null, state = null) {
    this.rm.room.phase = phase;
    this.rm.room.game = game;
    this._phase = phase;
    const phasePayload = { phase, game, state };
    if (!game) delete phasePayload.game;
    if (!state) delete phasePayload.state;
    broadcast(this.rm, S2C.PHASE, phasePayload);
  }

  /** Park all connected players on the waiting screen (no active task). */
  _parkAll(message = "Mira la tele") {
    for (const p of this.rm.room.connectedPlayers()) {
      p.currentPrompt = { screen: SCREEN.WAIT, data: { message } };
      toPlayer(this.rm, p.id, S2C.PROMPT, { screen: SCREEN.WAIT, data: { message } });
    }
  }

  // ── PUBLIC ENTRY POINTS ───────────────────────────────────────────────────

  /** Host: start the night (LOBBY → GAME_SELECT). */
  start(sockEntry) {
    const room = this.rm.room;
    if (room.phase !== PHASE.LOBBY) {
      if (sockEntry) errorTo(sockEntry, "not_now", "Solo se puede iniciar desde el lobby.");
      return;
    }
    const connected = room.connectedPlayers().length;
    if (connected < LIMITS.MIN_PLAYERS) {
      if (sockEntry) errorTo(sockEntry, "min_players", `Se necesitan al menos ${LIMITS.MIN_PLAYERS} jugadores.`);
      return;
    }
    this._setPhase(PHASE.GAME_SELECT);
    toTV(this.rm, SCENE.GAME_SELECT, { games: Object.values(GAME) });
    this._parkAll("¡Empieza el juego! Espera al anfitrión.");
    this._startTick();
  }

  /** Host: pick a game (LOBBY/GAME_SELECT → INTRO → GAME). The board IS the selection
   *  screen now, so picking from the LOBBY auto-starts the night. */
  pickGame(gameId, sockEntry) {
    const room = this.rm.room;
    if (room.phase === PHASE.LOBBY) {
      // board → starting a game directly; move into selection then continue
      this._setPhase(PHASE.GAME_SELECT);
      this._startTick(); // guarded against double-start internally
    }
    if (room.phase !== PHASE.GAME_SELECT) {
      if (sockEntry) errorTo(sockEntry, "not_now", "No se puede elegir juego ahora.");
      return;
    }
    const mod = registry.get(gameId);
    if (!mod) {
      if (sockEntry) errorTo(sockEntry, "not_now", "Juego desconocido.");
      return;
    }
    // → that game's OWN lobby (QR/join/character-select/intro). Players JOIN here, so
    // we do NOT gate on minPlayers at pick time — the EMPEZAR gate enforces it.
    this._enterGameLobby(gameId);
  }

  /** Open the per-game lobby for `gameId`. (NEW phase between board and the game.) */
  _enterGameLobby(gameId) {
    if (this._introTimer) { clearTimeout(this._introTimer); this._introTimer = null; }
    this._teardownModule(); // any previous game's timers gone
    this._pendingGame = gameId;
    this._setPhase(PHASE.GAME_LOBBY, gameId);
    this._startTick();
    // fresh character pick for THIS game; push the picker to everyone
    this.rm.room.clearCharacters();
    for (const p of this.rm.room.connectedPlayers()) {
      if (!p.spectator) pushCharacterSelect(this.rm, p, { title: "Elige tu Pablo para este juego", inGameLobby: true });
    }
    this._pushGameLobby();
  }

  /** TV payload for the per-game lobby (QR + roster + intro + start-readiness). */
  async _pushGameLobby(extra = {}) {
    const gid = this._pendingGame;
    const mod = registry.get(gid);
    const minPlayers = (mod && mod.minPlayers) || LIMITS.MIN_PLAYERS;
    const connected = this.rm.room.connectedPlayers().length;
    const { dataUrl, url } = await this.rm.room.qr().catch(() => ({}));
    toTV(this.rm, SCENE.GAME_LOBBY, {
      game: gid,
      qr: dataUrl, url, code: this.rm.room.code,
      players: this.rm.room.roster().players,
      vip: (this.rm.room.pablo() || {}).id || null,
      minPlayers,
      connected,
      enough: connected >= minPlayers, // can the VIP start yet?
      ...extra,
    });
  }

  /** Re-push the per-game lobby TV (roster/readiness changed). */
  refreshGameLobby(extra = {}) {
    if (this.rm.room.phase === PHASE.GAME_LOBBY) this._pushGameLobby(extra);
  }

  /** VIP (or host) starts round 1 from the per-game lobby. `player` is the VIP (optional). */
  empezar(player) {
    const room = this.rm.room;
    if (room.phase !== PHASE.GAME_LOBBY) return;
    const gameId = this._pendingGame;
    const mod = registry.get(gameId);
    if (!mod) return;
    const minPlayers = mod.minPlayers || LIMITS.MIN_PLAYERS;
    const connected = room.connectedPlayers().length;
    if (connected < minPlayers) {
      // not enough players: tell the VIP's phone AND flash the TV lobby (host feedback).
      if (player && player.id) {
        toPlayer(this.rm, player.id, S2C.ERROR, { code: "min_players", message: `Faltan jugadores: necesitáis ${minPlayers} (sois ${connected}).` });
      }
      this.refreshGameLobby({ blocked: true });
      return;
    }
    this._setPhase(PHASE.INTRO, gameId);
    toTV(this.rm, SCENE[gameId.toUpperCase()] || gameId, { state: "intro" });
    this._parkAll("¡Empieza el juego! Mira la tele.");
    if (this._introTimer) clearTimeout(this._introTimer);
    this._introTimer = setTimeout(() => { this._introTimer = null; this._startGame(mod, gameId); }, INTRO_HOLD_SEC * 1000);
  }

  _startGame(mod, gameId) {
    const room = this.rm.room;
    // Tear down any previous game
    this._teardownModule();

    this._module = mod;
    this._ctx = makeContext(this.rm, gameId, this);

    this._setPhase(PHASE.GAME, gameId, "starting");
    this._parkAll("¡Juego en marcha!");

    try {
      mod.init(room, this._ctx);
    } catch (e) {
      console.error("[GameManager] init error:", e);
    }
  }

  /** Called by ctx.toScoreboard(payload) — module finished a round. */
  _toScoreboard(payload = {}) {
    const gameId = this.rm.room.game;
    this._setPhase(PHASE.SCOREBOARD, gameId);
    toTV(this.rm, SCENE.SCOREBOARD, {
      rows: this._ctx ? this._ctx.scoreboard() : [],
      ...payload,
    });
    this._parkAll("Mira la tele");
    // Tear down the module timers but keep the module around for reference
    if (this._ctx) this._ctx._teardown();
  }

  /** Called by ctx.endGame(results) — game is fully over. */
  _endGame(results = {}) {
    const gameId = this.rm.room.game;
    const rows = this._ctx ? this._ctx.scoreboard() : [];
    this._teardownModule();

    this._setPhase(PHASE.SCOREBOARD, gameId);
    toTV(this.rm, SCENE.SCOREBOARD, { rows, ...results });
    this._parkAll("Mira la tele");
  }

  /** Tear down the active module cleanly. */
  _teardownModule() {
    if (this._ctx) {
      try { this._module?.teardown?.(this._ctx); } catch {}
      this._ctx._teardown();
      this._ctx = null;
    }
    this._module = null;
  }

  /** Host: next (advance SCOREBOARD→PORTAL→GAME_SELECT, or skip a hold mid-game). */
  next(sockEntry) {
    const room = this.rm.room;
    switch (room.phase) {
      case PHASE.SCOREBOARD:
        this._enterPortal();
        break;
      case PHASE.PORTAL:
        this._enterGameSelect();
        break;
      case PHASE.GAME:
        // Let the active module handle "next" if it wants to
        if (this._module?.onHost) {
          this._module.onHost(HOST.NEXT, {}, this._ctx);
        }
        break;
      default:
        break;
    }
  }

  _enterPortal() {
    if (this._portalTimer) clearTimeout(this._portalTimer);
    this._teardownModule();
    this._setPhase(PHASE.PORTAL);
    toTV(this.rm, SCENE.PORTAL, {});
    this._parkAll("Descanso... mira la tele.");
    // Auto-advance to GAME_SELECT after PORTAL_HOLD_SEC
    this._portalTimer = setTimeout(() => {
      this._portalTimer = null;
      if (this.rm.room.phase === PHASE.PORTAL) this._enterGameSelect();
    }, PORTAL_HOLD_SEC * 1000);
  }

  _enterGameSelect() {
    if (this._portalTimer) { clearTimeout(this._portalTimer); this._portalTimer = null; }
    this._teardownModule();
    this._setPhase(PHASE.GAME_SELECT);
    toTV(this.rm, SCENE.GAME_SELECT, { games: Object.values(GAME) });
    this._parkAll("Espera al anfitrión para elegir el siguiente juego.");
  }

  /** Volver al tablero — abort from a game / game-lobby / intro / scoreboard → board. */
  skip(sockEntry) {
    const room = this.rm.room;
    const ok = [PHASE.GAME, PHASE.INTRO, PHASE.GAME_LOBBY, PHASE.SCOREBOARD, PHASE.PORTAL];
    if (!ok.includes(room.phase)) {
      if (sockEntry) errorTo(sockEntry, "not_now", "Ya estás en el tablero.");
      return;
    }
    if (this._introTimer) { clearTimeout(this._introTimer); this._introTimer = null; }
    if (this._portalTimer) { clearTimeout(this._portalTimer); this._portalTimer = null; }
    this._teardownModule();
    this._pendingGame = null;
    this._setPhase(PHASE.GAME_SELECT);
    toTV(this.rm, SCENE.GAME_SELECT, { games: Object.values(GAME) });
    this._parkAll("Vuelta al tablero. El anfitrión elige otro juego.");
  }

  /** Host: jump to ceremony (terminal). */
  toCeremony() {
    if (this._introTimer) { clearTimeout(this._introTimer); this._introTimer = null; }
    if (this._portalTimer) { clearTimeout(this._portalTimer); this._portalTimer = null; }
    this._teardownModule();
    this._setPhase(PHASE.CEREMONY);
    toTV(this.rm, SCENE.CEREMONY, {});
    this._parkAll("¡Ceremonia de despedida!");
  }

  // ── ROUTING ───────────────────────────────────────────────────────────────

  /** Dispatched from ws.js → hooks.onHost */
  onHost(action, payload, sockEntry) {
    switch (action) {
      case HOST.START_GAME:
        this.start(sockEntry);
        break;
      case HOST.PICK_GAME:
        this.pickGame(payload.game, sockEntry);
        break;
      case HOST.EMPEZAR:
        this.empezar(sockEntry);
        break;
      case HOST.NEXT:
        this.next(sockEntry);
        break;
      case HOST.SKIP:
      case HOST.TO_BOARD:
        this.skip(sockEntry); // abort current game/lobby → the board
        break;
      case HOST.TO_GAME_LOBBY:
        // back to THIS game's per-game lobby (from mid-game/scoreboard)
        if (this._pendingGame) this._enterGameLobby(this._pendingGame);
        break;
      case HOST.TO_CEREMONY:
        this.toCeremony();
        break;
      case HOST.SET_PABLO:
        // SET_PABLO still handled at index.js level, but also safe to handle here
        if (payload.playerId) {
          this.rm.room.setPablo(payload.playerId);
          broadcastRoster(this.rm);
        }
        break;
      case HOST.FLAG_CALLBACK:
        if (payload.text && this._ctx) {
          this._ctx.flagCallback(payload.text, payload.meta || {});
        }
        break;
      default:
        // Let the active module handle unknown host actions
        if (this._module?.onHost && this._ctx) {
          this._module.onHost(action, payload, this._ctx);
        }
        break;
    }
  }

  /** Dispatched from ws.js → hooks.onIntent */
  onIntent(player, action, payload) {
    if (!this._module || !this._ctx) return;
    if (this.rm.room.phase !== PHASE.GAME) return;
    // Spectators don't play
    if (player.spectator) return;
    try {
      this._module.onIntent(player, action, payload, this._ctx);
    } catch (e) {
      console.error("[GameManager] onIntent error:", e);
    }
  }

  /** Called from lifecycle hooks when a player joins / re-joins. */
  onPlayerJoin(player, isResume) {
    // joining DURING a per-game lobby: give them the character picker + refresh the
    // TV (roster + "enough players" readiness updates live as people arrive).
    if (this.rm.room.phase === PHASE.GAME_LOBBY) {
      if (!player.spectator) pushCharacterSelect(this.rm, player, { title: "Elige tu Pablo para este juego", inGameLobby: true });
      this._pushGameLobby();
    }
    if (!this._module || !this._ctx) return;
    try {
      this._module.onPlayerJoin?.(player, this._ctx);
    } catch {}
  }

  /** Called from lifecycle hooks when a player's grace expires. */
  onPlayerLeave(player) {
    if (this.rm.room.phase === PHASE.GAME_LOBBY) this._pushGameLobby();
    if (!this._module || !this._ctx) return;
    try {
      this._module.onPlayerLeave?.(player, this._ctx);
    } catch {}
  }

  /** Called from lifecycle hooks on disconnect (grace started). */
  onPlayerDrop(player) {
    if (this.rm.room.phase === PHASE.GAME_LOBBY) this._pushGameLobby();
    if (!this._module || !this._ctx) return;
    try {
      this._module.onPlayerLeave?.(player, this._ctx);
    } catch {}
  }
}
