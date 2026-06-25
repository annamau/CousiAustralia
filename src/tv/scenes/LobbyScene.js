// LOBBY = the GAME BOARD. Pure selection screen: 6 game cards in their own worlds.
// Click a card → it expands into a panel (Couso-pun name + description + music preview
// + sneak-peek + JUGAR). JUGAR → host pick_game → the engine morphs into the game.
// NO QR / roster / players here — those are PER-GAME (each game owns its own lobby).
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL, THEMES } from "../../shared/theme.js";
import { stickerCard, heading, label } from "../core/ui.js";
import { Tweens } from "../core/tween.js";
import { AudioManager } from "../audio/AudioManager.js";
import { GAME_META, BOARD_ORDER } from "../../shared/gameMeta.js";
import { HOST } from "../../shared/protocol.js";

const T = theme("lobby");

export class LobbyScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "lobby";
    this._t = 0;
    this._selected = null; // expanded game id
    this._bg();
    this._wordmark();
    this._board();
    this._panel(); // hidden until a card is clicked
  }

  async enter() { AudioManager.music("portal"); }

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    for (let i = 0; i < 46; i++) {
      const x = (i * 137.5) % DESIGN.w, y = ((i * 89) % (DESIGN.h - 80)) + 40, r = 6 + (i % 3) * 5;
      g.circle(x, y, r).fill({ color: hex([T.a, T.b, T.c][i % 3]), alpha: 0.10 });
    }
    this.root.addChild(g);
  }

  _wordmark() {
    this.title = heading("DESPEDIDA DE PABLO", { font: "Lilita One", size: 92, fill: T.a, shadow: T.b, shadowOffset: 6, letterSpacing: 2 });
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 44;
    this.root.addChild(this.title);
    this.sub = label("Elige un juego para empezar a destrozar a Couso", { size: 30, fill: NEUTRAL.cream2 });
    this.sub.x = (DESIGN.w - this.sub.width) / 2; this.sub.y = 158;
    this.root.addChild(this.sub);
  }

  _board() {
    this.boardLayer = new Container();
    this.root.addChild(this.boardLayer);
    // 6 cards in a 3×2 grid, each in its game's world
    const cardW = 540, cardH = 300, gx = 40, gy = 36, cols = 3;
    const totalW = cols * cardW + (cols - 1) * gx;
    const ox = (DESIGN.w - totalW) / 2, oy = 250;
    this._cards = [];
    BOARD_ORDER.forEach((gid, i) => {
      const meta = GAME_META[gid];
      const gt = THEMES[gid] || T;
      const col = i % cols, row = Math.floor(i / cols);
      const card = stickerCard(cardW, cardH, { fill: gt.bg, radius: 22, outlineW: 6 });
      card.x = ox + col * (cardW + gx); card.y = oy + row * (cardH + gy);
      card._home = { x: card.x, y: card.y };
      // punned name
      const nm = heading(meta.name, { font: gt.display, size: 58, fill: gt.a, shadow: NEUTRAL.ink, shadowOffset: 4 });
      nm.x = 34; nm.y = 30; card.addChild(nm);
      // original (small)
      const orig = label("antes " + meta.original, { size: 24, fill: gt.c, weight: "800" });
      orig.x = 36; orig.y = 110; card.addChild(orig);
      // tagline
      const tag = label(meta.tagline, { size: 30, fill: gt.text, weight: "800" });
      tag.style.wordWrap = true; tag.style.wordWrapWidth = cardW - 68; tag.x = 34; tag.y = 156; card.addChild(tag);
      // accent bar
      const bar = new Graphics();
      bar.roundRect(34, cardH - 40, cardW - 68, 14, 7).fill({ color: hex(gt.a) });
      card.addChild(bar);
      card.eventMode = "static"; card.cursor = "pointer";
      card.on("pointertap", () => this._openPanel(gid));
      card.on("pointerover", () => { if (!this._selected) card.scale.set(1.03); });
      card.on("pointerout", () => { if (!this._selected) card.scale.set(1); });
      this.boardLayer.addChild(card);
      this._cards.push({ gid, card, meta, gt });
    });
  }

  _panel() {
    this.panelLayer = new Container();
    this.panelLayer.visible = false;
    this.root.addChild(this.panelLayer);
    // dim backdrop
    this.dim = new Graphics();
    this.dim.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(NEUTRAL.ink), alpha: 0.6 });
    this.dim.eventMode = "static";
    this.dim.on("pointertap", () => this._closePanel());
    this.panelLayer.addChild(this.dim);
    this.panelHolder = new Container();
    this.panelLayer.addChild(this.panelHolder);
  }

  _openPanel(gid) {
    if (this._selected) return;
    this._selected = gid;
    const meta = GAME_META[gid];
    const gt = THEMES[gid] || T;
    AudioManager.music(gid); // preview the game's music

    this.panelHolder.removeChildren().forEach((c) => c.destroy());
    const pw = 1200, ph = 640;
    const panel = stickerCard(pw, ph, { fill: gt.bg, radius: 28, outlineW: 8 });
    panel.x = (DESIGN.w - pw) / 2; panel.y = (DESIGN.h - ph) / 2;
    const nm = heading(meta.name, { font: gt.display, size: 88, fill: gt.a, shadow: NEUTRAL.ink, shadowOffset: 5 });
    nm.x = 50; nm.y = 40; panel.addChild(nm);
    const orig = label("antes " + meta.original, { size: 28, fill: gt.c, weight: "800" });
    orig.x = 54; orig.y = 150; panel.addChild(orig);
    const desc = label(meta.desc, { size: 38, fill: gt.text, weight: "800" });
    desc.style.wordWrap = true; desc.style.wordWrapWidth = pw - 100; desc.style.lineHeight = 50;
    desc.x = 50; desc.y = 210; panel.addChild(desc);
    // sneak-peek: a stylized mini-mock of the game world (accent shapes in its palette)
    const peek = this._sneakPeek(gt, pw - 100, 200);
    peek.x = 50; peek.y = 400; panel.addChild(peek);
    // JUGAR button
    const btn = this._jugarButton(gt);
    btn.x = pw - 360; btn.y = ph - 130; panel.addChild(btn);
    // close hint
    const close = label("(toca fuera para volver)", { size: 24, fill: gt.c });
    close.x = 50; close.y = ph - 50; panel.addChild(close);

    this.panelHolder.addChild(panel);
    this.panelLayer.visible = true;
    // morph-in: scale up from the clicked card's position
    panel.alpha = 0; panel.scale.set(0.85);
    this.dim.alpha = 0;
    Tweens.to(this.dim, { alpha: 0.6 }, { duration: 0.2 });
    Tweens.to(panel, { alpha: 1 }, { duration: 0.2 });
    Tweens.to(panel.scale, { x: 1, y: 1 }, { duration: 0.35, ease: "back.out" });
  }

  _sneakPeek(gt, w, h) {
    const c = new Container();
    const frame = new Graphics();
    frame.roundRect(0, 0, w, h, 16).fill({ color: hex(gt.surface) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    c.addChild(frame);
    // a few accent "cards"/shapes to suggest the game's look
    for (let i = 0; i < 4; i++) {
      const g = new Graphics();
      const col = [gt.a, gt.b, gt.c][i % 3];
      g.roundRect(30 + i * (w / 4 - 10), 36, w / 4 - 50, h - 72, 12).fill({ color: hex(col), alpha: 0.85 }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
      c.addChild(g);
    }
    const lbl = label("vista previa", { size: 22, fill: gt.c });
    lbl.x = w - lbl.width - 16; lbl.y = h - 32; c.addChild(lbl);
    return c;
  }

  _jugarButton(gt) {
    const c = new Container();
    const w = 300, h = 96;
    const sh = new Graphics(); sh.roundRect(0, 8, w, h, 18).fill({ color: hex(NEUTRAL.ink) });
    const body = new Graphics(); body.roundRect(0, 0, w, h, 18).fill({ color: hex(gt.a) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    const txt = heading("JUGAR", { font: gt.display, size: 56, fill: NEUTRAL.ink, shadow: gt.a, shadowOffset: 0 });
    txt.x = (w - txt.width) / 2; txt.y = (h - 56) / 2 - 4;
    c.addChild(sh, body, txt);
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointertap", () => this._play());
    c.on("pointerdown", () => { body.y = 6; txt.y += 6; });
    c.on("pointerup", () => { body.y = 0; txt.y -= 6; });
    return c;
  }

  _closePanel() {
    if (!this._selected) return;
    this._selected = null;
    AudioManager.music("portal");
    Tweens.to(this.panelLayer, { alpha: 1 }, { duration: 0.01 });
    this.panelLayer.visible = false;
  }

  _play() {
    if (!this._selected) return;
    const gid = this._selected;
    // host action → server picks the game → engine transitions (morph) into it
    this.ctx.send?.(HOST.PICK_GAME, { game: gid });
    // also ensure the night has "started" (lobby state) — pick_game from lobby auto-starts
  }

  // server still broadcasts roster/code; board ignores them (per-game lobbies own those)
  setRoster() {}
  setCode() {}
  setQR() {}

  update(dt) {
    this._t += dt;
    this.title.scale.set(1 + Math.sin(this._t * 1.3) * 0.012);
  }
}
