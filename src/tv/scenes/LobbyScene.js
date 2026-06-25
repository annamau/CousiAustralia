// LOBBY = the GAME BOARD. Left panel (title + selected-game info + ⚙ settings) and a
// RIGHT vertical carousel of the 6 game cards (auto-shrink titles so they always fit).
// Click a card → it loads into the left panel (name + desc + music preview + sneak-peek
// + JUGAR). JUGAR → host pick_game → engine morphs into the game. No QR/roster here.
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL, THEMES } from "../../shared/theme.js";
import { stickerCard, heading, fitHeading, label } from "../core/ui.js";
import { Tweens } from "../core/tween.js";
import { AudioManager } from "../audio/AudioManager.js";
import { GAME_META, BOARD_ORDER } from "../../shared/gameMeta.js";
import { HOST } from "../../shared/protocol.js";

const T = theme("lobby");
const LEFT_W = 760;          // left panel width
const RIGHT_X = LEFT_W + 40; // carousel x
const RIGHT_W = DESIGN.w - RIGHT_X - 60;

export class LobbyScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "lobby";
    this._t = 0;
    this._selected = BOARD_ORDER[0];
    this._bg();
    this._titleBar();
    this._leftPanel();
    this._carousel();
    this._settings(); // hidden ⚙ overlay
    this._loadGame(this._selected);
  }

  async enter() { AudioManager.hubMusic(); }

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    for (let i = 0; i < 50; i++) {
      const x = (i * 137.5) % DESIGN.w, y = ((i * 89) % (DESIGN.h - 60)) + 30, r = 5 + (i % 3) * 5;
      g.circle(x, y, r).fill({ color: hex([T.a, T.b, T.c][i % 3]), alpha: 0.09 });
    }
    this.root.addChild(g);
  }

  _titleBar() {
    // improved wordmark: stacked, bold, with an accent underline bar
    this.title = heading("DESPEDIDA", { font: "Lilita One", size: 96, fill: T.a, shadow: T.b, shadowOffset: 6, letterSpacing: 2 });
    this.title.x = 56; this.title.y = 44; this.root.addChild(this.title);
    this.title2 = heading("DE PABLO", { font: "Lilita One", size: 96, fill: NEUTRAL.cream, shadow: T.b, shadowOffset: 6, letterSpacing: 2 });
    this.title2.x = 56; this.title2.y = 138; this.root.addChild(this.title2);
    // accent underline
    const bar = new Graphics();
    bar.roundRect(60, 244, 540, 14, 7).fill({ color: hex(T.c) });
    this.root.addChild(bar);
    const sub = label("Elige un juego y empieza a destrozar a Couso", { size: 28, fill: NEUTRAL.cream2 });
    sub.x = 60; sub.y = 268; this.root.addChild(sub);
    // a settings cog button (top-left corner of the right area)
    this._cog = this._cogButton();
    this._cog.x = DESIGN.w - 90; this._cog.y = 40;
    this.root.addChild(this._cog);
  }

  _leftPanel() {
    this.panel = new Container();
    this.panel.x = 56; this.panel.y = 330;
    this.root.addChild(this.panel);
  }

  _loadGame(gid) {
    this._selected = gid;
    const meta = GAME_META[gid], gt = THEMES[gid] || T;
    AudioManager.music(gid); // preview this game's music
    this.panel.removeChildren().forEach((c) => c.destroy());

    const pw = LEFT_W - 56, ph = 540;
    const card = stickerCard(pw, ph, { fill: gt.bg, radius: 26, outlineW: 7 });
    this.panel.addChild(card);
    const nm = fitHeading(meta.name, { font: gt.display, size: 76, fill: gt.a, shadow: NEUTRAL.ink, shadowOffset: 5 }, pw - 80);
    nm.x = 40; nm.y = 30; card.addChild(nm);
    const orig = label("antes " + meta.original, { size: 26, fill: gt.c, weight: "800" });
    orig.x = 42; orig.y = 30 + (nm._fitSize || 76) + 16; card.addChild(orig);
    const desc = label(meta.desc, { size: 32, fill: gt.text, weight: "800" });
    desc.style.wordWrap = true; desc.style.wordWrapWidth = pw - 80; desc.style.lineHeight = 42;
    desc.x = 40; desc.y = orig.y + 44; card.addChild(desc);
    // sneak-peek strip
    const peek = this._sneakPeek(gt, pw - 80, 130);
    peek.x = 40; peek.y = ph - 280; card.addChild(peek);
    // JUGAR
    const btn = this._jugarButton(gt);
    btn.x = (pw - 320) / 2; btn.y = ph - 124; card.addChild(btn);

    // morph-in pop
    card.alpha = 0; card.scale.set(0.96);
    this.track(Tweens.to(card, { alpha: 1 }, { duration: 0.18 }));
    this.track(Tweens.to(card.scale, { x: 1, y: 1 }, { duration: 0.28, ease: "back.out" }));
    this._highlightCard(gid);
  }

  _sneakPeek(gt, w, h) {
    const c = new Container();
    const frame = new Graphics();
    frame.roundRect(0, 0, w, h, 14).fill({ color: hex(gt.surface) }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
    c.addChild(frame);
    for (let i = 0; i < 4; i++) {
      const g = new Graphics();
      g.roundRect(24 + i * (w / 4 - 6), 24, w / 4 - 40, h - 48, 10).fill({ color: hex([gt.a, gt.b, gt.c][i % 3]), alpha: 0.85 }).stroke({ color: hex(NEUTRAL.ink), width: 3 });
      c.addChild(g);
    }
    const lbl = label("vista previa", { size: 20, fill: gt.c });
    lbl.x = w - lbl.width - 14; lbl.y = h - 28; c.addChild(lbl);
    return c;
  }

  _jugarButton(gt) {
    const c = new Container(); const w = 320, h = 96;
    const sh = new Graphics(); sh.roundRect(0, 8, w, h, 18).fill({ color: hex(NEUTRAL.ink) });
    const body = new Graphics(); body.roundRect(0, 0, w, h, 18).fill({ color: hex(gt.a) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    const txt = heading("JUGAR", { font: gt.display, size: 56, fill: NEUTRAL.ink, shadow: gt.a, shadowOffset: 0 });
    txt.x = (w - txt.width) / 2; txt.y = (h - 56) / 2 - 4;
    c.addChild(sh, body, txt);
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointertap", () => this.ctx.send?.(HOST.PICK_GAME, { game: this._selected }));
    c.on("pointerdown", () => { body.y = 6; txt.y += 6; });
    c.on("pointerup", () => { body.y = 0; txt.y -= 6; });
    return c;
  }

  _carousel() {
    this.carousel = new Container();
    this.carousel.x = RIGHT_X; this.carousel.y = 120;
    this.root.addChild(this.carousel);
    const n = BOARD_ORDER.length, ch = 120, gap = 16;
    this._cards = [];
    BOARD_ORDER.forEach((gid, i) => {
      const meta = GAME_META[gid], gt = THEMES[gid] || T;
      const card = stickerCard(RIGHT_W, ch, { fill: gt.bg, radius: 18, outlineW: 5 });
      card.y = i * (ch + gap); card._homeY = card.y;
      const nm = fitHeading(meta.name, { font: gt.display, size: 50, fill: gt.a, shadow: NEUTRAL.ink, shadowOffset: 3 }, RIGHT_W - 220);
      nm.x = 30; nm.y = (ch - (nm._fitSize || 50)) / 2 - 8; card.addChild(nm);
      const orig = label("antes " + meta.original, { size: 20, fill: gt.c, weight: "800" });
      orig.x = 32; orig.y = ch - 36; card.addChild(orig);
      // accent chevron on the right
      const chev = new Graphics();
      chev.roundRect(RIGHT_W - 80, ch / 2 - 30, 50, 60, 12).fill({ color: hex(gt.a) }).stroke({ color: hex(NEUTRAL.ink), width: 3 });
      card.addChild(chev);
      card.eventMode = "static"; card.cursor = "pointer";
      card.on("pointertap", () => this._loadGame(gid));
      card.on("pointerover", () => { if (gid !== this._selected) card.x = 14; });
      card.on("pointerout", () => { if (gid !== this._selected) card.x = 0; });
      this.carousel.addChild(card);
      this._cards.push({ gid, card });
    });
  }

  _highlightCard(gid) {
    if (!this._cards) return;
    this._cards.forEach(({ gid: g, card }) => {
      const sel = g === gid;
      card._card.tint = sel ? 0xffffff : 0xcfcfcf;
      card.x = sel ? 22 : 0;
      card.alpha = sel ? 1 : 0.82;
    });
  }

  _cogButton() {
    const c = new Container();
    const g = new Graphics();
    g.circle(0, 0, 30).fill({ color: hex(T.surface) }).stroke({ color: hex(T.a), width: 4 });
    // simple gear teeth
    for (let a = 0; a < 8; a++) { const ang = (a / 8) * Math.PI * 2; g.rect(Math.cos(ang) * 28 - 4, Math.sin(ang) * 28 - 4, 8, 8).fill({ color: hex(T.a) }); }
    g.circle(0, 0, 12).fill({ color: hex(T.bg) });
    c.addChild(g);
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointertap", () => this._toggleSettings());
    return c;
  }

  _settings() {
    this.settingsLayer = new Container();
    this.settingsLayer.visible = false;
    this.root.addChild(this.settingsLayer);
    const dim = new Graphics(); dim.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(NEUTRAL.ink), alpha: 0.6 });
    dim.eventMode = "static"; dim.on("pointertap", () => this._toggleSettings());
    this.settingsLayer.addChild(dim);
    const pw = 700, ph = 560;
    const card = stickerCard(pw, ph, { fill: T.surface, radius: 26, outlineW: 7 });
    card.x = (DESIGN.w - pw) / 2; card.y = (DESIGN.h - ph) / 2;
    this.settingsLayer.addChild(card);
    const tl = heading("AJUSTES", { font: "Lilita One", size: 64, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 4 });
    tl.x = 40; tl.y = 30; card.addChild(tl);
    // sliders
    this._musicSlider = this._slider(card, 130, "Música", AudioManager.getMusicVolume(), (v) => AudioManager.setMusicVolume(v));
    this._sfxSlider = this._slider(card, 230, "Efectos", AudioManager.getSfxVolume(), (v) => AudioManager.setSfxVolume(v));
    // fullscreen toggle
    const fs = this._textButton(card, 40, 330, "Pantalla completa (F)", () => { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el); });
    // player count (updated via setRoster)
    this._playersTxt = label("Jugadores: 0", { size: 34, fill: NEUTRAL.cream }); this._playersTxt.x = 40; this._playersTxt.y = 420; card.addChild(this._playersTxt);
    // credits
    const cr = label("Créditos: fuentes OFL (Google Fonts) · dinos por ArksDigital (CC-BY) · SFX/música CC0", { size: 20, fill: NEUTRAL.cream2 });
    cr.style.wordWrap = true; cr.style.wordWrapWidth = pw - 80; cr.x = 40; cr.y = 470; card.addChild(cr);
  }

  _slider(card, y, name, value, onChange) {
    const x = 40, w = 560, h = 22;
    const lbl = label(name, { size: 30, fill: NEUTRAL.cream }); lbl.x = x; lbl.y = y - 40; card.addChild(lbl);
    const track = new Graphics(); track.roundRect(x, y, w, h, h / 2).fill({ color: hex(NEUTRAL.ink), alpha: 0.4 }).stroke({ color: hex(NEUTRAL.ink), width: 3 }); card.addChild(track);
    const fill = new Graphics(); card.addChild(fill);
    const knob = new Graphics(); knob.circle(0, 0, 22).fill({ color: hex(T.a) }).stroke({ color: hex(NEUTRAL.ink), width: 4 }); knob.y = y + h / 2; card.addChild(knob);
    const draw = (v) => { fill.clear(); fill.roundRect(x, y, Math.max(h, w * v), h, h / 2).fill({ color: hex(T.a) }); knob.x = x + w * v; };
    draw(value);
    const set = (gx) => { const local = card.toLocal({ x: gx, y: 0 }); let v = (local.x - x) / w; v = Math.max(0, Math.min(1, v)); draw(v); onChange(v); };
    let drag = false;
    knob.eventMode = "static"; track.eventMode = "static"; knob.cursor = "pointer";
    track.on("pointertap", (e) => set(e.global.x));
    knob.on("pointerdown", () => { drag = true; });
    this.root.eventMode = "static";
    this.root.on("globalpointermove", (e) => { if (drag) set(e.global.x); });
    this.root.on("pointerup", () => { drag = false; });
    return { draw };
  }

  _textButton(card, x, y, text, onTap) {
    const c = new Container(); c.x = x; c.y = y;
    const t = label(text, { size: 30, fill: T.c, font: "Lilita One" }); c.addChild(t);
    c.eventMode = "static"; c.cursor = "pointer"; c.on("pointertap", onTap);
    card.addChild(c); return c;
  }

  _toggleSettings() {
    this.settingsLayer.visible = !this.settingsLayer.visible;
  }

  // server still broadcasts roster; show the count in settings
  setRoster(players) {
    this._roster = players || [];
    if (this._playersTxt) this._playersTxt.text = "Jugadores: " + this._roster.filter((p) => p.connected !== false).length;
  }
  setCode() {} setQR() {}

  update(dt) {
    this._t += dt;
    const s = 1 + Math.sin(this._t * 1.3) * 0.01;
    this.title.scale.set(s); this.title2.scale.set(s);
    if (this._cog) this._cog.rotation += dt * 0.4;
  }
}
