// LOBBY scene — neon title, QR + room code, roster cards as players join.
// P0 minimal but spec-shaped (extends to the full Portal/theme system in P1).
import { Container, Graphics, Text, Sprite, Assets, TextStyle } from "pixi.js";
import { DESIGN } from "../core/App.js";

const PINK = 0xff0055;
const CYAN = 0x00ffcc;
const INK = 0xf1f1f1;

export class LobbyScene {
  constructor(world) {
    this.world = world;
    this.root = new Container();
    this.root.sortableChildren = true;
    world.addChild(this.root);

    this._bg();
    this._title();
    this.qrSprite = null;
    this.rosterBox = new Container();
    this.rosterBox.x = 120;
    this.rosterBox.y = 560;
    this.root.addChild(this.rosterBox);

    this.codeText = new Text({
      text: "----",
      style: new TextStyle({
        fontFamily: "ui-monospace, monospace", fontSize: 96, fontWeight: "900",
        fill: CYAN, letterSpacing: 12,
      }),
    });
    this.codeText.anchor.set(0.5);
    this.codeText.x = DESIGN.w - 360;
    this.codeText.y = 760;
    this.root.addChild(this.codeText);

    this.codeLabel = this._label("CÓDIGO DE SALA", DESIGN.w - 360, 690, CYAN, 28);
    this.scanLabel = this._label("Escanea con el móvil 📱", DESIGN.w - 360, 250, INK, 32);

    this._t = 0;
  }

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill(0x111111);
    // subtle neon edge glow strips
    g.rect(0, 0, DESIGN.w, 8).fill(PINK);
    g.rect(0, DESIGN.h - 8, DESIGN.w, 8).fill(CYAN);
    this.root.addChild(g);
  }

  _title() {
    this.title = new Text({
      text: "DESPEDIDA DE PABLO",
      style: new TextStyle({
        fontFamily: "ui-sans-serif, system-ui, sans-serif", fontSize: 92, fontWeight: "900",
        fill: PINK, stroke: { color: CYAN, width: 6 }, letterSpacing: 4,
      }),
    });
    this.title.anchor.set(0.5);
    this.title.x = DESIGN.w / 2;
    this.title.y = 120;
    this.root.addChild(this.title);

    this.sub = this._label("18+ · una noche para destrozar a Couso con cariño", DESIGN.w / 2, 200, INK, 30);
    this.sub.anchor.set(0.5);
  }

  _label(text, x, y, fill, size) {
    const t = new Text({
      text,
      style: new TextStyle({
        fontFamily: "ui-sans-serif, system-ui, sans-serif", fontSize: size, fontWeight: "700", fill,
      }),
    });
    t.anchor.set(0.5);
    t.x = x; t.y = y;
    this.root.addChild(t);
    return t;
  }

  async setQR(dataUrl) {
    if (!dataUrl) return;
    const tex = await Assets.load({ src: dataUrl, loadParser: "loadTextures" }).catch(() => null);
    if (!tex) return;
    if (this.qrSprite) this.qrSprite.destroy();
    this.qrSprite = new Sprite(tex);
    this.qrSprite.width = 360;
    this.qrSprite.height = 360;
    this.qrSprite.anchor.set(0.5);
    this.qrSprite.x = DESIGN.w - 360;
    this.qrSprite.y = 470;
    this.root.addChild(this.qrSprite);
  }

  setCode(code) {
    if (code) this.codeText.text = code;
  }

  setRoster(players) {
    this.rosterBox.removeChildren().forEach((c) => c.destroy());
    const list = (players || []).filter((p) => !p.spectator || true);
    if (list.length === 0) {
      const empty = new Text({
        text: "Esperando jugadores…",
        style: new TextStyle({ fontFamily: "ui-sans-serif, system-ui, sans-serif", fontSize: 36, fill: 0x888888 }),
      });
      this.rosterBox.addChild(empty);
      return;
    }
    list.forEach((p, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const card = this._playerCard(p);
      card.x = col * 540;
      card.y = row * 86;
      this.rosterBox.addChild(card);
    });
  }

  _playerCard(p) {
    const c = new Container();
    const color = parseInt((p.color || "#888888").replace("#", "0x"));
    const g = new Graphics();
    g.roundRect(0, 0, 500, 72, 14).fill({ color: 0x1c1c22 }).stroke({ color, width: 3 });
    g.circle(40, 36, 18).fill({ color, alpha: p.connected ? 1 : 0.35 });
    c.addChild(g);
    const name = new Text({
      text: (p.isPablo ? "👑 " : "") + p.name + (p.connected ? "" : "  (reconectando…)"),
      style: new TextStyle({
        fontFamily: "ui-sans-serif, system-ui, sans-serif", fontSize: 34, fontWeight: "700",
        fill: p.connected ? INK : 0x999999,
      }),
    });
    name.x = 76; name.y = 18;
    c.addChild(name);
    return c;
  }

  // never-static: gentle breathing on the title
  update(dt) {
    this._t += dt;
    const s = 1 + Math.sin(this._t * 1.4) * 0.02;
    this.title.scale.set(s);
  }

  destroy() {
    this.root.destroy({ children: true });
  }
}
