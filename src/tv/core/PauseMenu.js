// Escape pause menu — a TV overlay shown over ANY scene. Options:
//   Seguir · Volver al lobby del juego · Volver al tablero · Ajustes
// The host drives it; choices issue host actions. Lives above all scenes in `world`.
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "./App.js";
import { hex, NEUTRAL, theme } from "../../shared/theme.js";
import { stickerCard, heading, centeredLabel } from "./ui.js";
import { Tweens } from "./tween.js";
import { HOST } from "../../shared/protocol.js";

const T = theme("lobby");

export class PauseMenu extends Container {
  constructor(send) {
    super();
    this._send = send;
    this.visible = false;
    this.zIndex = 99999;
    this._onSettings = null; // set by main: () => open settings
    this._dim = new Graphics();
    this._dim.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(NEUTRAL.ink), alpha: 0.72 });
    this._dim.eventMode = "static"; // swallow clicks
    this.addChild(this._dim);
    this._panel = new Container(); this.addChild(this._panel);
  }

  // context: which destinations make sense right now
  open({ onBoard = false, inGame = false } = {}) {
    this._panel.removeChildren().forEach((c) => c.destroy({ children: true }));
    const W = 640, items = [];
    items.push({ key: "seguir", label: "SEGUIR", fill: T.a });
    if (inGame) items.push({ key: "lobby", label: "VOLVER AL LOBBY DEL JUEGO", fill: T.c });
    if (!onBoard) items.push({ key: "tablero", label: "VOLVER AL TABLERO", fill: T.c });
    items.push({ key: "ajustes", label: "AJUSTES", fill: T.b });

    const H = 140 + items.length * 110;
    const card = stickerCard(W, H, { fill: T.bg, radius: 28, outlineW: 8 });
    card.x = (DESIGN.w - W) / 2; card.y = (DESIGN.h - H) / 2;
    this._panel.addChild(card);
    const title = heading("PAUSA", { font: T.display, size: 64, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 5 });
    title.pivot.set(title.width / 2, 0); title.x = W / 2; title.y = 36; card.addChild(title);

    items.forEach((it, i) => {
      const b = this._btn(it.label, it.fill, W - 80);
      b.x = 40; b.y = 130 + i * 110; card.addChild(b);
      b.on("pointertap", () => this._choose(it.key));
    });

    this.visible = true;
    this.alpha = 0; this._panel.y = 16;
    Tweens.to(this, { alpha: 1 }, { duration: 0.18 });
    Tweens.to(this._panel, { y: 0 }, { duration: 0.28, ease: "back.out" });
    this._ctx = { onBoard, inGame };
  }

  close() {
    Tweens.to(this, { alpha: 0 }, { duration: 0.15 }).then(() => { this.visible = false; });
  }

  toggle(ctx) { if (this.visible) this.close(); else this.open(ctx); }

  _choose(key) {
    this.close();
    if (key === "seguir") return;
    if (key === "ajustes") { this._onSettings?.(); return; }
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
    return c;
  }
}
