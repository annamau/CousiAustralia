// GameManager.js — the PHASE state machine per SERVER_PHONE_SPEC §10.
// Drives the game registry, the active module, and all between-phase transitions.
import {
  PHASE, GAME, HOST, SCREEN, SCENE, LIMITS, CUE, TIMING,
} from "../src/shared/protocol.js";
import {
  broadcast, broadcastRoster, toTV, cue as sendCue, errorTo, toPlayer,
} from "./send.js";
import { makeContext } from "./context.js";
import { registry } from "./games/index.js";
import * as analytics from "./analytics.js";
import { resetNight as resetContentHistory } from "./contentHistory.js";
import { computeAwards } from "./awards.js";
import * as snapshots from "./snapshots.js";
import { pushCharacterSelect } from "./characterFlow.js";
import { tutorialSteps } from "./tutorials.js";
import { DINO_ANIM } from "../src/shared/characters.js";
import { S2C } from "../src/shared/protocol.js";
import { BOARD_ORDER, GAME_META } from "../src/shared/gameMeta.js";

// How long to hold INTRO before stepping into the tutorial (shortened title sting)
const INTRO_HOLD_SEC = TIMING.INTRO_SEC; // 2s
// How long the tutorial how-to card holds before auto-starting the game
const TUTORIAL_SEC = TIMING.TUTORIAL_SEC; // 12s
// PORTAL auto-advance (matches TIMING.PORTAL_SEC = 7)
const PORTAL_HOLD_SEC = 7;
// Which emote a freshly-joined / freshly-picked Pablo plays in the game lobby.
const JOIN_EMOTE = DINO_ANIM.kick ? "kick" : "move";
const EMOTE_WATCHDOG_MS = 3000; // force-dequeue a head if the TV never ACKs (lost msg / frozen tab)
const VOICE_WATCHDOG_MS = 9000; // force-release a Couso line if the TV never ACKs CUE_DONE (a one-liner reads in well under this, even ducked)

export class GameManager {
  constructor(rm) {
    this.rm = rm;
    this._module = null; // active game module
    this._ctx = null;    // active context
    this._tick = null;   // setInterval handle for the tick loop
    this._lastTick = Date.now();
    this._introTimer = null;
    this._tutorialTimer = null;
    this._portalTimer = null;
    this._frozenRunway = null;
    this._phase = null;  // mirrors rm.room.phase for convenience
    // ── game-lobby emote queue (server-driven; one emote plays at a time) ──────
    // Each entry: {playerId, emote, seq}. The HEAD rides in the GAME_LOBBY TV
    // payload as `emote`; the TV ACKs with HOST.EMOTE_DONE {seq} and we dequeue.
    this._emoteQueue = [];
    this._emoteSeq = 0;  // monotonic; never reset on re-push, only per game-lobby entry
    // ── Couso voice-line queue (server-authoritative; one line plays at a time) ──
    // Mirrors the emote queue: SAY_PHRASE enqueues, the head fires a COUSO_LINE cue
    // (carrying its `seq` as `id`), the TV ACKs with HOST.CUE_DONE {id}, and we
    // release the next. A watchdog force-releases a head a TV never ACKs.
    this._voiceQueue = [];
    this._voiceSeq = 0;
    this._voiceWatchdog = null;
  }

  // ── VOICE-LINE QUEUE (Couso one-liners) ────────────────────────────────────

  /** Enqueue a Couso one-liner; plays immediately when it becomes the head.
   *  Returns the assigned seq (used as the cue `id` the TV ACKs). */
  enqueueVoice({ playerId, character, name, text } = {}) {
    const seq = ++this._voiceSeq;
    this._voiceQueue.push({ playerId, character, name, text, seq });
    if (this._voiceQueue.length === 1) this._playVoiceHead();
    return seq;
  }

  /** Fire the COUSO_LINE cue for the current head (or no-op if empty) + arm its
   *  watchdog. The cue carries `id:seq` so the TV's HOST.CUE_DONE can match it. */
  _playVoiceHead() {
    const h = this._voiceQueue[0];
    if (!h) return;
    sendCue(this.rm, CUE.COUSO_LINE, {
      playerId: h.playerId,
      character: h.character,
      name: h.name,
      text: h.text,
      id: h.seq,
    });
    this._armVoiceWatchdog();
  }

  /** Arm a watchdog for the current head: if the TV never ACKs CUE_DONE (dropped
   *  message / backgrounded tab), force-release after a grace so the queue can't
   *  deadlock. Re-armed per head. */
  _armVoiceWatchdog() {
    if (this._voiceWatchdog) { clearTimeout(this._voiceWatchdog); this._voiceWatchdog = null; }
    this._voiceWatchdog = setTimeout(() => {
      this._voiceWatchdog = null;
      const h = this._voiceQueue[0];
      if (h) this.voiceDone(h.seq);
    }, VOICE_WATCHDOG_MS);
  }

  /** TV reports a Couso line finished. Dequeue iff `id` matches the head (stale/
   *  out-of-order ACKs ignored), clear the watchdog, then play the next head. */
  voiceDone(id) {
    const h = this._voiceQueue[0];
    if (!h || h.seq !== id) return; // stale ACK — ignore
    this._voiceQueue.shift();
    if (this._voiceWatchdog) { clearTimeout(this._voiceWatchdog); this._voiceWatchdog = null; }
    this._playVoiceHead();
  }

  /** Reset the voice queue (NOT the seq) — fresh night / leaving the runway. */
  _clearVoiceQueue() {
    this._voiceQueue = [];
    if (this._voiceWatchdog) { clearTimeout(this._voiceWatchdog); this._voiceWatchdog = null; }
  }

  // ── EMOTE QUEUE (game lobby) ───────────────────────────────────────────────

