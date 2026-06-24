// A single connected (or in-grace) player slot. Owned by a Room.
import { PLAYER_COLORS, LIMITS } from "../src/shared/protocol.js";

let _seq = 0;

export class Player {
  constructor({ token, name, joinIndex }) {
    this.id = `p${++_seq}`;
    this.token = token; // reconnect credential
    this.name = name;
    this.joinIndex = joinIndex; // stable, drives color
    this.color = PLAYER_COLORS[joinIndex % PLAYER_COLORS.length];
    this.score = 0;
    this.coins = 0; // bracketeering prediction ledger
    this.connected = true;
    this.isPablo = false;
    this.spectator = false; // late-join: active at next GAME_SELECT
    this.socketId = null; // current ws id, null while in grace
    this.graceTimer = null; // NodeJS timer holding the slot during a drop
    this.currentPrompt = null; // {screen, data} — re-pushed on RESUME
    this.lastSeen = Date.now();
  }

  /** The roster shape broadcast to all clients (no secrets). */
  toRoster() {
    return {
      id: this.id,
      name: this.name,
      color: this.color,
      score: this.score,
      coins: this.coins,
      connected: this.connected,
      isPablo: this.isPablo,
      spectator: this.spectator,
    };
  }
}

export const MAX = LIMITS.MAX_PLAYERS;
export const MIN = LIMITS.MIN_PLAYERS;
