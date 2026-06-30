// A single connected (or in-grace) player slot. Owned by a Room.
import { PLAYER_COLORS, LIMITS } from "../src/shared/protocol.js";
import { characterById, characterColor } from "../src/shared/characters.js";

let _seq = 0;

export class Player {
  constructor({ token, name, joinIndex }) {
    this.id = `p${++_seq}`;
    this.token = token; // reconnect credential
    this.name = name;
    this.joinIndex = joinIndex; // stable, drives default color + VIP order
    this.color = PLAYER_COLORS[joinIndex % PLAYER_COLORS.length];
    this.score = 0;
    this.coins = 0; // bracketeering prediction ledger
    this.connected = true;
    this.isPablo = false; // VIP = first to join (set by Room)
    this.character = null; // selected character id (the "Pablo-dino"); null until picked
    this.spectator = false; // late-join: active at next GAME_SELECT
    this.socketId = null; // current ws id, null while in grace
    this.graceTimer = null; // NodeJS timer holding the slot during a drop
    this.currentPrompt = null; // {screen, data} — re-pushed on RESUME
    this.lastSeen = Date.now();
    this.isBot = false; // CPU bot (no socket) — auto-answers for solo/duo playtesting
  }

  /** Character-derived color when picked, else the join-order color. */
  get displayColor() {
    return this.character ? characterColor(this.character) : this.color;
  }

  /** The roster shape broadcast to all clients (no secrets). */
  toRoster() {
    const ch = this.character ? characterById(this.character) : null;
    return {
      id: this.id,
      name: this.name,
      color: this.displayColor,
      score: this.score,
      coins: this.coins,
      connected: this.connected,
      isPablo: this.isPablo,
      spectator: this.spectator,
      isBot: this.isBot,
      character: this.character, // id, or null
      characterName: ch ? ch.name : null,
      sprite: ch ? ch.sprite : null, // Couso persona sprite id (art-first avatar)
      sheet: ch ? ch.sheet : null,   // legacy dino sheet (null for Couso personas)
      tint: ch ? ch.tint : null,
    };
  }
}

export const MAX = LIMITS.MAX_PLAYERS;
export const MIN = LIMITS.MIN_PLAYERS;

/**
 * bumpSeqTo — advance the module-level _seq floor to at least `n`.
 * Called by hydrateRoom after injecting snapshot players so that the first
 * room.addPlayer() after a resume produces a non-colliding id (e.g. if the
 * snapshot had p1..p6, the next joiner gets p7, not p1).
 *
 * @param {number} n  — the minimum value _seq should be set to
 */
export function bumpSeqTo(n) {
  if (typeof n === "number" && n > _seq) _seq = n;
}