  /** Enqueue a Pablo-dino emote for a player; returns true if it became the head. */
  _enqueueEmote(playerId, emote = JOIN_EMOTE) {
    if (!playerId) return false;
    const seq = ++this._emoteSeq;
    this._emoteQueue.push({ playerId, emote, seq });
    return this._emoteQueue.length === 1;
  }

  /** The current head emote (or null) — included in every GAME_LOBBY TV payload. */
  _emoteHead() {
    return this._emoteQueue[0] || null;
  }

  /** Arm a watchdog for the current head: if the TV never ACKs (dropped message,
   *  backgrounded tab that froze the one-shot clip), force-dequeue after a grace so
   *  later emotes never stall for the whole lobby session. Re-armed per head. */
  _armEmoteWatchdog() {
    if (this._emoteWatchdog) { clearTimeout(this._emoteWatchdog); this._emoteWatchdog = null; }
    const head = this._emoteQueue[0];
    if (!head) return;
    this._emoteWatchdog = setTimeout(() => {
      this._emoteWatchdog = null;
      // force-complete this exact head (no-op if it already advanced)
      this.emoteDone(head.seq);
    }, EMOTE_WATCHDOG_MS);
  }

  /** TV reports the head animation finished. Dequeue iff `seq` matches the head
   *  (stale/out-of-order ACKs are ignored), then re-push so the next one releases. */
  emoteDone(seq) {
    const head = this._emoteQueue[0];
    if (!head || head.seq !== seq) return; // stale ACK — ignore
    this._emoteQueue.shift();
    if (this._emoteWatchdog) { clearTimeout(this._emoteWatchdog); this._emoteWatchdog = null; }
    // Re-push the lobby so the new head (or null) reaches the TV; arm its watchdog.
    this.refreshGameLobby();
    this._armEmoteWatchdog();
  }

  /** Reset the queue (NOT the seq) when leaving the game-lobby runway entirely. */
  _clearEmoteQueue() {
    this._emoteQueue = [];
    if (this._emoteWatchdog) { clearTimeout(this._emoteWatchdog); this._emoteWatchdog = null; }
  }

  // ── BOARD REMOTE (P3) ─────────────────────────────────────────────────────

  /** Build standings sorted score desc, joinIndex asc (same as pushLobby in index.js). */
  _buildStandings() {
    return [...this.rm.room.allPlayers()]
      .sort((a, b) => (b.score || 0) - (a.score || 0) || (a.joinIndex || 0) - (b.joinIndex || 0))
      .map((p) => ({
        id: p.id,
        name: p.name,
        score: p.score || 0,
        color: p.displayColor || p.color || "#888888",
        isPablo: !!p.isPablo,
      }));
  }

  /** Push the board TV payload (selectedIndex + standings) and the right phone
   *  screen to every connected player (VIP gets the remote, others get wait).
   *  Sets currentPrompt on each so buildSnapshot carries it for RESUME. */
  _pushBoardRemote() {
    const room = this.rm.room;
    const index = room.boardIndex;
    const gameId = BOARD_ORDER[index];
    const gameName = GAME_META[gameId]?.name || gameId;
    const standings = this._buildStandings();

    // TV payload — the MARCADOR is HIDDEN by default and shown only when the VIP has
    // toggled it on (room._scoreboardShown), so the board stays clean between games.
    toTV(this.rm, SCENE.GAME_SELECT, {
      games: BOARD_ORDER,
      selectedIndex: index,
      standings,
      showScoreboard: !!room._scoreboardShown,
    });

    // Phone prompts — P3 BUG 3 FIX: iterate allPlayers() (not connectedPlayers())
    // so a VIP who is momentarily disconnected still gets currentPrompt written.
    // On reconnect, buildSnapshot reads currentPrompt and restores the remote.
    // toPlayer pushes only to connected players (no socket otherwise).
    for (const p of room.allPlayers()) {
      if (p.isPablo) {
        const data = {
          isVip: true,
          games: BOARD_ORDER.map((id) => ({ id, name: GAME_META[id]?.name || id })),
          index,
          current: { id: gameId, name: gameName },
          scoreboardShown: !!room._scoreboardShown, // drives the VIP "VER/OCULTAR MARCADOR" label
        };
        p.currentPrompt = { screen: SCREEN.GAME_SELECT_REMOTE, data };
        if (p.connected) toPlayer(this.rm, p.id, S2C.PROMPT, { screen: SCREEN.GAME_SELECT_REMOTE, data });
      } else {
        const data = { message: "El VIP está eligiendo el juego… mira la tele", isVip: false };
        p.currentPrompt = { screen: SCREEN.WAIT, data };
        if (p.connected) toPlayer(this.rm, p.id, S2C.PROMPT, { screen: SCREEN.WAIT, data });
      }
    }
  }

  /** Re-emit the current phase's TV payload — for a TV (host) reload/reconnect mid-night,
   *  so the big screen repaints the live scene instead of a blank one. The TV client also
   *  resumes to the right scene from the WELCOME snapshot; this gives that scene its data. */
  repushTV() {
    const phase = this.rm.room.phase;
    if (phase === PHASE.GAME_SELECT) {
      this._pushBoardRemote(); // board carousel + selectedIndex + standings (+ VIP remote)
    } else if (phase === PHASE.GAME_LOBBY) {
      this._pushGameLobby();
    } else if (phase === PHASE.GAME && this._ctx) {
      // Repaint the current sub-state for a TV reload/reconnect. All games push TV
      // through ctx.tv(), so this works even when a module has no custom hook.
      if (this._ctx.repushTV) this._ctx.repushTV();
      if (this._module?.onTvReconnect) {
        try { this._module.onTvReconnect(this._ctx); } catch (e) { console.error("onTvReconnect:", e); }
      }
    }
    // LOBBY is handled by index.js safeLobby() (it owns the QR build); INTRO/TUTORIAL/
    // SCOREBOARD/PORTAL/CEREMONY are short transient beats — the client resumes to the
    // scene from the snapshot and the next server event repaints it.
  }

