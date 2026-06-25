// WebSocketServer wiring: connection registry, ws-level ping/pong keepalive (catches
// half-open sockets the app heartbeat can't — research §A), raw msg dispatch to the
// lifecycle + (later) the GameManager. (SERVER_PHONE_SPEC §6.5)
import { WebSocketServer } from "ws";
import { parse, C2S, LIMITS } from "../src/shared/protocol.js";
import {
  onHello, onJoin, onResume, onHeartbeat, onSocketClose,
} from "./lifecycle.js";

const WS_PING_MS = 10000; // server pings every ~10s
const MAX_PAYLOAD = 500 * 1024; // 500KB — guards Tee K.O. PNG frames (research §A trap 3)

/**
 * @param server  the http.Server to attach to (shares port 8080)
 * @param rm      RoomManager
 * @param hooks   { onHost(action,payload,sockEntry), onIntent(player,action,payload),
 *                  onPlayerJoin, onPlayerLeave, onPlayerDrop, onTvConnected, onTvDisconnected }
 */
export function startWS(server, rm, hooks = {}) {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: MAX_PAYLOAD });

  wss.on("connection", (ws) => {
    const socketId = rm.attach(ws);
    ws._isAlive = true;
    ws.on("pong", () => { ws._isAlive = true; });

    ws.on("message", (raw) => {
      const m = parse(raw.toString());
      if (!m) return;
      dispatch(rm, socketId, m, hooks);
    });

    ws.on("close", () => onSocketClose(rm, socketId, hooks));
    ws.on("error", () => { try { ws.terminate(); } catch {} });
  });

  // ws ping/pong loop — terminate() (not close) zombies to force a TCP RST.
  const pingTimer = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws._isAlive === false) { try { ws.terminate(); } catch {} continue; }
      ws._isAlive = false;
      try { ws.ping(); } catch {}
    }
  }, WS_PING_MS);

  wss.on("close", () => clearInterval(pingTimer));
  return wss;
}

function dispatch(rm, socketId, m, hooks) {
  const sockEntry = rm.sock(socketId);
  switch (m.t) {
    case C2S.HELLO:
      return onHello(rm, socketId, m.d, hooks);
    case C2S.JOIN:
      return onJoin(rm, socketId, m.d, hooks);
    case C2S.RESUME:
      return onResume(rm, socketId, m.d, hooks);
    case C2S.HEARTBEAT:
      return onHeartbeat(rm, socketId);
    case C2S.HOST: {
      // only the TV (host) socket may issue host actions
      if (!sockEntry || rm.room.hostId !== socketId) return;
      return hooks.onHost?.(m.d.action, m.d.payload || {}, sockEntry);
    }
    case C2S.INTENT: {
      if (!sockEntry || !sockEntry.playerId) return;
      const player = rm.room.player(sockEntry.playerId);
      if (!player) return;
      return hooks.onIntent?.(player, m.d.action, m.d.payload || {});
    }
    default:
      return; // unknown type → ignore
  }
}

export { LIMITS };
