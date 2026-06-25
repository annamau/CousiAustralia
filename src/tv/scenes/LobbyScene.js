// LOBBY scene — Jackbox-style warm "party foyer" (docs/DESIGN_SYSTEM.md lobby theme):
// deep plum world, gold/coral/sage accents, Lilita One wordmark, flat sticker cards,
// player pills. NO neon, NO emoji.
import { Container, Graphics, Sprite, Assets } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label, playerPill } from "../core/ui.js";
import { DinoSprite } from "../core/DinoSprite.js";

const T = theme("lobby");

export class LobbyScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "lobby";
    this._t = 0;
    this._bg();
    this._wordmark();
    this._qrPanel();
    this._rosterPanel();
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
    const cardW = 460, cardH = 620;
    this.qrCard = stickerCard(cardW, cardH, { fill: NEUTRAL.paper, radius: 24 });
    this.qrCard.x = DESIGN.w - cardW - 130;
    this.qrCard.y = 300;
    this.root.addChild(this.qrCard);

    const scanLbl = label("ESCANEA PARA ENTRAR", { size: 30, fill: NEUTRAL.ink, font: "Lilita One" });
    scanLbl.x = (cardW - scanLbl.width) / 2; scanLbl.y = 34;
    this.qrCard.addChild(scanLbl);

    this.qrHolder = new Container();
    this.qrHolder.x = (cardW - 320) / 2; this.qrHolder.y = 92;
    this.qrCard.addChild(this.qrHolder);

    const codeLbl = label("CÓDIGO", { size: 26, fill: hex(T.b) === undefined ? NEUTRAL.ink : "#9a6a3a" });
    codeLbl.x = (cardW - codeLbl.width) / 2; codeLbl.y = 452;
    this.qrCard.addChild(codeLbl);

    this.codeTxt = heading("----", { font: "Lilita One", size: 96, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 4, letterSpacing: 10 });
    this.codeTxt.x = (cardW - this.codeTxt.width) / 2; this.codeTxt.y = 486;
    this.qrCard.addChild(this.codeTxt);
  }

  _rosterPanel() {
    const cardW = 980, cardH = 560;
    this.rosterCard = stickerCard(cardW, cardH, { fill: T.surface, radius: 24 });
    this.rosterCard.x = 130; this.rosterCard.y = 300;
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

  async setQR(dataUrl) {
    if (!dataUrl) return;
    const tex = await Assets.load({ src: dataUrl, loadParser: "loadTextures" }).catch(() => null);
    if (!tex) return;
    if (this._qrSprite) this._qrSprite.destroy();
    this._qrSprite = new Sprite(tex);
    this._qrSprite.width = 320; this._qrSprite.height = 320;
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
  }
}
