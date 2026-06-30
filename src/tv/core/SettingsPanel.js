// AJUSTES overlay — a TV settings panel shown over ANY scene (Escape → AJUSTES, or
// anywhere it's opened). Holds the MUSIC controls the host needs at a glance:
//   • a 🔊 / 🔇 mute toggle (audio boots MUTED by default — this is how you turn it ON)
//   • a music-volume slider
//   • the current track name
// Lives above all scenes in `world`. Reads/writes AudioManager (persisted across reloads).
import { Container, Graphics, Rectangle } from "pixi.js";
import { DESIGN } from "./App.js";
import { hex, NEUTRAL, theme } from "../../shared/theme.js";
import { stickerCard, heading, centeredLabel, label } from "./ui.js";
import { Tweens } from "./tween.js";
import { AudioManager } from "../audio/AudioManager.js";

const T = theme("lobby");

export class SettingsPanel extends Container {
  constructor() {
    super();
    this.visible = false;
    this.zIndex = 100000; // above the pause menu
    this._dim = new Graphics();
    this._dim.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(NEUTRAL.ink), alpha: 0.78 });
    this._dim.eventMode = "static";
    this._dim.on("pointertap", () => this.close()); // tap the dim to dismiss
    this.addChild(this._dim);
    this._panel = new Container(); this.addChild(this._panel);
  }

  open() {
    this._panel.removeChildren().forEach((c) => c.destroy({ children: true }));
    const W = 720, H = 560;
    const card = stickerCard(W, H, { fill: T.bg, radius: 28, outlineW: 8 });
    card.x = (DESIGN.w - W) / 2; card.y = (DESIGN.h - H) / 2;
    this._panel.addChild(card);

    const title = heading("AJUSTES", { font: T.display, size: 60, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 5 });
    title.pivot.set(title.width / 2, 0); title.x = W / 2; title.y = 34; card.addChild(title);

    const sub = centeredLabel("MÚSICA", { font: T.display, size: 30, fill: T.c });
    sub.x = W / 2; sub.y = 132; card.addChild(sub);

    // ── Mute toggle (big pill that flips 🔊 SONANDO / 🔇 SILENCIADO) ──────────────
    this._muteBtn = this._toggleBtn(W - 120);
    this._muteBtn.x = 60; this._muteBtn.y = 178; card.addChild(this._muteBtn);
    this._refreshMute();
    this._muteBtn.on("pointertap", () => {
      // unlock() FIRST, in this real pointer gesture, so the AudioContext resumes before
      // toggleMute tries to (re)start the music — fixes "unmute but no sound" on browsers
      // that won't resume WebAudio outside an explicit gesture.
      AudioManager.unlock();
      AudioManager.toggleMute();
      this._refreshMute();
    });

    // ── Music volume slider ──────────────────────────────────────────────────────
    const volLbl = label("VOLUMEN DE LA MÚSICA", { font: "Nunito", size: 26, fill: NEUTRAL.cream, weight: "800" });
    volLbl.x = 60; volLbl.y = 308; card.addChild(volLbl);
    this._slider = this._makeSlider(W - 120, AudioManager.getMusicVolume?.() ?? 0.55, (v) => AudioManager.setMusicVolume?.(v));
    this._slider.x = 60; this._slider.y = 350; card.addChild(this._slider);

    // ── Current track ────────────────────────────────────────────────────────────
    const track = AudioManager.currentTrackName?.() || "—";
    this._trackTxt = label(`SONANDO: ${track}`, { font: "Nunito", size: 24, fill: T.c, weight: "800" });
    this._trackTxt.x = 60; this._trackTxt.y = 430; card.addChild(this._trackTxt);

    // ── Close button ─────────────────────────────────────────────────────────────
    const close = this._btn("CERRAR", T.a, W - 120);
    close.x = 60; close.y = 470; card.addChild(close);
    close.on("pointertap", () => this.close());

    this.visible = true;
    this.alpha = 0; this._panel.y = 16;
    Tweens.to(this, { alpha: 1 }, { duration: 0.18 });
    Tweens.to(this._panel, { y: 0 }, { duration: 0.28, ease: "back.out" });

    // keyboard: M toggles mute live, Escape/Enter closes
    this._onKey = (e) => {
      if (e.key === "m" || e.key === "M") { AudioManager.toggleMute(); this._refreshMute(); }
      else if (e.key === "Escape" || e.key === "Enter") this.close();
    };
    window.addEventListener("keydown", this._onKey);
  }

  close() {
    if (this._onKey) { window.removeEventListener("keydown", this._onKey); this._onKey = null; }
    Tweens.to(this, { alpha: 0 }, { duration: 0.15 }).then(() => { this.visible = false; });
  }

  toggle() { if (this.visible) this.close(); else this.open(); }

  _refreshMute() {
    const muted = AudioManager.isMuted?.();
    const txt = muted ? "🔇  SILENCIADO — pulsa para activar" : "🔊  SONANDO — pulsa para silenciar";
    const fill = muted ? NEUTRAL.cream : T.b;
    this._muteBtn._setLabel(txt, fill);
  }

  // A toggle pill whose label + color we can swap on click.
  _toggleBtn(w) {
    const c = new Container(); const h = 96;
    const sh = new Graphics(); sh.roundRect(0, 7, w, h, 18).fill({ color: hex(NEUTRAL.ink) });
    const body = new Graphics();
    c.addChild(sh, body);
    let txt = null;
    c._setLabel = (text, fill) => {
      body.clear(); body.roundRect(0, 0, w, h, 18).fill({ color: hex(fill) }).stroke({ color: hex(NEUTRAL.ink), width: 6 });
      if (txt) { txt.destroy(); }
      txt = centeredLabel(text, { font: "Nunito", size: 32, fill: NEUTRAL.ink, weight: "800" });
      txt.x = w / 2; txt.y = h / 2; c.addChild(txt);
    };
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointerdown", () => { body.y = 5; if (txt) txt.y = h / 2 + 5; });
    c.on("pointerup", () => { body.y = 0; if (txt) txt.y = h / 2; });
    return c;
  }

  // A draggable 0..1 slider. onChange(v) fires live as it moves.
  _makeSlider(w, value, onChange) {
    const c = new Container(); const h = 44, r = 18;
    const track = new Graphics(); track.roundRect(0, h / 2 - 7, w, 14, 7).fill({ color: hex(NEUTRAL.ink), alpha: 0.4 });
    const fillG = new Graphics();
    const knob = new Graphics(); knob.circle(0, h / 2, r).fill({ color: hex(T.a) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    c.addChild(track, fillG, knob);
    let v = Math.max(0, Math.min(1, value));
    const paint = () => {
      const x = v * w;
      fillG.clear(); fillG.roundRect(0, h / 2 - 7, x, 14, 7).fill({ color: hex(T.b) });
      knob.x = x;
    };
    paint();
    const setFromX = (lx) => { v = Math.max(0, Math.min(1, lx / w)); paint(); onChange?.(v); };
    c.eventMode = "static"; c.cursor = "pointer";
    let dragging = false;
    c.hitArea = new Rectangle(-r, -r, w + r * 2, h + r * 2); // wide grab zone
    c.on("pointerdown", (e) => { dragging = true; setFromX(e.getLocalPosition(c).x); });
    c.on("globalpointermove", (e) => { if (dragging) setFromX(e.getLocalPosition(c).x); });
    c.on("pointerup", () => { dragging = false; });
    c.on("pointerupoutside", () => { dragging = false; });
    return c;
  }

  _btn(text, fill, w) {
    const c = new Container(); const h = 80;
    const sh = new Graphics(); sh.roundRect(0, 6, w, h, 16).fill({ color: hex(NEUTRAL.ink) });
    const body = new Graphics(); body.roundRect(0, 0, w, h, 16).fill({ color: hex(fill) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    c.addChild(sh, body);
    const t = centeredLabel(text, { font: T.display, size: 34, fill: NEUTRAL.ink });
    t.x = w / 2; t.y = h / 2; c.addChild(t);
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointerdown", () => { body.y = 5; t.y = h / 2 + 5; });
    c.on("pointerup", () => { body.y = 0; t.y = h / 2; });
    return c;
  }
}
