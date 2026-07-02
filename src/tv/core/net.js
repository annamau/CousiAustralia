// TV-side WebSocket client. The TV is role "tv" (the host surface). It reconnects
// like the phone but with a TV token. Dispatches S2C messages to a handler map.
// (SERVER_PHONE_SPEC §6.7)
import { msg, parse, C2S, S2C, ROLE, LIMITS } from "../../shared/protocol.js";

const TOKEN_KEY = "despedida_tv_token";

export class TvNet {
  constructor(handlers) {
    this.handlers = handlers; // { onWelcome, onRoster, onPhase, onTV, onCue, onError }
    this.ws = null;
    this.token = safeGet(TOKEN_KEY);
    this._hbTimer = null;
    this._reconnectTimer = null;
    this._reconnectDelay = 250;
    this._missed = 0;
  }

  url() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    return `${proto}://${location.host}/ws`;
  }

  connect() {
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    let ws;
    try {
      ws = new WebSocket(this.url());
    } catch {
      this._scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this._reconnectDelay = 250;
      this._missed = 0;
      this.send(C2S.HELLO, { role: ROLE.TV, token: this.token || undefined });
      this._startHeartbeat();
    };
    ws.onmessage = (ev) => this._onMessage(ev.data);
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this._stopHeartbeat();
      this._scheduleReconnect();
    };
    ws.onerror = () => { try { ws.close(); } catch {} };
  }

  send(type, data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(msg(type, data));
  }

  _onMessage(raw) {
    const m = parse(raw);
    if (!m) return;
    const h = this.handlers;
    switch (m.t) {
      case S2C.WELCOME:
        if (m.d.token) { this.token = m.d.token; safeSet(TOKEN_KEY, m.d.token); }
        h.onWelcome?.(m.d); break;
      case S2C.ROSTER: h.onRoster?.(m.d); break;
      case S2C.PHASE: h.onPhase?.(m.d); break;
      case S2C.TV: h.onTV?.(m.d.scene, m.d.data); break;
      case S2C.CUE: h.onCue?.(m.d.cue, m.d.args); break;
      case S2C.HEARTBEAT_ACK: this._missed = 0; break;
      case S2C.ERROR: h.onError?.(m.d); break;
    }
  }

  _startHeartbeat() {
    this._stopHeartbeat();
    this._hbTimer = setInterval(() => {
      this._missed++;
      if (this._missed >= 3) {
        this.forceReconnect();
        return;
      }
      this.send(C2S.HEARTBEAT, {});
    }, LIMITS.HEARTBEAT_MS);
  }
  _stopHeartbeat() { if (this._hbTimer) { clearInterval(this._hbTimer); this._hbTimer = null; } }

  forceReconnect() {
    this._stopHeartbeat();
    this._missed = 0;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onclose = null;
      ws.onerror = null;
      try { ws.close(); } catch {}
    }
    this._scheduleReconnect();
  }

  _scheduleReconnect() {
    if (this._reconnectTimer) return;
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      this.connect();
    }, this._reconnectDelay);
    this._reconnectDelay = Math.min(this._reconnectDelay * 2, 2000);
  }
}

function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch {} }
