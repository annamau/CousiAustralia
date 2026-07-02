// Phone connection manager (SERVER_PHONE_SPEC §7.5). Owns the socket + the entire
// lifecycle so screens never touch it. Reconnect is MANDATORY (Safari kills sockets
// on lock): forces reconnect on close, 3 missed ACKs, OR visibilitychange→visible.
// All localStorage wrapped in try/catch (Safari private mode throws — research §C).
import { msg, parse, C2S, S2C, ROLE, LIMITS } from "../shared/protocol.js";

const K_TOKEN = "despedida_token";
const K_NAME = "despedida_name";
const K_ROOM = "despedida_room";

export const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

export class Net {
  constructor() {
    this.ws = null;
    this.token = ls.get(K_TOKEN) || null;
    this.handlers = {}; // { welcome, prompt, phase, roster, cue, error }
    this._hb = null;
    this._missed = 0;
    this._delay = 250;
    this._wantOpen = false;
    // The LAST intent() call that didn't actually go out over the wire (socket
    // wasn't OPEN at the time — a real-phone reconnect blip, common with 9+
    // phones sharing a room's WiFi). Replayed automatically once the socket
    // reopens, so a screen's "¡Enviado!" lock screen is never shown for a
    // submission that was silently dropped. Only the LAST one matters — each
    // screen's submit replaces any prior pending intent of its own kind (a
    // player can't have two build/draw/slogan submissions in flight at once).
    this._pendingIntent = null;
    this._bindVisibility();
  }

  on(map) { Object.assign(this.handlers, map); }

  url() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    return `${proto}://${location.host}/ws`;
  }

  connect() {
    this._wantOpen = true;
    this._open();
  }

  _open() {
    try { this.ws = new WebSocket(this.url()); }
    catch { return this._scheduleReconnect(); }

    this.ws.onopen = () => {
      this._delay = 250;
      this._missed = 0;
      this.send(C2S.HELLO, { role: ROLE.PLAYER, token: this.token || undefined });
      this._startHeartbeat();
      this._hideReconnect();
      // Replay a submission that was queued because the socket wasn't OPEN at
      // the moment the player tapped submit — this is what closes the "first
      // tap looked like it sent but the server never got it" gap: the screen's
      // success callback only fires once this replay (or the original send)
      // actually reaches an OPEN socket, never optimistically beforehand.
      this._flushPendingIntent();
    };
    this.ws.onmessage = (ev) => this._onMessage(ev.data);
    this.ws.onclose = () => { this._stopHeartbeat(); if (this._wantOpen) { this._showReconnect(); this._scheduleReconnect(); } };
    this.ws.onerror = () => { try { this.ws.close(); } catch {} };
  }

  /** After JOIN we have a slot; force a clean reconnect that RESUMEs the slot. */
  forceReconnect() {
    this._showReconnect();
    try { if (this.ws) this.ws.close(); } catch {}
    // onclose schedules the reconnect
  }

  /** @returns {boolean} true iff the message actually went out over an OPEN socket. */
  send(type, data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) { this.ws.send(msg(type, data)); return true; }
    return false;
  }

  _flushPendingIntent() {
    const pending = this._pendingIntent;
    if (!pending) return;
    this._pendingIntent = null; // clear BEFORE resending — intent() below may re-queue if this also fails
    this.intent(pending.action, pending.payload, pending.onSent);
  }

  join(name, roomCode) {
    ls.set(K_NAME, name); ls.set(K_ROOM, roomCode);
    this.send(C2S.JOIN, { name, roomCode });
  }

  /**
   * Fire a C2S.INTENT. If the socket isn't OPEN right now (a real-phone
   * reconnect blip), the intent is QUEUED and automatically replayed the
   * moment the socket reopens — it is never silently dropped. `onSent` fires
   * exactly once, ONLY once the intent has actually gone out over an OPEN
   * socket (immediately if the socket is open now; later, on reconnect, if it
   * wasn't). Screens use this to gate their "¡Enviado!" lock UI on REAL
   * delivery instead of showing it optimistically the instant the player taps.
   * @param {string} action
   * @param {object} payload
   * @param {() => void} [onSent]
   */
  intent(action, payload, onSent) {
    const ok = this.send(C2S.INTENT, { action, payload });
    if (ok) { onSent?.(); return; }
    this._pendingIntent = { action, payload, onSent };
  }

  _onMessage(raw) {
    const m = parse(raw);
    if (!m) return;
    const h = this.handlers;
    switch (m.t) {
      case S2C.WELCOME:
        if (m.d.token) { this.token = m.d.token; ls.set(K_TOKEN, m.d.token); }
        h.welcome?.(m.d); break;
      case S2C.PROMPT: h.prompt?.(m.d.screen, m.d.data); break;
      case S2C.PHASE: h.phase?.(m.d); break;
      case S2C.ROSTER: h.roster?.(m.d); break;
      case S2C.CUE: h.cue?.(m.d.cue, m.d.args); break;
      case S2C.HEARTBEAT_ACK: this._missed = 0; break;
      case S2C.ERROR:
        if (m.d.code === "bad_token") { ls.del(K_TOKEN); this.token = null; }
        h.error?.(m.d); break;
      // S2C.TV ignored — phones never render TV scenes
    }
  }

  _startHeartbeat() {
    this._stopHeartbeat();
    this._hb = setInterval(() => {
      this._missed++;
      if (this._missed >= 3) { // ~12s of silence → socket is dead, force reconnect
        this._missed = 0;
        this.forceReconnect();
        return;
      }
      this.send(C2S.HEARTBEAT, {});
    }, LIMITS.HEARTBEAT_MS);
  }
  _stopHeartbeat() { if (this._hb) { clearInterval(this._hb); this._hb = null; } }

  _scheduleReconnect() {
    if (!this._wantOpen) return;
    setTimeout(() => this._open(), this._delay);
    this._delay = Math.min(this._delay * 2, 2000);
  }

  _bindVisibility() {
    // The single most important Safari hook: socket reads OPEN but is dead after a
    // lock; on wake, force a reconnect unconditionally (research §C trap 1).
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && this._wantOpen) this.forceReconnect();
    });
  }

  _showReconnect() { const el = document.getElementById("reconnect"); if (el) el.classList.remove("hidden"); }
  _hideReconnect() { const el = document.getElementById("reconnect"); if (el) el.classList.add("hidden"); }
}

export const KEYS = { K_TOKEN, K_NAME, K_ROOM };
