// GameSelect — the host's free menu (any game any order). Click a tile or press 1-6.
// Only Fibbage is wired now; others show "próximamente". (SERVER_PHONE_SPEC §10)
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, THEMES, hex, NEUTRAL } from "../../shared/theme.js";
import { heading, label, stickerCard } from "../core/ui.js";
import { GAME, HOST } from "../../shared/protocol.js";
import { GAME_META } from "../../shared/gameMeta.js";

const T = theme("lobby");

const GAMES = [
  { id: GAME.FIBBAGE, name: GAME_META[GAME.FIBBAGE].name, ready: true },
  { id: GAME.SPLIT, name: GAME_META[GAME.SPLIT].name, ready: true },
  { id: GAME.QUIXORT, name: GAME_META[GAME.QUIXORT].name, ready: false },
  { id: GAME.SURVIVE, name: GAME_META[GAME.SURVIVE].name, ready: false },
  { id: GAME.BRACKET, name: GAME_META[GAME.BRACKET].name, ready: false },
  { id: GAME.TEEKO, name: GAME_META[GAME.TEEKO].name, ready: false },
];

export class GameSelectScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "game_select";
    this._t = 0;
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    this.root.addChild(g);

    this.title = heading("ELIGE UN JUEGO", { font: "Lilita One", size: 84, fill: T.a, shadow: T.b, shadowOffset: 5 });
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 50;
    this.root.addChild(this.title);

    this._tiles();
    const hint = label("Anfitrión: pulsa 1 para EL COUSÓN (o haz clic).", { size: 30, fill: NEUTRAL.cream2, weight: "400" });
    hint.x = (DESIGN.w - hint.width) / 2; hint.y = DESIGN.h - 80;
    this.root.addChild(hint);
  }

  _tiles() {
    const tw = 560, th = 200, gapX = 50, gapY = 40, cols = 3;
    const ox = (DESIGN.w - (tw * cols + gapX * (cols - 1))) / 2;
    const oy = 220;
    GAMES.forEach((gm, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const gameTheme = THEMES[gm.id] || T;
      const card = stickerCard(tw, th, { fill: gameTheme.bg, radius: 22, outlineW: 6 });
      card.x = ox + col * (tw + gapX); card.y = oy + row * (th + gapY);
      const num = label(String(i + 1), { size: 40, fill: gameTheme.a, font: gameTheme.display });
      num.x = 28; num.y = 22; card.addChild(num);
      const nm = label(gm.name, { size: 48, fill: gameTheme.text, font: gameTheme.display });
      nm.style.wordWrap = true; nm.style.wordWrapWidth = tw - 60;
      nm.x = 28; nm.y = 78; card.addChild(nm);
      if (!gm.ready) {
        const soon = label("próximamente", { size: 26, fill: gameTheme.c, weight: "800" });
        soon.x = 28; soon.y = th - 44; card.addChild(soon);
        card.alpha = 0.6;
      } else if (this.ctx.send) {
        card.eventMode = "static"; card.cursor = "pointer";
        card.on("pointertap", () => this.ctx.send(HOST.PICK_GAME, { game: gm.id }));
      }
      this.root.addChild(card);
    });
  }

  update(dt) { this._t += dt; this.title.scale.set(1 + Math.sin(this._t * 1.2) * 0.012); }
}
