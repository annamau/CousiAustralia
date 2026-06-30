// Connection lifecycle: HELLO/WELCOME, JOIN, RESUME (same-slot reconnect),
// HEARTBEAT, DISCONNECT_GRACE, snapshot builder. (SERVER_PHONE_SPEC §6)
//
// The Safari reality (research): a phone's socket can read OPEN but be dead after a
// screen lock; the phone forces a reconnect on wake and RESUMEs with its token. The
// RESUME handler MUST be race-safe: clear the grace timer → unbind the old socket →
// bind the new → broadcast roster, in that order.
import { ROLE, S2C, LIMITS, PHASE } from "../src/shared/protocol.js";
import { makeToken } from "./ids.js";
import { toSocket, errorTo, broadcastRoster } from "./send.js";

const NAME_RE = /^[\p{L}\p{N} .,'!?_\-]+$/u; // printable-ish, no control chars

function cleanName(raw) {
  return String(raw || "").trim().replace(/\s+/g, " ").slice(0, LIMITS.NAME_MAX);
}

/** Build the snapshot a client renders immediately (lobby or mid-game catch-up). */
export function buildSnapshot(rm, player) {
  const room = rm.room;
  return {
    phase: room.phase,
    game: room.game,
    roster: room.roster(),
    // the player's current per-player prompt (so RESUME lands on the exact screen)
    prompt: player ? player.currentPrompt : null,
    // P3: the board highlight index so a reconnecting VIP's phone knows which game
    // is highlighted (the remote prompt also carries it, but include here for clarity)
    boardIndex: room.boardIndex,
  };
}

/** First message on any socket. {role, token?, name?} */
export function onHello(rm, socketId, d, hooks) {
  const sockEntry = rm.sock(socketId);
  if (!sockEntry) return;
  const role = d.role === ROLE.TV ? ROLE.TV : ROLE.PLAYER;
  rm.setRole(socketId, role);

  if (role === ROLE.TV) {
    // TV (host) binds; re-bind hostId on (re)connect.
    rm.room.hostId = socketId;
    const token = d.token || makeToken();
    // P4: if a recent crash-recovery snapshot exists (stashed on rm._bootSnap at boot),
    // include a resumable summary in WELCOME so the TV can show the resume prompt.
    const bootSnap = rm._bootSnap || null;
    const resumable = bootSnap ? {
      resumable: true,
      playerCount: (bootSnap.players || []).length,
      phase: bootSnap.phase,
      savedAt: bootSnap.savedAt || null,
      // Include a brief leader summary so the TV prompt can show "líder: Y".
      leader: (() => {
        const ps = (bootSnap.players || []).filter((p) => !p.isBot);
        if (!ps.length) return null;
        const sorted = ps.slice().sort((a, b) => (b.score || 0) - (a.score || 0));
        return sorted[0].name || null;
      })(),
    } : { resumable: false };
    toSocket(sockEntry, S2C.WELCOME, {
      role: ROLE.TV,
      token,
      roomCode: rm.room.code,
      you: null,
      snapshot: { ...buildSnapshot(rm, null), ...resumable },
    });
    broadcastRoster(rm);
    hooks?.onTvConnected?.();
    return;
  }

  // PLAYER: a token may RESUME an existing slot; otherwise issue a session token,
  // the player must still JOIN to occupy a roster slot.
  if (d.token) {
    const existing = rm.room.findByToken(d.token);
    if (existing) {
      resumePlayer(rm, socketId, existing, hooks);
      return;
    }
  }
  const token = makeToken();
  toSocket(sockEntry, S2C.WELCOME, {
    role: ROLE.PLAYER,
    token,
    roomCode: rm.room.code,
    you: null, // not joined yet
    snapshot: buildSnapshot(rm, null),
  });
}

/** Explicit RESUME (phone reconnect). {token} */
export function onResume(rm, socketId, d, hooks) {
  const sockEntry = rm.sock(socketId);
  if (!sockEntry) return;
  const existing = d.token ? rm.room.findByToken(d.token) : null;
  if (!existing) {
    errorTo(sockEntry, "bad_token", "Tu sesión caducó. Vuelve a entrar.");
    return;
  }
  resumePlayer(rm, socketId, existing, hooks);
}

function resumePlayer(rm, socketId, player, hooks) {
  // RACE-SAFE ORDER (research §A trap 4):
  // 1) clear grace timer  2) unbind old socket  3) bind new  4) broadcast
  if (player.graceTimer) {
    clearTimeout(player.graceTimer);
    player.graceTimer = null;
  }
  const oldSocketId = player.socketId;
  if (oldSocketId && oldSocketId !== socketId) {
    const old = rm.sock(oldSocketId);
    if (old) old.playerId = null;
  }
  rm.bindPlayer(socketId, player.id);
  player.connected = true;
  player.lastSeen = Date.now();

  const sockEntry = rm.sock(socketId);
  toSocket(sockEntry, S2C.WELCOME, {
    role: ROLE.PLAYER,
    token: player.token,
    roomCode: rm.room.code,
    you: player.toRoster(),
    snapshot: buildSnapshot(rm, player),
  });
  broadcastRoster(rm);
  // let the active game re-push this player's current sub-state prompt
  hooks?.onPlayerJoin?.(player, /* isResume */ true);
}

/** JOIN: occupy a roster slot. {name, roomCode} */
export function onJoin(rm, socketId, d, hooks) {
  const sockEntry = rm.sock(socketId);
  if (!sockEntry) return;
  const room = rm.room;

  const name = cleanName(d.name);
  if (!name || !NAME_RE.test(name)) {
    errorTo(sockEntry, "name_invalid", "Nombre no válido.");
    return;
  }
  const code = String(d.roomCode || "").trim().toUpperCase();
  if (code !== room.code) {
    errorTo(sockEntry, "bad_room", "Código de sala incorrecto.");
    return;
  }
  // name uniqueness across connected + in-grace (a same-name reconnect uses RESUME)
  if (room.findByName(name)) {
    errorTo(sockEntry, "name_taken", "Ese nombre ya está cogido.");
    return;
  }
  if (!room.canJoin()) {
    errorTo(sockEntry, "room_full", "La sala está llena (8 máx).");
    return;
  }

  const token = makeToken();
  const player = room.addPlayer({ token, name });
  // You can JOIN AND PLAY from the global lobby (LOBBY), the board (GAME_SELECT), or a
  // per-game lobby (GAME_LOBBY) — those are all "waiting to start" states. Only a join
  // while a game is actively running becomes a spectator (activates next GAME_SELECT).
  const JOINABLE = new Set([PHASE.LOBBY, PHASE.GAME_SELECT, PHASE.GAME_LOBBY]);
  player.spectator = !JOINABLE.has(room.phase);
  rm.bindPlayer(socketId, player.id);

  toSocket(sockEntry, S2C.WELCOME, {
    role: ROLE.PLAYER,
    token: player.token,
    roomCode: room.code,
    you: player.toRoster(),
    snapshot: buildSnapshot(rm, player),
  });
  broadcastRoster(rm);
  hooks?.onPlayerJoin?.(player, /* isResume */ false);
}

/** HEARTBEAT: ack + freshness. */
export function onHeartbeat(rm, socketId) {
  const sockEntry = rm.sock(socketId);
  if (!sockEntry) return;
  if (sockEntry.playerId) {
    const p = rm.room.player(sockEntry.playerId);
    if (p) p.lastSeen = Date.now();
  }
  toSocket(sockEntry, S2C.HEARTBEAT_ACK, { t: Date.now() });
}

/** Socket closed (or ws-ping timeout): start the disconnect grace. */
export function onSocketClose(rm, socketId, hooks) {
  const sockEntry = rm.sock(socketId);
  if (!sockEntry) return;
  const { role, playerId } = sockEntry;
  rm.detach(socketId);

  if (role === ROLE.TV && rm.room.hostId === socketId) {
    rm.room.hostId = null;
    hooks?.onTvDisconnected?.();
    return;
  }
  if (!playerId) return;
  const player = rm.room.player(playerId);
  if (!player || player.socketId !== socketId) return; // already rebound elsewhere

  player.connected = false;
  player.socketId = null;
  broadcastRoster(rm);

  player.graceTimer = setTimeout(() => {
    player.graceTimer = null;
    // grace expired: release the slot
    rm.room.removePlayer(player.id);
    broadcastRoster(rm);
    hooks?.onPlayerLeave?.(player);
  }, LIMITS.DISCONNECT_GRACE_MS);

  hooks?.onPlayerDrop?.(player); // module may note the drop (vote pending, etc.)
}
