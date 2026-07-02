// The single Room: roster (Player records), scoring, Pablo flag, callbacks store,
// QR data-url cache. One process = one room. (SERVER_PHONE_SPEC §3)
import QRCode from "qrcode";
import { Player } from "./Player.js";
import { makeRoomCode } from "./ids.js";
import { LIMITS, PHASE } from "../src/shared/protocol.js";
import { CHARACTERS } from "../src/shared/characters.js";

export class Room {
  constructor({ ip, port }) {
    this.code = makeRoomCode();
    this.ip = ip;
    this.port = port;
    this.players = new Map(); // playerId -> Player
    this.hostId = null; // the TV socket id
    this.phase = PHASE.LOBBY;
    this.game = null; // active GAME id, or null
    this.callbacks = []; // harvested "lines that landed" (across games)
    this._joinSeq = 0; // stable color/order index
    this._qr = null; // cached {dataUrl, url}
    // PHASE 1: pick your Couso ONCE; it locks when the first game starts and
    // persists ALL NIGHT across reconnects. Lives on the persistent Room (not a
    // socket / currentPrompt) so it survives RESUME. Host "new night" clears it.
    this.charactersLocked = false;
    // PHASE 3: the server owns the GAME_SELECT highlight index (boardIndex).
    // The phone VIP sends BOARD_NAV {dir}; the TV observes selectedIndex.
    this.boardIndex = 0;
  }

  get joinUrl() {
    return `http://${this.ip}:${this.port}/?r=${this.code}`;
  }

  /** Lazily build + cache the QR (portal cyan on charcoal, on-theme). */
  async qr() {
    if (this._qr) return this._qr;
    const url = this.joinUrl;
    const dataUrl = await QRCode.toDataURL(url, {
      margin: 1,
      width: 512,
      errorCorrectionLevel: "M",
      // warm ink on paper to match the cream QR card (no neon)
      color: { dark: "#1c1a26", light: "#fffdf7" },
    });
    this._qr = { dataUrl, url };
    return this._qr;
  }

  /** Connected (live) players only. */
  connectedPlayers() {
    return [...this.players.values()].filter((p) => p.connected);
  }

  /** Everyone incl. in-grace disconnected slots. */
  allPlayers() {
    return [...this.players.values()];
  }

  player(id) {
    return this.players.get(id) || null;
  }

  /** Case-insensitive name lookup across connected + in-grace slots. */
  findByName(name) {
    const n = name.trim().toLowerCase();
    return this.allPlayers().find((p) => p.name.toLowerCase() === n) || null;
  }

  findByToken(token) {
    return this.allPlayers().find((p) => p.token === token) || null;
  }

  pablo() {
    return this.allPlayers().find((p) => p.isPablo) || null;
  }

  /** Ensure a room with players always has exactly one VIP. */
  ensurePablo() {
    const current = this.pablo();
    if (current) return current;
    const next = this.allPlayers().sort((a, b) => a.joinIndex - b.joinIndex)[0] || null;
    if (next) next.isPablo = true;
    return next;
  }

  /** Move all current slots back into the active party. */
  activateAllPlayers() {
    for (const p of this.players.values()) p.spectator = false;
  }

  isStaleDisconnected(player) {
    return !!player && !player.connected && !player.graceTimer;
  }

  canJoin() {
    return this.connectedPlayers().length < LIMITS.MAX_PLAYERS;
  }

  /** Create + register a new player slot. Caller validates name/capacity first.
   *  The FIRST player to ever join is the VIP Pablo. */
  addPlayer({ token, name }) {
    const p = new Player({ token, name, joinIndex: this._joinSeq++ });
    this.players.set(p.id, p);
    const currentVip = this.pablo();
    if (!currentVip || this.isStaleDisconnected(currentVip)) {
      for (const existing of this.players.values()) existing.isPablo = false;
      p.isPablo = true; // first active joiner = VIP
    }
    return p;
  }

  /** Add a CPU bot (no socket). Picks a free, non-taken character so its dino renders.
   *  Bots count as connected players, so they fill seats + satisfy minPlayers. */
  addBot(name) {
    const p = new Player({ token: `bot_${this._joinSeq}`, name, joinIndex: this._joinSeq++ });
    p.isBot = true;
    const currentVip = this.pablo();
    if (!currentVip || this.isStaleDisconnected(currentVip)) {
      for (const existing of this.players.values()) existing.isPablo = false;
      p.isPablo = true; // unlikely (a human VIP normally joins first)
    }
    // assign a free character so the bot shows a distinct Pablo-dino
    const taken = this.takenCharacters(null);
    const free = CHARACTERS.find((c) => !taken.has(c.id));
    if (free) p.character = free.id;
    this.players.set(p.id, p);
    return p;
  }

  removePlayer(id) {
    const wasVip = this.players.get(id)?.isPablo;
    this.players.delete(id);
    // if the VIP left and others remain, promote the lowest joinIndex (still "first")
    if (this.players.size && (wasVip || !this.pablo())) this.ensurePablo();
  }

  /** Override the VIP (host can re-assign on the TV). */
  setPablo(playerId) {
    for (const p of this.players.values()) p.isPablo = p.id === playerId;
  }

  /** Character ids currently taken by OTHER players (for no-dupes selection). */
  takenCharacters(exceptPlayerId = null) {
    const set = new Set();
    for (const p of this.players.values()) {
      if (p.id !== exceptPlayerId && p.character) set.add(p.character);
    }
    return set;
  }

  /** Lock (or unlock) character picks for the night. Idempotent. Once locked,
   *  selectCharacter rejects with reason "locked" and clearCharacters is skipped
   *  by callers, so each player's chosen Couso persists across games + reconnects. */
  setCharactersLocked(v) {
    this.charactersLocked = !!v;
  }

  /** Try to assign a character to a player; rejects if locked, or if taken by
   *  someone else. The LOCK is the first guard — once the night is locked nobody
   *  re-picks (the pick is permanent for the whole party). */
  selectCharacter(playerId, characterId) {
    if (this.charactersLocked) return { ok: false, reason: "locked" };
    const p = this.players.get(playerId);
    if (!p) return { ok: false, reason: "no_player" };
    if (this.takenCharacters(playerId).has(characterId)) return { ok: false, reason: "taken" };
    p.character = characterId;
    return { ok: true };
  }

  /** Clear everyone's character pick (the per-game re-pick path). Callers MUST
   *  gate this on `!charactersLocked` — once locked, picks persist all night. */
  clearCharacters() {
    for (const p of this.players.values()) p.character = null;
  }

  /** Host "new night": reset all scores + coins to 0 and UNLOCK characters so the
   *  party can re-pick for a fresh night. Pure state reset (no auth — that lives at
   *  the C2S.HOST transport gate). GameManager.onHost(HOST.NEW_NIGHT) delegates here. */
  newNight() {
    for (const p of this.players.values()) {
      p.score = 0;
      p.coins = 0;
      p.spectator = false;
      p.character = null;
      p.currentPrompt = null;
    }
    this.charactersLocked = false;
    this.boardIndex = 0; // reset board highlight for the fresh night
    this.ensurePablo();
  }

  /** The public ROSTER projection (no secrets). */
  roster() {
    return {
      players: this.allPlayers().map((p) => p.toRoster()),
      hostId: this.hostId,
    };
  }
}
