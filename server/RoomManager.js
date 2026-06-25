// Owns the single Room + the socket↔player/role mapping. The seam between the ws
// transport and room state. One process = one room. (SERVER_PHONE_SPEC §3.1, §3.4)
import { Room } from "./Room.js";
import { ROLE } from "../src/shared/protocol.js";

let _sockSeq = 0;

export class RoomManager {
  constructor({ ip, port }) {
    this.room = new Room({ ip, port });
    // socketId -> { ws, role, playerId? }
    this.sockets = new Map();
  }

  /** Register a freshly-opened socket; returns its server-assigned id. */
  attach(ws) {
    const id = `s${++_sockSeq}`;
    this.sockets.set(id, { ws, role: null, playerId: null });
    ws._socketId = id;
    return id;
  }

  detach(socketId) {
    this.sockets.delete(socketId);
  }

  sock(socketId) {
    return this.sockets.get(socketId) || null;
  }

  setRole(socketId, role) {
    const s = this.sockets.get(socketId);
    if (s) s.role = role;
  }

  bindPlayer(socketId, playerId) {
    const s = this.sockets.get(socketId);
    if (s) {
      s.role = ROLE.PLAYER;
      s.playerId = playerId;
    }
    const p = this.room.player(playerId);
    if (p) p.socketId = socketId;
  }

  /** The live socket for a player, or null if disconnected/in-grace. */
  socketForPlayer(playerId) {
    const p = this.room.player(playerId);
    if (!p || !p.socketId) return null;
    return this.sockets.get(p.socketId) || null;
  }

  /** The TV (host) socket, or null. */
  hostSocket() {
    if (!this.room.hostId) return null;
    return this.sockets.get(this.room.hostId) || null;
  }

  /** Every live socket (TV + connected phones). */
  liveSockets() {
    return [...this.sockets.values()];
  }
}
