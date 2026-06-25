// LOBBY = the GAME BOARD. Left panel (title + selected-game info + ⚙ settings) and a
// RIGHT vertical carousel of the 6 game cards (auto-shrink titles so they always fit).
// Click a card → it loads into the left panel (name + desc + music preview + sneak-peek
// + JUGAR). JUGAR → host pick_game → engine morphs into the game. No QR/roster here.
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL, THEMES } from "../../shared/theme.js";
import { stickerCard, heading, fitHeading, label, centeredLabel } from "../core/ui.js";
import { Tweens } from "../core/tween.js";
import { AudioManager } from "../audio/AudioManager.js";
import { GameBox } from "../core/GameBox.js";
import { GAME_META, BOARD_ORDER } from "../../shared/gameMeta.js";
import { HOST } from "../../shared/protocol.js";

const T = theme("lobby");
const LEFT_W = 720;            // left panel width
const BOX = 480;              // square box size
const BOX_X = DESIGN.w - 360; // carousel center x (boxes centered here)
const BOX_GAP = 540;         // vertical spacing between boxes (selected→peek)

// hex string -> {r,g,b}, and lerp+back, for the whole-screen bg morph
function toRGB(h) { const n = parseInt(h.replace("#", ""), 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }; }
function rgbHex(c) { return (Math.round(c.r) << 16) | (Math.round(c.g) << 8) | Math.round(c.b); }
function mix(a, b, t) { return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t }; }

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
    // a solid color rect we recolor on game change (whole-screen morph) + a dot layer
    this.bgRect = new Graphics();
    this._bgRGB = toRGB(THEMES[this._selected]?.bg || T.bg);
    this.bgRect.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: rgbHex(this._bgRGB) });
    this.root.addChild(this.bgRect);
    const g = new Graphics();
    for (let i = 0; i < 50; i++) {
      const x = (i * 137.5) % DESIGN.w, y = ((i * 89) % (DESIGN.h - 60)) + 30, r = 5 + (i % 3) * 5;
      g.circle(x, y, r).fill({ color: hex([T.a, T.b, T.c][i % 3]), alpha: 0.09 });
    }
    this.root.addChild(g);
  }

  _morphBg(gid) {
    const target = toRGB(THEMES[gid]?.bg || T.bg);
    const from = { ...this._bgRGB };
    this.track(Tweens.to({ k: 0 }, { k: 1 }, {
      duration: 0.5, ease: "power2.out",
      onUpdate: (e) => {
        this._bgRGB = mix(from, target, e);
        this.bgRect.clear();
        this.bgRect.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: rgbHex(this._bgRGB) });
      },
    }));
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

    const pw = LEFT_W - 56, ph = 620;
    const card = stickerCard(pw, ph, { fill: gt.bg, radius: 26, outlineW: 7 });
    this.panel.addChild(card);
    const nm = fitHeading(meta.name, { font: gt.display, size: 76, fill: gt.a, shadow: NEUTRAL.ink, shadowOffset: 5 }, pw - 80);
    nm.x = 40; nm.y = 28; card.addChild(nm);
    const orig = label("antes " + meta.original, { size: 26, fill: gt.c, weight: "800" });
    orig.x = 42; orig.y = 28 + (nm._fitSize || 76) + 14; card.addChild(orig);
    const desc = label(meta.desc, { size: 30, fill: gt.text, weight: "800" });
    desc.style.wordWrap = true; desc.style.wordWrapWidth = pw - 80; desc.style.lineHeight = 40;
    desc.x = 40; desc.y = orig.y + 44; card.addChild(desc);
    // sneak-peek strip — placed BELOW the description (measure desc height)
    const peekY = Math.min(ph - 280, desc.y + desc.height + 24);
    const peek = this._sneakPeek(gt, pw - 80, 120);
    peek.x = 40; peek.y = peekY; card.addChild(peek);
    // JUGAR
    const btn = this._jugarButton(gt);
    btn.x = (pw - 320) / 2; btn.y = ph - 120; card.addChild(btn);

    // morph-in pop
    card.alpha = 0; card.scale.set(0.96);
    this.track(Tweens.to(card, { alpha: 1 }, { duration: 0.18 }));
    this.track(Tweens.to(card.scale, { x: 1, y: 1 }, { duration: 0.28, ease: "back.out" }));

    // roll the box reel to this game + morph the whole-screen bg + dots
    const idx = BOARD_ORDER.indexOf(gid);
    if (this._boxes) this._layoutReel(idx);
    if (this.bgRect) this._morphBg(gid);
    if (this._dotG) this._drawDots(idx);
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
    c.addChild(sh, body);
    // a single Text, anchored at its true center → perfectly centered both axes
    const txt = centeredLabel("JUGAR", { font: gt.display, size: 56, fill: NEUTRAL.ink });
    txt.x = w / 2; txt.y = h / 2;
    c.addChild(txt);
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointertap", () => this.ctx.send?.(HOST.PICK_GAME, { game: this._selected }));
    c.on("pointerdown", () => { body.y = 6; txt.y = h / 2 + 6; });
    c.on("pointerup", () => { body.y = 0; txt.y = h / 2; });
    return c;
  }

  _carousel() {
    // a vertical reel of square board-boxes centered at BOX_X; the selected one is big
    // & centered, neighbors peek above/below. Scroll/click rolls the reel.
    this.reel = new Container();
    this.reel.x = BOX_X; this.reel.y = DESIGN.h / 2;
    this.root.addChild(this.reel);
    this._boxes = [];
    BOARD_ORDER.forEach((gid, i) => {
      const box = new GameBox(gid, BOX);
      box.pivot.set(BOX / 2, BOX / 2); // center the box on its position
      box._slot = i;
      box.eventMode = "static"; box.cursor = "pointer";
      box.on("pointertap", () => this._loadGame(gid));
      this.reel.addChild(box);
      this._boxes.push({ gid, box });
    });
    this._reelY = 0; // target reel offset
    this._layoutReel(BOARD_ORDER.indexOf(this._selected), true);

    // ▲▼ buttons + scroll wheel to roll
    this._arrow("up", -1, -DESIGN.h / 2 + 70);
    this._arrow("down", 1, DESIGN.h / 2 - 70);
    this.root.eventMode = "static";
    this.root.on("wheel", (e) => {
      const dir = (e.deltaY || e.nativeEvent?.deltaY || 0) > 0 ? 1 : -1;
      this._roll(dir);
    });

    // breadcrumb dots (left of the boxes)
    this.dots = new Container();
    this.dots.x = BOX_X - BOX / 2 - 60; this.dots.y = DESIGN.h / 2 - (BOARD_ORDER.length - 1) * 30 / 2;
    this.root.addChild(this.dots);
    this._dotG = [];
    BOARD_ORDER.forEach((gid, i) => {
      const d = new Graphics(); d.y = i * 30;
      this.dots.addChild(d); this._dotG.push(d);
    });
    this._drawDots(BOARD_ORDER.indexOf(this._selected));
  }

  _arrow(name, dir, y) {
    const c = new Container(); c.x = BOX_X; c.y = DESIGN.h / 2 + y;
    const g = new Graphics();
    g.roundRect(-44, -32, 88, 64, 14).fill({ color: hex(T.surface) }).stroke({ color: hex(T.a), width: 4 });
    const tri = new Graphics();
    if (dir < 0) tri.moveTo(0, -12).lineTo(-16, 10).lineTo(16, 10).closePath().fill({ color: hex(T.a) });
    else tri.moveTo(0, 12).lineTo(-16, -10).lineTo(16, -10).closePath().fill({ color: hex(T.a) });
    c.addChild(g, tri);
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointertap", () => this._roll(dir));
    this.root.addChild(c);
  }

  _roll(dir) {
    const cur = BOARD_ORDER.indexOf(this._selected);
    const next = Math.max(0, Math.min(BOARD_ORDER.length - 1, cur + dir));
    if (next !== cur) this._loadGame(BOARD_ORDER[next]);
  }

  // position each box relative to the selected index; selected = big+center.
  _layoutReel(selIdx, instant = false) {
    this._boxes.forEach(({ box }, i) => {
      const rel = i - selIdx;               // -1 above, 0 center, +1 below
      const targetY = rel * BOX_GAP;
      const sel = rel === 0;
      const targetScale = sel ? 1 : 0.62;
      const targetAlpha = Math.abs(rel) <= 1 ? (sel ? 1 : 0.5) : 0; // only neighbors peek
      if (instant) {
        box.y = targetY; box.scale.set(targetScale); box.alpha = targetAlpha;
      } else {
        this.track(Tweens.to(box, { y: targetY, alpha: targetAlpha }, { duration: 0.45, ease: "back.out" }));
        this.track(Tweens.to(box.scale, { x: targetScale, y: targetScale }, { duration: 0.45, ease: "back.out" }));
      }
      box.zIndex = sel ? 10 : 1;
    });
    this.reel.sortableChildren = true;
  }

  _drawDots(selIdx) {
    this._dotG.forEach((d, i) => {
      d.clear();
      const sel = i === selIdx;
      d.circle(0, 0, sel ? 11 : 7).fill({ color: hex(sel ? THEMES[BOARD_ORDER[i]].a : NEUTRAL.cream2), alpha: sel ? 1 : 0.5 });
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
  openSettings() { this.settingsLayer.visible = true; }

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
    // animate the selected box's dino (and peeking neighbors)
    if (this._boxes) for (const { box } of this._boxes) if (box.alpha > 0.1) box.update(dt);
  }
}
