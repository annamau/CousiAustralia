// A square "board-game box cover" for a game: title + Pablo-dino + a per-game motif,
// composed in code in the game's palette. Used in the lobby carousel.
import { Container, Graphics } from "pixi.js";
import { THEMES, hex, NEUTRAL } from "../../shared/theme.js";
import { GAME_META } from "../../shared/gameMeta.js";
import { fitHeading, label } from "./ui.js";
import { DinoSprite } from "./DinoSprite.js";
import { CHARACTERS } from "../../shared/characters.js";

// pick a distinct dino sheet+tint per game so each box's mascot differs
const GAME_DINO = {
  fibbage: { sheet: "mort", tint: "#ffffff" },
  split_the_room: { sheet: "vita", tint: "#ffffff" },
  quixort: { sheet: "tard", tint: "#c4d84a" },
  survive_the_internet: { sheet: "doux", tint: "#3f6db0" },
  bracketeering: { sheet: "mort", tint: "#ef7d34" },
  tee_ko: { sheet: "doux", tint: "#e2533b" },
};

export class GameBox extends Container {
  constructor(gid, size = 520) {
    super();
    this.gid = gid;
    this.size = size;
    const gt = THEMES[gid] || THEMES.lobby;
    const meta = GAME_META[gid];
    const S = size;

    // box shadow + cover
    const sh = new Graphics(); sh.roundRect(10, 14, S, S, 28).fill({ color: hex(NEUTRAL.ink), alpha: 0.45 });
    const cover = new Graphics();
    cover.roundRect(0, 0, S, S, 28).fill({ color: hex(gt.bg) }).stroke({ color: hex(NEUTRAL.ink), width: 8 });
    // top color band (like a box lid stripe)
    cover.roundRect(0, 0, S, 110, 28).fill({ color: hex(gt.a), alpha: 0.18 });
    this.addChild(sh, cover);
    this._cover = cover;

    // motif art (per game) behind the dino
    this._motif(gt, S);

    // title (auto-shrink to fit)
    const nm = fitHeading(meta.name, { font: gt.display, size: 64, fill: gt.a, shadow: NEUTRAL.ink, shadowOffset: 5 }, S - 60);
    nm.x = (S - nm.width) / 2; nm.y = 28;
    this.addChild(nm);

    // the Pablo-dino mascot, big, centered
    const dconf = GAME_DINO[gid] || { sheet: "doux", tint: "#ffffff" };
    this.dino = new DinoSprite(dconf.sheet, dconf.tint, Math.round(S / 60));
    this.dino.x = S / 2; this.dino.y = S - 120;
    this.addChild(this.dino);
    // platform under the dino
    const plat = new Graphics(); plat.ellipse(S / 2, S - 116, 90, 22).fill({ color: hex(NEUTRAL.ink), alpha: 0.3 });
    this.addChildAt(plat, this.getChildIndex(this.dino));

    // "antes X" footer pill
    const foot = new Graphics();
    foot.roundRect(S / 2 - 130, S - 86, 260, 48, 24).fill({ color: hex(gt.surface) }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
    this.addChild(foot);
    const orig = label("antes " + meta.original, { size: 24, fill: gt.text, weight: "800" });
    orig.x = (S - orig.width) / 2; orig.y = S - 74; this.addChild(orig);
  }

  _motif(gt, S) {
    // a light, game-specific abstract motif (flat shapes in accents)
    const g = new Graphics();
    const a = hex(gt.a), b = hex(gt.b), c = hex(gt.c);
    switch (this.gid) {
      case "fibbage": // game-show bulbs arc
        for (let i = 0; i < 7; i++) { const x = 70 + i * ((S - 140) / 6); g.circle(x, 150, 10).fill({ color: a, alpha: 0.4 }); }
        break;
      case "split_the_room": // a split line + dots
        g.rect(S / 2 - 4, 130, 8, S - 280).fill({ color: c, alpha: 0.35 });
        break;
      case "quixort": // stacked sort blocks
        for (let i = 0; i < 4; i++) g.roundRect(S / 2 - 120, 150 + i * 46, 240, 36, 8).fill({ color: [a, b, c][i % 3], alpha: 0.25 });
        break;
      case "survive_the_internet": // browser window
        g.roundRect(70, 150, S - 140, S - 360, 12).fill({ color: c, alpha: 0.2 }).stroke({ color: a, width: 4, alpha: 0.4 });
        g.circle(92, 172, 7).fill({ color: b, alpha: 0.5 }); g.circle(116, 172, 7).fill({ color: a, alpha: 0.5 });
        break;
      case "bracketeering": // bracket lines
        for (let i = 0; i < 4; i++) { const y = 150 + i * 60; g.rect(80, y, 120, 6).fill({ color: a, alpha: 0.3 }); g.rect(S - 200, y, 120, 6).fill({ color: b, alpha: 0.3 }); }
        break;
      case "tee_ko": // halftone dots
        for (let i = 0; i < 30; i++) { const x = 60 + (i * 73) % (S - 120), y = 140 + ((i * 53) % (S - 320)); g.circle(x, y, 6).fill({ color: a, alpha: 0.18 }); }
        break;
    }
    this.addChild(g);
  }

  update(dt) { this.dino?.update(dt); }
}
