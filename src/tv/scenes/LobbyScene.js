// LOBBY scene — Jackbox-style warm "party foyer" (docs/DESIGN_SYSTEM.md lobby theme):
// deep plum world, gold/coral/sage accents, Lilita One wordmark, flat sticker cards,
// player pills. NO neon, NO emoji.
import { Container, Graphics, Sprite, Assets } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label, playerPill } from "../core/ui.js";
import { DinoSprite } from "../core/DinoSprite.js";
import { THEMES } from "../../shared/theme.js";

const T = theme("lobby");

// the 6 games to showcase (intro the pack) — name + which theme world
const SHOWCASE = [
  { key: "fibbage", name: "Fibbage" },
  { key: "split_the_room", name: "Split the Room" },
  { key: "quixort", name: "Quixort" },
  { key: "survive_the_internet", name: "Survive the Internet" },
  { key: "bracketeering", name: "Bracketeering" },
  { key: "tee_ko", name: "Tee K.O." },
];

export class LobbyScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "lobby";
    this._t = 0;
    this._bg();
    this._wordmark();
    this._qrPanel();
    this._rosterPanel();
    this._showcase();
  }

  async enter() {}

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    // soft repeating confetti-dot motif in accents (flat, low alpha) — texture not glow
    const dots = [T.a, T.b, T.c];
    for (let i = 0; i < 46; i++) {
      const x = (i * 137.5) % DESIGN.w;
      const y = ((i * 89) % (DESIGN.h - 80)) + 40;
      const r = 6 + (i % 3) * 5;
      g.circle(x, y, r).fill({ color: hex(dots[i % 3]), alpha: 0.10 });
    }
    this.root.addChild(g);
  }

  _wordmark() {
    this.title = heading("DESPEDIDA DE PABLO", {
      font: "Lilita One", size: 104, fill: T.a, shadow: T.b, shadowOffset: 6, letterSpacing: 2,
    });
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2;
    this.title.y = 78;
    this.root.addChild(this.title);

    const sub = label("Una noche para despedir a Couso como se merece. 18+.", {
      size: 32, fill: NEUTRAL.cream2,
    });
    sub.x = (DESIGN.w - sub.width) / 2;
    sub.y = 210;
    this.root.addChild(sub);
  }

  _qrPanel() {
    // cream sticker card on the right holding the QR + room code
    const cardW = 420, cardH = 470;
    this.qrCard = stickerCard(cardW, cardH, { fill: NEUTRAL.paper, radius: 24 });
    this.qrCard.x = DESIGN.w - cardW - 110;
    this.qrCard.y = 268;
    this.root.addChild(this.qrCard);

    const scanLbl = label("ESCANEA PARA ENTRAR", { size: 30, fill: NEUTRAL.ink, font: "Lilita One" });
    scanLbl.x = (cardW - scanLbl.width) / 2; scanLbl.y = 34;
    this.qrCard.addChild(scanLbl);

    this.qrHolder = new Container();
    this.qrHolder.x = (cardW - 260) / 2; this.qrHolder.y = 80;
    this.qrCard.addChild(this.qrHolder);

    const codeLbl = label("CÓDIGO", { size: 26, fill: "#9a6a3a" });
    codeLbl.x = (cardW - codeLbl.width) / 2; codeLbl.y = 350;
    this.qrCard.addChild(codeLbl);

    this.codeTxt = heading("----", { font: "Lilita One", size: 88, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 4, letterSpacing: 10 });
    this.codeTxt.x = (cardW - this.codeTxt.width) / 2; this.codeTxt.y = 382;
    this.qrCard.addChild(this.codeTxt);
  }

  _rosterPanel() {
    const cardW = 1010, cardH = 470;
    this.rosterCard = stickerCard(cardW, cardH, { fill: T.surface, radius: 24 });
    this.rosterCard.x = 110; this.rosterCard.y = 268;
    this.root.addChild(this.rosterCard);

    this.rosterTitle = label("JUGADORES", { size: 38, fill: T.a, font: "Lilita One" });
    this.rosterTitle.x = 36; this.rosterTitle.y = 28;
    this.rosterCard.addChild(this.rosterTitle);

    this.rosterBox = new Container();
    this.rosterBox.x = 36; this.rosterBox.y = 96;
    this.rosterCard.addChild(this.rosterBox);

    this.emptyHint = label("Esperando jugadores…", { size: 32, fill: NEUTRAL.cream2, weight: "400" });
    this.emptyHint.x = 0; this.emptyHint.y = 8;
    this.rosterBox.addChild(this.emptyHint);
  }

  _showcase() {
    const stripY = 780;
    const intro = label("6 JUEGOS · UNA NOCHE PARA DESTROZAR A PABLO", { size: 28, fill: NEUTRAL.cream2, font: "Lilita One" });
    intro.x = (DESIGN.w - intro.width) / 2; intro.y = stripY - 44;
    this.root.addChild(intro);

    const n = SHOWCASE.length, cardW = 280, cardH = 200, gap = 16;
    const totalW = n * cardW + (n - 1) * gap;
    const ox = (DESIGN.w - totalW) / 2;
    this._showCards = [];
    SHOWCASE.forEach((g, i) => {
      const gt = THEMES[g.key] || T;
      const card = stickerCard(cardW, cardH, { fill: gt.bg, radius: 18, outlineW: 5 });
      card.x = ox + i * (cardW + gap); card.y = stripY;
      const nm = label(g.name, { size: 40, fill: gt.text, font: gt.display });
      nm.style.wordWrap = true; nm.style.wordWrapWidth = cardW - 36; nm.style.align = "center";
      nm.x = (cardW - Math.min(nm.width, cardW - 36)) / 2; nm.y = 36;
      card.addChild(nm);
      // a chunky accent bar in the game's accent
      const bar = new Graphics();
      bar.roundRect(28, cardH - 40, cardW - 56, 14, 7).fill({ color: hex(gt.a) });
      card.addChild(bar);
      card._baseY = stripY;
      this.root.addChild(card);
      this._showCards.push(card);
    });
  }

  async setQR(dataUrl) {
    if (!dataUrl) return;
    const tex = await Assets.load({ src: dataUrl, loadParser: "loadTextures" }).catch(() => null);
    if (!tex) return;
    if (this._qrSprite) this._qrSprite.destroy();
    this._qrSprite = new Sprite(tex);
    this._qrSprite.width = 260; this._qrSprite.height = 260;
    this.qrHolder.addChild(this._qrSprite);
  }

  setCode(code) {
    if (!code) return;
    this.codeTxt._main.text = code; this.codeTxt._shadow.text = code;
    this.codeTxt.x = (460 - this.codeTxt.width) / 2;
  }

  setRoster(players) {
    this.rosterBox.removeChildren().forEach((c) => c.destroy());
    this._dinos = [];
    const list = players || [];
    if (list.length === 0) {
      this.emptyHint = label("Esperando jugadores…", { size: 32, fill: NEUTRAL.cream2, weight: "400" });
      this.rosterBox.addChild(this.emptyHint);
      return;
    }
    // a card per player: animated dino on top, name pill under. 4 per row.
    const cols = 4, cellW = 220, cellH = 240, gx = 16, gy = 12;
    list.forEach((p, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const cell = new Container();
      cell.x = col * (cellW + gx); cell.y = row * (cellH + gy);
      // platform under the dino
      const plat = new Graphics();
      plat.ellipse(cellW / 2, 150, 56, 16).fill({ color: hex(NEUTRAL.ink), alpha: 0.3 });
      cell.addChild(plat);
      // the dino (greyed if disconnected, or still picking)
      if (p.sheet) {
        const dino = new DinoSprite(p.sheet, p.tint || "#ffffff", 5);
        dino.x = cellW / 2; dino.y = 152;
        if (!p.connected) dino.alpha = 0.4;
        cell.addChild(dino);
        this._dinos.push(dino);
      } else {
        // not yet picked a character — a "?" placeholder
        const q = heading("?", { font: "Lilita One", size: 80, fill: T.c, shadow: NEUTRAL.ink, shadowOffset: 3 });
        q.x = cellW / 2 - q.width / 2; q.y = 70; cell.addChild(q);
      }
      // name pill
      const pill = playerPill((p.isPablo ? "★ " : "") + p.name, p.color, { connected: p.connected });
      pill.x = (cellW - pill._w) / 2; pill.y = 170;
      cell.addChild(pill);
      this.rosterBox.addChild(cell);
    });
  }

  update(dt) {
    this._t += dt;
    const s = 1 + Math.sin(this._t * 1.3) * 0.015;
    this.title.scale.set(s);
    if (this._dinos) for (const d of this._dinos) d.update(dt);
    // rotating showcase highlight: one card bobs up at a time
    if (this._showCards) {
      const n = this._showCards.length;
      const active = Math.floor(this._t / 1.4) % n;
      this._showCards.forEach((c, i) => {
        const target = (i === active) ? c._baseY - 18 : c._baseY;
        c.y += (target - c.y) * Math.min(1, dt * 8);
      });
    }
  }
}
