// Escape pause menu — a TV overlay shown over ANY scene. Options:
//   Seguir · Volver al lobby del juego · Volver al tablero · Ajustes
// The host drives it; choices issue host actions. Lives above all scenes in `world`.
import { Container, Graphics, Rectangle } from "pixi.js";
import { DESIGN } from "./App.js";
import { hex, NEUTRAL, theme } from "../../shared/theme.js";
import { stickerCard, heading, centeredLabel, label } from "./ui.js";
import { Tweens } from "./tween.js";
import { HOST } from "../../shared/protocol.js";
import { AudioManager } from "../audio/AudioManager.js";

const T = theme("lobby");

export class PauseMenu extends Container {
  constructor(send) {
    super();
    this._send = send;
    this.visible = false;
    this.zIndex = 99999;
    this._onClose = null;    // set by main: () => resume music + HOST.RESUME + scene.onPause(false)
    this._dim = new Graphics();
    this._dim.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(NEUTRAL.ink), alpha: 0.72 });
    this._dim.eventMode = "static"; // swallow clicks behind the menu
    this._dim.cursor = "pointer";
    this._dim.on("pointertap", () => this.close()); // click OUTSIDE the card → close + resume
    this.addChild(this._dim);
    this._panel = new Container(); this.addChild(this._panel);
    // The card must swallow its own clicks so a tap ON it doesn't bubble to the dim
    // (which would close the menu while you're using the music controls).
    this._panel.eventMode = "static";
  }

  // context: which destinations make sense right now
  open({ onBoard = false, inGame = false } = {}) {
    this._closed = false; // re-arm: this open can be closed again (fires _onClose once)
    this._panel.removeChildren().forEach((c) => c.destroy({ children: true }));
    this._freshArmed = false; // two-tap confirm for "Empezar de cero"
    const W = 640, items = [];
    items.push({ key: "seguir", label: "SEGUIR", fill: T.a });
    if (inGame) items.push({ key: "lobby", label: "VOLVER AL LOBBY DEL JUEGO", fill: T.c });
    if (!onBoard) items.push({ key: "tablero", label: "VOLVER AL TABLERO", fill: T.c });
    items.push({ key: "fresh", label: "✕ EMPEZAR DE CERO", fill: "#c0392b" }); // danger; 2-tap confirm
    // (AJUSTES removed — the music controls now live INLINE in this same panel.)

    // The panel holds the nav buttons + a MÚSICA block (mute toggle + volume slider),
    // so Esc opens ONE unified pause+settings panel (no separate AJUSTES step).
    const musicH = 360; // SONIDO block: mute + music slider + sfx slider + credits
    const H = 140 + items.length * 110 + musicH;
    const card = stickerCard(W, H, { fill: T.bg, radius: 28, outlineW: 8 });
    card.x = (DESIGN.w - W) / 2; card.y = (DESIGN.h - H) / 2;
    this._panel.addChild(card);
    const title = heading("PAUSA", { font: T.display, size: 64, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 5 });
    title.pivot.set(title.width / 2, 0); title.x = W / 2; title.y = 36; card.addChild(title);

    items.forEach((it, i) => {
      const b = this._btn(it.label, it.fill, W - 80);
      b.x = 40; b.y = 130 + i * 110; card.addChild(b);
      b.on("pointertap", () => this._choose(it.key));
      if (it.key === "fresh") this._freshBtn = b;
    });

    // ── SONIDO block (the ONE place for audio: mute + music vol + SFX vol) ────────
    const musicY = 130 + items.length * 110 + 10;
    const head = centeredLabel("SONIDO", { font: T.display, size: 28, fill: T.c });
    head.x = W / 2; head.y = musicY; card.addChild(head);
    this._muteBtn = this._muteToggle(W - 80);
    this._muteBtn.x = 40; this._muteBtn.y = musicY + 36; card.addChild(this._muteBtn);
    this._refreshMute();
    // music volume
    const mLbl = label("Música", { font: "Nunito", size: 22, fill: NEUTRAL.cream, weight: "800" });
    mLbl.x = 40; mLbl.y = musicY + 138; card.addChild(mLbl);
    this._slider = this._volSlider(W - 80, AudioManager.getMusicVolume?.() ?? 0.55, (v) => AudioManager.setMusicVolume?.(v));
    this._slider.x = 40; this._slider.y = musicY + 168; card.addChild(this._slider);
    // sfx volume (absorbed from the old board AJUSTES card)
    const sLbl = label("Efectos", { font: "Nunito", size: 22, fill: NEUTRAL.cream, weight: "800" });
    sLbl.x = 40; sLbl.y = musicY + 226; card.addChild(sLbl);
    this._sfxSlider = this._volSlider(W - 80, AudioManager.getSfxVolume?.() ?? 0.7, (v) => AudioManager.setSfxVolume?.(v));
    this._sfxSlider.x = 40; this._sfxSlider.y = musicY + 256; card.addChild(this._sfxSlider);
    // credits (compact, absorbed from the old board card)
    const cr = label("Fuentes OFL · dinos ArksDigital (CC-BY) · SFX/música CC0", { font: "Nunito", size: 16, fill: NEUTRAL.cream2, weight: "700" });
    cr.style.wordWrap = true; cr.style.wordWrapWidth = W - 80; cr.x = 40; cr.y = musicY + 312; card.addChild(cr);

    this.visible = true;
    this.alpha = 0; this._panel.y = 16;
    Tweens.to(this, { alpha: 1 }, { duration: 0.18 });
    Tweens.to(this._panel, { y: 0 }, { duration: 0.28, ease: "back.out" });
    this._ctx = { onBoard, inGame };
  }

  close() {
    if (this._closed) return;    // idempotent — fire _onClose ONCE per open
    this._closed = true;
    // Resume EVERYTHING on EVERY close path (Esc, SEGUIR, click-outside): music,
    // the server game-timers, and the current scene's video. main.js sets _onClose.
    // Fire it NOW (not after the fade) so resume never depends on the tween completing.
    this._onClose?.();
    // visual fade-out; hide the container when it finishes (input already ignored since
    // _closed is set + open() re-shows). A stuck tween can't block a re-open: open() resets.
    Tweens.to(this, { alpha: 0 }, { duration: 0.15 }).then(() => { if (this._closed) this.visible = false; });
  }

  toggle(ctx) { if (this.visible) this.close(); else this.open(ctx); }

  _choose(key) {
    // "Empezar de cero" — two-tap confirm, does NOT close on the first tap.
    if (key === "fresh") {
      if (!this._freshArmed) {
        this._freshArmed = true;
        this._freshBtn?._setText?.("¿SEGURO? PULSA OTRA VEZ", "#e24b4a");
        clearTimeout(this._freshT);
        this._freshT = setTimeout(() => {
          this._freshArmed = false;
          this._freshBtn?._setText?.("✕ EMPEZAR DE CERO", "#c0392b");
        }, 3500);
        return; // stay open, wait for the confirm tap
      }
      clearTimeout(this._freshT);
      this._freshArmed = false;
      this.close();
      this._send(HOST.FRESH_NIGHT, {});
      // hard-reset the TV so it returns to the cabinet with a guaranteed clean slate.
      setTimeout(() => { try { location.reload(); } catch {} }, 250);
      return;
    }
    this.close();
    if (key === "seguir") return;
    if (key === "tablero") this._send(HOST.TO_BOARD, {});
    else if (key === "lobby") this._send(HOST.TO_GAME_LOBBY, {});
  }

  _btn(text, fill, w) {
    const c = new Container(); const h = 88;
    const sh = new Graphics(); sh.roundRect(0, 7, w, h, 16).fill({ color: hex(NEUTRAL.ink) });
    const body = new Graphics(); body.roundRect(0, 0, w, h, 16).fill({ color: hex(fill) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    c.addChild(sh, body);
    const t = centeredLabel(text, { font: T.display, size: 38, fill: NEUTRAL.ink });
    t.x = w / 2; t.y = h / 2; c.addChild(t);
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointerdown", () => { body.y = 5; t.y = h / 2 + 5; });
    c.on("pointerup", () => { body.y = 0; t.y = h / 2; });
    // relabel + recolor (used by the 2-tap "Empezar de cero" confirm)
    c._setText = (newText, newFill) => {
      t.text = newText; t.x = w / 2;
      if (newFill) { body.clear(); body.roundRect(0, 0, w, h, 16).fill({ color: hex(newFill) }).stroke({ color: hex(NEUTRAL.ink), width: 5 }); }
    };
    return c;
  }

  // ── inline MÚSICA controls (the merged settings) ──────────────────────────────
  _refreshMute() {
    const muted = AudioManager.isMuted?.();
    const txt = muted ? "🔇  SILENCIADO — pulsa para activar" : "🔊  SONANDO — pulsa para silenciar";
    this._muteBtn?._setLabel?.(txt, muted ? NEUTRAL.cream : T.b);
  }

  // a toggle pill whose label + colour swap on tap; unlock()s audio in the gesture
  _muteToggle(w) {
    const c = new Container(); const h = 84;
    const sh = new Graphics(); sh.roundRect(0, 6, w, h, 16).fill({ color: hex(NEUTRAL.ink) });
    const body = new Graphics(); c.addChild(sh, body);
    let txt = null;
    c._setLabel = (text, fill) => {
      body.clear(); body.roundRect(0, 0, w, h, 16).fill({ color: hex(fill) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
      if (txt) txt.destroy();
      txt = centeredLabel(text, { font: "Nunito", size: 28, fill: NEUTRAL.ink });
      txt.x = w / 2; txt.y = h / 2; c.addChild(txt);
    };
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointerdown", () => { body.y = 5; if (txt) txt.y = h / 2 + 5; });
    c.on("pointerup", () => { body.y = 0; if (txt) txt.y = h / 2; });
    c.on("pointertap", () => {
      AudioManager.unlock();       // resume the ctx inside this gesture (autoplay-safe)
      AudioManager.toggleMute();
      this._refreshMute();
    });
    return c;
  }

  // a draggable 0..1 music-volume slider; onChange fires live
  _volSlider(w, value, onChange) {
    const apply = onChange || ((v) => AudioManager.setMusicVolume?.(v));
    const c = new Container(); const h = 44, r = 18;
    const track = new Graphics(); track.roundRect(0, h / 2 - 7, w, 14, 7).fill({ color: hex(NEUTRAL.ink), alpha: 0.4 });
    const fillG = new Graphics();
    const knob = new Graphics(); knob.circle(0, h / 2, r).fill({ color: hex(T.a) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    c.addChild(track, fillG, knob);
    let v = Math.max(0, Math.min(1, value));
    const paint = () => { const x = v * w; fillG.clear(); fillG.roundRect(0, h / 2 - 7, x, 14, 7).fill({ color: hex(T.b) }); knob.x = x; };
    paint();
    const setFromX = (lx) => { v = Math.max(0, Math.min(1, lx / w)); paint(); apply(v); };
    c.eventMode = "static"; c.cursor = "pointer";
    c.hitArea = new Rectangle(-r, -r, w + r * 2, h + r * 2);
    let dragging = false;
    c.on("pointerdown", (e) => { dragging = true; AudioManager.unlock(); setFromX(e.getLocalPosition(c).x); });
    c.on("globalpointermove", (e) => { if (dragging) setFromX(e.getLocalPosition(c).x); });
    c.on("pointerup", () => { dragging = false; });
    c.on("pointerupoutside", () => { dragging = false; });
    return c;
  }
}
