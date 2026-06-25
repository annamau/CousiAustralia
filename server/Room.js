// The single Room: roster (Player records), scoring, Pablo flag, callbacks store,
// QR data-url cache. One process = one room. (SERVER_PHONE_SPEC §3)
import QRCode from "qrcode";
import { Player } from "./Player.js";
import { makeRoomCode } from "./ids.js";
import { LIMITS, PHASE } from "../src/shared/protocol.js";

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

  canJoin() {
    return this.connectedPlayers().length < LIMITS.MAX_PLAYERS;
  }

  /** Create + register a new player slot. Caller validates name/capacity first. */
  addPlayer({ token, name }) {
    const p = new Player({ token, name, joinIndex: this._joinSeq++ });
    this.players.set(p.id, p);
    return p;
  }

  removePlayer(id) {
    this.players.delete(id);
  }

  /** Host sets which joined player is Pablo (never name-match). Clears any prior. */
  setPablo(playerId) {
    for (const p of this.players.values()) p.isPablo = p.id === playerId;
  }

  /** The public ROSTER projection (no secrets). */
  roster() {
    return {
      players: this.allPlayers().map((p) => p.toRoster()),
      hostId: this.hostId,
    };
  }
}