  /** VIP phone sends BOARD_NAV {dir:"up"|"down"}: move the board highlight. */
  boardNav(dir) {
    const room = this.rm.room;
    const N = BOARD_ORDER.length;
    room.boardIndex = ((room.boardIndex + (dir === "up" ? -1 : 1)) % N + N) % N;
    this._pushBoardRemote();
  }

  /** VIP phone sends BOARD_PICK: pick the highlighted game (→ pickGame). */
  boardPick() {
    this.pickGame(BOARD_ORDER[this.rm.room.boardIndex]);
  }

  /** VIP phone sends SHOW_SCORE: toggle the MARCADOR (cumulative standings) on the TV
   *  board. The flag lives on the room so it survives a TV reconnect (repushTV). */
  toggleScoreboard() {
    const room = this.rm.room;
    room._scoreboardShown = !room._scoreboardShown;
    this._pushBoardRemote();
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
        if (this._ctx.paused) return;
        try { this._module.tick(dt, this._ctx); } catch (e) {
          console.error("[GameManager] tick error:", e);
        }
      }
    }, 100);
  }

  _stopTick() {
    if (this._tick) { clearInterval(this._tick); this._tick = null; }
  }

  isPaused() {
    return !!this._ctx?.paused || !!this._frozenRunway;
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
    // P4: fire-and-forget snapshot after every phase transition (night-level recovery).
    // NEVER awaited — must not block the event loop. Errors are swallowed by .catch(()=>{}).
    void snapshots.saveSnapshot(this.rm.room).catch(() => {});
  }

  /** Park all connected players on the waiting screen (no active task). */
  _parkAll(message = "Mira la tele") {
    for (const p of this.rm.room.connectedPlayers()) {
      p.currentPrompt = { screen: SCREEN.WAIT, data: { message } };
      toPlayer(this.rm, p.id, S2C.PROMPT, { screen: SCREEN.WAIT, data: { message } });
    }
  }

  /** Park everyone EXCEPT the VIP (waiting screen), and give the VIP the game-pick
   *  remote right away — used at the end of a game so the VIP can jump straight to
   *  the next game from the scoreboard, with no PORTAL screen and no host-N press.
   *  pickGame() handles the SCOREBOARD/PORTAL → GAME_SELECT transition when the VIP
   *  actually picks. The TV keeps showing the scoreboard until that pick happens. */
  _parkAllExceptVip(message = "Mira la tele") {
    const room = this.rm.room;
    const index = room.boardIndex;
    const gameId = BOARD_ORDER[index];
    const gameName = GAME_META[gameId]?.name || gameId;
    const postGame = room.phase === PHASE.SCOREBOARD || room.phase === PHASE.PORTAL;
    for (const p of room.allPlayers()) {
      if (p.isPablo) {
        const data = {
          isVip: true,
          games: BOARD_ORDER.map((id) => ({ id, name: GAME_META[id]?.name || id })),
          index,
          current: { id: gameId, name: gameName },
          scoreboardShown: !!room._scoreboardShown,
          postGame,
        };
        p.currentPrompt = { screen: SCREEN.GAME_SELECT_REMOTE, data };
        if (p.connected) toPlayer(this.rm, p.id, S2C.PROMPT, { screen: SCREEN.GAME_SELECT_REMOTE, data });
      } else if (p.connected) {
        p.currentPrompt = { screen: SCREEN.WAIT, data: { message } };
        toPlayer(this.rm, p.id, S2C.PROMPT, { screen: SCREEN.WAIT, data: { message } });
      }
    }
  }

  // ── PUBLIC ENTRY POINTS ───────────────────────────────────────────────────

  /** Host: start the night (LOBBY → GAME_SELECT). Night-locks characters here (once). */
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
    // D3: night-lock happens HERE (once, when the board opens) — not in empezar().
    // From this point every player's chosen Couso is permanent for the whole night.
    this.rm.room.setCharactersLocked(true);
    // P2: log the night start (fire-and-forget — never blocks gameplay).
    void analytics.startNight(this.rm.room).catch(() => {});
    this._setPhase(PHASE.GAME_SELECT);
    // P3: push the board TV payload (with selectedIndex) + phone remote to VIP
    this._pushBoardRemote();
    this._startTick();
  }

  /** Host: pick a game (GAME_SELECT → INTRO → GAME). D3: no per-game lobby.
   *  The board (GAME_SELECT) is where the VIP chooses; picking goes straight to INTRO. */
  pickGame(gameId, sockEntry) {
    const room = this.rm.room;
    // VIP can pick the next game straight off the post-game SCOREBOARD ("TOTAL DE LA
    // NOCHE") or the PORTAL hold — no need to land on GAME_SELECT first. This is the
    // ONLY way back to the board after a game ends (no host-N requirement), so without
    // this the VIP's pick silently no-ops and the TV looks stuck on the scoreboard.
    if (room.phase === PHASE.SCOREBOARD || room.phase === PHASE.PORTAL) {
      if (this._portalTimer) { clearTimeout(this._portalTimer); this._portalTimer = null; }
      this._enterGameSelect();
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
    // D3: gate on min-players HERE (empezar is now dead; nobody else checks)
    const minPlayers = mod.minPlayers || LIMITS.MIN_PLAYERS;
    const connected = room.connectedPlayers().length;
    if (connected < minPlayers) {
      if (sockEntry) {
        errorTo(sockEntry, "min_players", `Faltan jugadores: necesitáis ${minPlayers} (sois ${connected}).`);
      } else {
        // VIP phone path: route to the VIP player's socket
        const vip = room.pablo();
        if (vip && vip.id) {
          toPlayer(this.rm, vip.id, S2C.ERROR, { code: "min_players", message: `Faltan jugadores: necesitáis ${minPlayers} (sois ${connected}).` });
        }
      }
      return; // phase stays GAME_SELECT
    }
    // Clean up any previous game's state before starting the next
    this._pendingGame = gameId;
    this._teardownModule();
    this._clearEmoteQueue();
    this._clearVoiceQueue();
    // D3: straight to INTRO — no per-game lobby
    if (this._introTimer) { clearTimeout(this._introTimer); this._introTimer = null; }
    this._setPhase(PHASE.INTRO, gameId);
    toTV(this.rm, SCENE[gameId.toUpperCase()] || gameId, { state: "intro" });
    this._parkAll("¡Empieza el juego! Mira la tele.");
    this._introFiresAt = Date.now() + INTRO_HOLD_SEC * 1000; // HOST.PAUSE reads this to freeze the runway
    this._introTimer = setTimeout(() => {
      this._introTimer = null;
      this._enterTutorial(mod, gameId);
    }, INTRO_HOLD_SEC * 1000);
  }

  /** Open the per-game lobby for `gameId`. (NEW phase between board and the game.) */
  _enterGameLobby(gameId) {
    if (this._introTimer) { clearTimeout(this._introTimer); this._introTimer = null; }
    if (this._tutorialTimer) { clearTimeout(this._tutorialTimer); this._tutorialTimer = null; }
    this._teardownModule(); // any previous game's timers gone
    this._clearEmoteQueue(); // fresh lobby: drop any stale queued emotes (seq is preserved)
    this._clearVoiceQueue(); // …and any stale queued Couso lines (seq preserved)
    this._pendingGame = gameId;
    this._setPhase(PHASE.GAME_LOBBY, gameId);
    this._startTick();
    // PHASE 1: only re-pick characters when the night is NOT yet locked. Once the
    // first game has started (lock flipped in empezar), the between-game lobby keeps
    // everyone's chosen Couso and shows NO picker — just QR/roster.
    if (!this.rm.room.charactersLocked) {
      this.rm.room.clearCharacters();
      for (const p of this.rm.room.connectedPlayers()) {
        if (!p.spectator) pushCharacterSelect(this.rm, p, { title: "Elige tu Couso para este juego", inGameLobby: true });
      }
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
      // HEAD of the emote queue (or null): {playerId, emote, seq}. The TV plays it,
      // then ACKs with HOST.EMOTE_DONE {seq}; we dequeue and re-push the next head.
      emote: this._emoteHead(),
      ...extra,
    });
    // arm the watchdog for the current head (re-arm only when the head changes, so
    // re-pushes from roster updates don't keep resetting the grace window).
    const head = this._emoteHead();
    if (head && head.seq !== this._watchedSeq) {
      this._watchedSeq = head.seq;
      this._armEmoteWatchdog();
    } else if (!head) {
      this._watchedSeq = null;
    }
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
    // D3: night-lock moved to start() — empezar() no longer sets it.
    // (Kept comment so a grep for setCharactersLocked finds the surviving call in start())
    this._setPhase(PHASE.INTRO, gameId);
    toTV(this.rm, SCENE[gameId.toUpperCase()] || gameId, { state: "intro" });
    this._parkAll("¡Empieza el juego! Mira la tele.");
    if (this._introTimer) clearTimeout(this._introTimer);
    // INTRO is now a short sting; after it, step into the TUTORIAL beat (not the game).
    this._introFiresAt = Date.now() + INTRO_HOLD_SEC * 1000; // HOST.PAUSE reads this to freeze the runway
    this._introTimer = setTimeout(() => { this._introTimer = null; this._enterTutorial(mod, gameId); }, INTRO_HOLD_SEC * 1000);
  }

  /** TUTORIAL beat: show per-game how-to steps + countdown, then auto-start the game.
   *  The VIP may SALTAR (HOST.SKIP_TUTORIAL) to start immediately. */
  _enterTutorial(mod, gameId) {
    const room = this.rm.room;
    this._setPhase(PHASE.TUTORIAL, gameId);
    const vip = (room.pablo() || {}).id || null;
    toTV(this.rm, SCENE.TUTORIAL, {
      game: gameId,
      steps: tutorialSteps(gameId),
      seconds: TUTORIAL_SEC,
      vip,
    });
    // Phones wait; only the VIP gets the SALTAR affordance.
    for (const p of room.connectedPlayers()) {
      const canSkip = !!p.isPablo;
      const data = { message: canSkip ? "Pulsa SALTAR para empezar ya." : "Mira la tele: cómo se juega.", tutorial: true, canSkip };
      p.currentPrompt = { screen: SCREEN.WAIT, data };
      toPlayer(this.rm, p.id, S2C.PROMPT, { screen: SCREEN.WAIT, data });
    }
    if (this._tutorialTimer) clearTimeout(this._tutorialTimer);
    this._tutorialFiresAt = Date.now() + TUTORIAL_SEC * 1000; // HOST.PAUSE reads this to freeze the runway
    this._tutorialTimer = setTimeout(() => {
      this._tutorialTimer = null;
      this._startGame(mod, gameId);
    }, TUTORIAL_SEC * 1000);
  }

  /** VIP pressed SALTAR — clear the tutorial timer and start the game now. */
  skipTutorial(player) {
    const room = this.rm.room;
    if (room.phase !== PHASE.TUTORIAL) return;
    if (!player || !player.isPablo) return; // VIP-only; non-VIP ignored
    const gameId = this._pendingGame;
    const mod = registry.get(gameId);
    if (!mod) return;
    if (this._tutorialTimer) { clearTimeout(this._tutorialTimer); this._tutorialTimer = null; }
    this._startGame(mod, gameId);
  }

  _startGame(mod, gameId) {
    const room = this.rm.room;
    // Tear down any previous game
    this._teardownModule();
    this._resetModuleState(mod);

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
      game: gameId, // lets the shared ScoreboardScene make per-game choices (e.g. ambience)
      ...payload,
    });
    // TERMINAL scoreboard (not a between-round partial) → VIP gets the next-game
    // remote immediately, so they're never stuck waiting on a host keypress.
    if (!payload.partial) this._parkAllExceptVip("Mira la tele");
    else this._parkAll("Mira la tele");
    // P5 STALL FIX: only tear down the ctx for a TERMINAL scoreboard.
    //   • partial:true  → BETWEEN-round scoreboard. The module is inside its reveal
    //     callback and is about to schedule the next round via ctx.after(...). Tearing
    //     down here flips ctx._torn=true, which makes that subsequently-scheduled
    //     after() a NO-OP (context.js after(): `if (_torn) return {cancel(){}}`), so
    //     the next round NEVER starts and the game hangs at the first partial board.
    //     Leaving the ctx ALIVE lets the next-round timer survive. The module owns its
    //     own round lifecycle and tears down at endGame / a terminal scoreboard.
    //   • not partial   → TERMINAL scoreboard (the game's final board, e.g. quixort:311
    //     / survive:635 call ctx.toScoreboard({rows}) once after the LAST round). The
    //     game is over here, so tear down the per-round timers as before. (Games that
    //     end via ctx.endGame() take the _endGame() path, which already fully tears
    //     down via _teardownModule() — unchanged.)
    if (!payload.partial && this._ctx) this._ctx._teardown();
  }

  /** Called by ctx.endGame(results) — game is fully over. */
  _endGame(results = {}) {
    const gameId = this.rm.room.game;
    const rows = this._ctx ? this._ctx.scoreboard() : [];
    // P2: capture standings + boardIndex BEFORE teardown (ctx is nulled by _teardownModule).
    // scoreboard() rows carry `delta` = per-game score earned this game (not cumulative).
    const _bi = this.rm.room.boardIndex;
    // Harvest award stats this game recorded (ctx.recordStat → ceremony awards). BEFORE teardown.
    const _stats = this._ctx ? this._ctx.getStats() : [];
    void analytics.logGameResults(gameId, _bi, rows).catch(() => {});
    void analytics.logGameStats(gameId, _stats).catch(() => {});
    // In-memory accumulator for the night-end awards (DB-independent, survives an outage).
    this._accumulateNightStats(gameId, rows, _stats);
    this._teardownModule();

    this._setPhase(PHASE.SCOREBOARD, gameId);
    toTV(this.rm, SCENE.SCOREBOARD, { rows, game: gameId, ...results });
    this._parkAllExceptVip("Mira la tele");
  }

  /** Accumulate one finished game into room._nightStats for the night-end awards.
   *  rows = ctx.scoreboard() (sorted score desc → index = placement-1). statRows =
   *  ctx.getStats() ([{id, stats:{key:val}}]). Stats merge per the award catalog's intent:
   *  most fields ADD across games, but *Ms (reaction) keeps MIN, *Distance keeps MIN,
   *  landslidePct keeps MAX, worstOrderError keeps MAX. */
  _accumulateNightStats(gameId, rows, statRows) {
    const room = this.rm.room;
    if (!room._nightStats) {
      room._nightStats = {
        players: room.allPlayers().filter((p) => !p.spectator).map((p, i) => ({
          id: p.id, name: p.name, character: p.character || null,
          color: p.displayColor || p.color || "#888888", isPablo: !!p.isPablo,
          joinIndex: typeof p.joinIndex === "number" ? p.joinIndex : i,
        })),
        games: [],
        stats: {},
      };
    }
    const ns = room._nightStats;
    // placements from this game's standings (rows are score-desc; ties share the row order)
    const placements = {};
    (rows || []).forEach((r, i) => { if (r && r.id) placements[r.id] = i + 1; });
    ns.games.push({ game: gameId, placements });
    // merge stat counters with the right reducer per key suffix
    const reducer = (key, cur, val) => {
      if (cur === undefined) return val;
      if (/Ms$|Distance$/.test(key)) return Math.min(cur, val); // fastest / closest-to-50
      if (/^landslidePct$|^worstOrderError$/.test(key)) return Math.max(cur, val);
      return cur + val; // default: accumulate
    };
    for (const row of statRows || []) {
      if (!row || !row.id || !row.stats) continue;
      const dst = ns.stats[row.id] || (ns.stats[row.id] = {});
      for (const [k, v] of Object.entries(row.stats)) {
        if (typeof v === "number" && !Number.isNaN(v)) dst[k] = reducer(k, dst[k], v);
      }
    }
    // keep the player list current (a late joiner who played later games)
    const known = new Set(ns.players.map((p) => p.id));
    for (const p of room.allPlayers()) {
      if (p.spectator || known.has(p.id)) continue;
      ns.players.push({ id: p.id, name: p.name, character: p.character || null,
        color: p.displayColor || p.color || "#888888", isPablo: !!p.isPablo,
        joinIndex: typeof p.joinIndex === "number" ? p.joinIndex : ns.players.length });
    }
  }

  /** Tear down the active module cleanly. */
  _teardownModule() {
    const mod = this._module;
    if (this._ctx) {
      try { mod?.teardown?.(this._ctx); } catch {}
      this._ctx._teardown();
      this._ctx = null;
    }
    this._resetModuleState(mod);
    this._module = null;
  }

  /** Registry game modules are singletons. Always remove private state before reuse. */
  _resetModuleState(mod) {
    if (!mod || typeof mod !== "object") return;
    try { mod.reset?.(); } catch {}
    if (Object.prototype.hasOwnProperty.call(mod, "_state")) mod._state = null;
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
    this._frozenRunway = null;
    this.rm.room.activateAllPlayers?.();
    this._setPhase(PHASE.GAME_SELECT);
    // P3: push board TV payload (selectedIndex) + phone remote to VIP
    this._pushBoardRemote();
  }

  /** Volver a selección de juegos — abort from a game / intro / scoreboard → board. */
  skip(sockEntry) {
    const room = this.rm.room;
    const ok = [PHASE.GAME, PHASE.INTRO, PHASE.TUTORIAL, PHASE.GAME_LOBBY, PHASE.SCOREBOARD, PHASE.PORTAL];
    if (!ok.includes(room.phase)) {
      if (sockEntry) errorTo(sockEntry, "not_now", "Ya estás en el tablero.");
      return;
    }
    if (this._introTimer) { clearTimeout(this._introTimer); this._introTimer = null; }
    if (this._tutorialTimer) { clearTimeout(this._tutorialTimer); this._tutorialTimer = null; }
    if (this._portalTimer) { clearTimeout(this._portalTimer); this._portalTimer = null; }
    this._teardownModule();
    this._clearEmoteQueue();
    this._clearVoiceQueue();
    this._pendingGame = null;
    this._frozenRunway = null;
    this.rm.room.activateAllPlayers?.();
    this._setPhase(PHASE.GAME_SELECT);
    // P3: push board TV payload (selectedIndex) + phone remote to VIP
    this._pushBoardRemote();
  }

  /** Host: "nueva noche" — wipe all scores, UNLOCK characters (so the party
   *  re-picks for a fresh night), then return to the board. Rides the C2S.HOST
   *  transport gate (ws.js:63) — TV/host socket only, no extra auth here. */
  newNight() {
    if (this._introTimer) { clearTimeout(this._introTimer); this._introTimer = null; }
    if (this._tutorialTimer) { clearTimeout(this._tutorialTimer); this._tutorialTimer = null; }
    if (this._portalTimer) { clearTimeout(this._portalTimer); this._portalTimer = null; }
    this._teardownModule();
    this._clearEmoteQueue();
    this._clearVoiceQueue();
    this._pendingGame = null;
    this._frozenRunway = null;
    // Pure state reset lives on the Room (scores+coins → 0, charactersLocked → false).
    this.rm.room.newNight();
    // Phase 3: drop the cached night-winner so a fresh night recomputes from scratch
    // (a new coin flip among the new top scorers, not last night's frozen result).
    // Room.js is not ours to touch, so we clear the cache field here at the GameManager
    // seam — newNight() is the single place a night ends.
    this.rm.room._nightWinnerId = null;
    this.rm.room._nightStats = null; // fresh night → fresh award accumulator
    resetContentHistory(); // fresh night → every game's content pool is fully available again
    console.log("[GameManager] NEW_NIGHT — scores reset, characters unlocked; back to lobby.");
    broadcastRoster(this.rm); // scoreboard/roster surfaces refresh to all-zero, no winner
    // BUG 1 FIX: land in PHASE.LOBBY (not GAME_SELECT) so start() can re-run
    // and re-apply the night-lock on night 2. Landing in GAME_SELECT would skip
    // the start() gated on PHASE.LOBBY, leaving characters permanently unlocked.
    this._setPhase(PHASE.LOBBY);
    // Re-push char-select to every non-spectator so they can pick their Couso for
    // the new night (characters are now unlocked again after newNight()).
    for (const p of this.rm.room.connectedPlayers()) {
      if (!p.spectator) {
        pushCharacterSelect(this.rm, p, { title: "Nueva noche — elige tu Couso" });
      }
    }
  }

  // ── P4 RESUME / FRESH NIGHT ───────────────────────────────────────────────

  /** Host chose RESUME_NIGHT: the snapshot has already been hydrated into the room
   *  by index.js at boot. Push the live scene (board + phone prompts if GAME_SELECT;
   *  lobby if LOBBY; ceremony if CEREMONY). */
  _resumeNight() {
    const phase = this.rm.room.phase;
    broadcastRoster(this.rm); // bring every newly-connected socket up to date
    if (phase === PHASE.GAME_SELECT) {
      this._pushBoardRemote();
      this._startTick();
    } else if (phase === PHASE.CEREMONY) {
      const { standings, winnerId, awards, nightStats } = this.buildCeremonyPayload();
      toTV(this.rm, SCENE.CEREMONY, { standings, winnerId, awards, nightStats });
      this._parkAll("¡Ceremonia de despedida!");
    } else {
      // LOBBY or any other safe phase — the TV renders the join lobby naturally
      // (index.js's onTvConnected → safeLobby covers it). Nothing extra needed.
    }
  }

  /** Host chose FRESH_NIGHT: forget the snapshot, go to LOBBY (the normal boot path). */
  _freshNight() {
    if (this._introTimer) { clearTimeout(this._introTimer); this._introTimer = null; }
    if (this._tutorialTimer) { clearTimeout(this._tutorialTimer); this._tutorialTimer = null; }
    if (this._portalTimer) { clearTimeout(this._portalTimer); this._portalTimer = null; }
    this._teardownModule();
    this._clearEmoteQueue();
    this._clearVoiceQueue();
    this._pendingGame = null;
    this._frozenRunway = null;
    this._stopTick();
    // Wipe any hydrated state and start a clean room (LOBBY, no players).
    // Player._seq stays wherever it is — fresh joiners just get higher ids (no collision risk).
    this.rm.room.players.clear();
    this.rm.room._joinSeq = 0;
    this.rm.room.game = null;
    this.rm.room.boardIndex = 0;
    this.rm.room.charactersLocked = false;
    this.rm.room._nightWinnerId = null;
    this.rm.room._nightStats = null;
    broadcastRoster(this.rm);
    this._setPhase(PHASE.LOBBY);
  }

  /** Build the ceremony payload: a ranked, tie-broken standings + the night's winner.
   *
   *  PURE-ish helper (no socket writes) so the payload shape is unit-testable in
   *  isolation (test/ceremony.test.mjs calls this directly). It DOES have one side
   *  effect by design: the FIRST time it runs it caches the chosen winner on the room
   *  (`room._nightWinnerId`) so re-entry (a second TO_CEREMONY) is STABLE — a sudden-
   *  death coin-flip among tied leaders must not re-roll a different winner on replay.
   *
   *  Reads p.score / p.name / p.character / p.isPablo / p.color / p.id off the
   *  persistent Player records via room.allPlayers() — we CANNOT use ctx.scoreboard()
   *  here because toCeremony() runs AFTER _teardownModule() (no live _ctx), and that
   *  projection omits `character` anyway (which the scene needs for the winner video +
   *  sprite + one-liner).
   *
   *  @returns {{ standings: Array<{id,name,character,score,isPablo,color,tie}>, winnerId: string|null }}
   */
  buildCeremonyPayload() {
    const room = this.rm.room;
    // include everyone who has a slot this night (incl. in-grace disconnects — they
    // still earned their score). Sort score desc; stable tie order by joinIndex so the
    // standings list itself is deterministic (the WINNER among ties is the coin flip).
    const players = [...room.allPlayers()].sort(
      (a, b) => (b.score || 0) - (a.score || 0) || (a.joinIndex || 0) - (b.joinIndex || 0),
    );

    // top score + everyone sharing it = the tie group (the coin-flip pool).
    const topScore = players.length ? (players[0].score || 0) : null;
    const leaders = players.filter((p) => (p.score || 0) === topScore);
    const isGenuineTie = leaders.length > 1;

    const standings = players.map((p) => ({
      id: p.id,
      name: p.name,
      character: p.character || null,
      score: p.score || 0,
      isPablo: !!p.isPablo,
      color: p.displayColor || p.color || "#888888",
      // flag a row that genuinely shares the top score with at least one other player.
      tie: isGenuineTie && (p.score || 0) === topScore,
    }));

    // WINNER — computed ONCE then cached on the room so a second TO_CEREMONY (re-entry,
    // onSettled replay, or the host bouncing back to the scene) reuses the SAME winner.
    // Sudden-death tie = a server-side coin flip among the tied leaders (Math.random is
    // fine on the server; the result is frozen by the cache so the TV never sees it change).
    let winnerId = room._nightWinnerId || null;
    const stillValid = winnerId && players.some((p) => p.id === winnerId);
    if (!stillValid) {
      if (!leaders.length) {
        winnerId = null; // 0 players → no winner; the scene handles null gracefully
      } else if (leaders.length === 1) {
        winnerId = leaders[0].id; // clear leader
      } else {
        winnerId = leaders[Math.floor(Math.random() * leaders.length)].id; // coin flip
      }
      room._nightWinnerId = winnerId; // freeze it for stable re-entry
    }

    // Night-end AWARDS, computed from the in-memory accumulator (DB-independent). Empty
    // array if no games were finished this night. Deterministic → stable on re-entry.
    let awards = [];
    try {
      if (room._nightStats) awards = computeAwards(room._nightStats, standings, winnerId);
    } catch (e) { console.error("[GameManager] computeAwards:", e); }

    // Raw per-player night stats digest (flattened + name-resolved) so the ceremony
    // credits roll can interleave "métricas de la noche" lines. null when nothing accrued.
    let nightStats = null;
    try {
      const ns = room._nightStats;
      if (ns && Array.isArray(ns.players) && ns.players.length) {
        nightStats = ns.players.map((p) => ({ id: p.id, name: p.name, stats: (ns.stats && ns.stats[p.id]) || {} }));
      }
    } catch (e) { console.error("[GameManager] nightStats digest:", e); }

    return { standings, winnerId, awards, nightStats };
  }

  /** Host: jump to ceremony (terminal). Crowns the best Couso of the night. */
  toCeremony() {
    if (this._introTimer) { clearTimeout(this._introTimer); this._introTimer = null; }
    if (this._tutorialTimer) { clearTimeout(this._tutorialTimer); this._tutorialTimer = null; }
    if (this._portalTimer) { clearTimeout(this._portalTimer); this._portalTimer = null; }
    this._teardownModule();
    const { standings, winnerId, awards, nightStats } = this.buildCeremonyPayload();
    // P2: close the night analytics row (fire-and-forget — never blocks gameplay).
    void analytics.endNight(winnerId, standings).catch(() => {});
    this._setPhase(PHASE.CEREMONY);
    toTV(this.rm, SCENE.CEREMONY, { standings, winnerId, awards, nightStats });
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
      case HOST.BOARD_NAV: {
        // VIP phone (post-game remote) + TV keyboard backup: ArrowUp/Down → move board
        // highlight. Allowed from SCOREBOARD/PORTAL too — the VIP gets the remote right
        // off the post-game scoreboard (see _parkAllExceptVip) and needs to browse the
        // board before picking, with no GAME_SELECT/host-N prerequisite.
        const navPhase = this.rm.room.phase;
        const navOk = navPhase === PHASE.GAME_SELECT || navPhase === PHASE.SCOREBOARD || navPhase === PHASE.PORTAL;
        if (navOk && (payload?.dir === "up" || payload?.dir === "down")) {
          this.boardNav(payload.dir);
        }
        break;
      }
      case HOST.BOARD_PICK: {
        // VIP phone (post-game remote) + TV keyboard backup: Enter → pick highlighted
        // game. pickGame() itself handles the SCOREBOARD/PORTAL → GAME_SELECT jump.
        const pickPhase = this.rm.room.phase;
        if (pickPhase === PHASE.GAME_SELECT || pickPhase === PHASE.SCOREBOARD || pickPhase === PHASE.PORTAL) {
          this.boardPick();
        }
        break;
      }
      case HOST.EMPEZAR:
        // TV-initiated start: route the min-players error to the VIP's PHONE.
        // (sockEntry is the TV socket — it has no player .id — so pass the VIP Player.)
        this.empezar(this.rm.room.pablo());
        break;
      case HOST.EMOTE_DONE:
        // TV ACK that the current game-lobby emote finished; release the next.
        this.emoteDone(payload?.seq);
        break;
      case HOST.CUE_DONE:
        // TV ACK that the current Couso voice line finished; release the next.
        this.voiceDone(payload?.id);
        break;
      case HOST.NEXT:
        this.next(sockEntry);
        break;
      case HOST.PAUSE: {
        // Escape pause menu opened → FREEZE whatever clock is currently driving
        // the night forward. Three cases:
        //   active ctx     → the running game's timers, including partial-scoreboard
        //                    interstitials scheduled from that same ctx.
        //   INTRO/TUTORIAL → the runway's RAW setTimeout (_introTimer/_tutorialTimer)
        //                    — these live OUTSIDE ctx, so without this branch a pause
        //                    during the intro sting or tutorial froze NOTHING and the
        //                    game started + ran on behind the menu.
        //   anything else  → no live clock to freeze unless an active ctx is present.
        const ph = this.rm.room.phase;
        if (this._ctx) this._ctx.pauseTimers();
        if (ph === PHASE.INTRO && this._introTimer) {
          clearTimeout(this._introTimer); this._introTimer = null;
          this._frozenRunway = { kind: "intro", remaining: Math.max(0, (this._introFiresAt || 0) - Date.now()) };
        } else if (ph === PHASE.TUTORIAL && this._tutorialTimer) {
          clearTimeout(this._tutorialTimer); this._tutorialTimer = null;
          this._frozenRunway = { kind: "tutorial", remaining: Math.max(0, (this._tutorialFiresAt || 0) - Date.now()) };
        }
        break;
      }
      case HOST.RESUME: {
        // Escape pause menu closed → re-arm whatever PAUSE froze, with the time
        // it had left. Safe no-op if not paused / no live clock.
        if (this._ctx) this._ctx.resumeTimers();
        if (this._frozenRunway) {
          const { kind, remaining } = this._frozenRunway;
          this._frozenRunway = null;
          const gameId = this._pendingGame;
          const mod = gameId ? registry.get(gameId) : null;
          if (mod) {
            if (kind === "intro") {
              this._introFiresAt = Date.now() + remaining;
              this._introTimer = setTimeout(() => { this._introTimer = null; this._enterTutorial(mod, gameId); }, remaining);
            } else {
              this._tutorialFiresAt = Date.now() + remaining;
              this._tutorialTimer = setTimeout(() => { this._tutorialTimer = null; this._startGame(mod, gameId); }, remaining);
            }
          }
        }
        break;
      }
      case HOST.SKIP:
      case HOST.TO_BOARD:
        this.skip(sockEntry); // abort current game/lobby → game selection
        break;
      case HOST.TO_GAME_LOBBY:
        // D3: per-game lobby is gone — repoint to skip() → GAME_SELECT board.
        // (The pause menu's "back to lobby" now returns to the board, not a dead phase.)
        this.skip(sockEntry);
        break;
      case HOST.TO_CEREMONY:
        this.toCeremony();
        break;
      case HOST.NEW_NIGHT:
        this.newNight();
        break;
      case HOST.RESUME_NIGHT:
        // P4: the TV host chose to resume the previous night. index.js's onHost has
        // already called hydrateRoom(rm, rm._bootSnap) (and cleared _bootSnap); here we
        // just push the live state for the (now-restored) phase.
        this._resumeNight();
        break;
      case HOST.FRESH_NIGHT:
        // P4: host chose to start fresh — discard the pending snapshot and stay in LOBBY.
        this._freshNight();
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
    if (this._ctx.paused) return;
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
      // PHASE 1: GAME_LOBBY is JOINABLE (lifecycle.js:144) so this joiner is a real
      // player, NOT a spectator. If the night is already locked, picks are frozen —
      // suppress the picker but push a WAIT screen so the phone never renders blank
      // (and RESUME restores it: set currentPrompt, don't just send).
      if (!player.spectator) {
        if (this.rm.room.charactersLocked) {
          player.currentPrompt = { screen: SCREEN.WAIT, data: { message: "¡En marcha! Mira la tele." } };
          toPlayer(this.rm, player.id, S2C.PROMPT, { screen: SCREEN.WAIT, data: { message: "¡En marcha! Mira la tele." } });
        } else {
          pushCharacterSelect(this.rm, player, { title: "Elige tu Couso para este juego", inGameLobby: true });
        }
      }
      // A fresh joiner emotes only if they ALREADY have a character (e.g. a resume
      // that kept it, or a pre-pick). The normal join→pick flow emotes on the PICK
      // (onCharacterPicked), so an unpicked "?" placeholder dino never kicks.
      if (!isResume && !player.spectator && player.character) this._enqueueEmote(player.id);
      this._pushGameLobby();
    }
    if (!this._module || !this._ctx) return;
    try {
      this._module.onPlayerJoin?.(player, this._ctx);
    } catch {}
  }

  /** Called from index.js when a player PICKS a character (intent), so a fresh pick
   *  in the main lobby or game-lobby triggers a roster refresh + emote. */
  onCharacterPicked(player) {
    if (!player || player.spectator) return;
    const phase = this.rm.room.phase;
    if (phase === PHASE.GAME_LOBBY) {
      this._enqueueEmote(player.id);
      this._pushGameLobby();
    }
    // In PHASE.LOBBY the TV scene is LOBBY (handled by pushLobby in index.js);
    // the broadcastRoster in characterFlow.handleSelectCharacter already updates
    // the roster — nothing more needed here for LOBBY phase picks.
  }

  /** Called from lifecycle hooks when a player's grace expires. */
  onPlayerLeave(player) {
    if (this.rm.room.phase === PHASE.GAME_LOBBY) this._pushGameLobby();
    if (!this._module || !this._ctx) return;
    if (this._ctx.paused) return;
    try {
      this._module.onPlayerLeave?.(player, this._ctx);
    } catch {}
  }

  /** Called from lifecycle hooks on disconnect (grace started). */
  onPlayerDrop(player) {
    if (this.rm.room.phase === PHASE.GAME_LOBBY) this._pushGameLobby();
    if (!this._module || !this._ctx) return;
    if (this._ctx.paused) return;
    try {
      this._module.onPlayerLeave?.(player, this._ctx);
    } catch {}
  }
}
