// STATIC MOCKUP — Fibbage world, to approve the visual bar before building the
// playable game (P6). 70s lounge palette (walnut/mustard/burnt-orange), Shrikhand
// display, flat sticker cards. Not wired to the server; pure look reference.
// View at /tv?mock=fibbage. Delete or fold into the real FibbageScene in P6.
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label, playerPill } from "../core/ui.js";
import { GAME } from "../../shared/protocol.js";
import { GAME_META } from "../../shared/gameMeta.js";

const T = theme("fibbage");

export class FibbageMockScene {
  constructor(world) {
    this.world = world;
    this.root = new Container();
    this.root.sortableChildren = true;
    world.addChild(this.root);
    this._t = 0;
    this._build();
  }

  _build() {
    // world bg: deep walnut with a warm op-art sunburst (flat wedges, no glow)
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    const cx = DESIGN.w / 2, cy = 230;
    for (let i = 0; i < 24; i++) {
      const a0 = (i / 24) * Math.PI * 2;
      const a1 = ((i + 0.5) / 24) * Math.PI * 2;
      const R = 1500;
      g.moveTo(cx, cy)
        .lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R)
        .lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R)
        .fill({ color: hex(i % 2 ? T.b : T.a), alpha: 0.10 });
    }
    this.root.addChild(g);

    // title bar: game display name in Shrikhand, mustard with burnt-orange shadow
    this.title = heading(GAME_META[GAME.FIBBAGE]?.name || "EL COUSÓN", { font: "Shrikhand", size: 120, fill: T.a, shadow: T.b, shadowOffset: 7 });
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 60;
    this.root.addChild(this.title);

    // the QUESTION card — big flat oat sticker, ink outline
    const qw = 1400, qh = 300;
    const qcard = stickerCard(qw, qh, { fill: T.c, radius: 26, outlineW: 6 });
    qcard.x = (DESIGN.w - qw) / 2; qcard.y = 250;
    this.root.addChild(qcard);
    const qlbl = label("LA VERDAD INCÓMODA", { size: 30, fill: T.b, font: "Shrikhand" });
    qlbl.x = 40; qlbl.y = 28; qcard.addChild(qlbl);
    const q = label(
      "Cuando Pablo dice que se va a Australia “por trabajo”, en realidad huye de ________.",
      { size: 52, fill: NEUTRAL.ink, weight: "800" }
    );
    q.style.wordWrap = true; q.style.wordWrapWidth = qw - 80; q.style.lineHeight = 64;
    q.x = 40; q.y = 92; qcard.addChild(q);

    // answer options as flat cards (lies + the truth highlighted) — sample reveal state
    const opts = [
      { t: "La pensión de su madre", who: "MARTA" },
      { t: "Una multa de tráfico de 2018", who: "JAVI", truth: false },
      { t: "Sus tres ex a la vez", who: "LA VERDAD", truth: true },
      { t: "El gimnasio al que nunca fue", who: "ARN" },
    ];
    const ow = 660, oh = 130, gapX = 40, gapY = 30;
    const ox = (DESIGN.w - (ow * 2 + gapX)) / 2;
    const oy = 600;
    opts.forEach((o, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const card = stickerCard(ow, oh, {
        fill: o.truth ? T.a : T.surface, radius: 18, outlineW: 5,
      });
      card.x = ox + col * (ow + gapX);
      card.y = oy + row * (oh + gapY);
      const at = label(o.t, { size: 40, fill: o.truth ? NEUTRAL.ink : NEUTRAL.cream, weight: "800" });
      at.style.wordWrap = true; at.style.wordWrapWidth = ow - 60;
      at.x = 30; at.y = 22; card.addChild(at);
      const who = label(o.who, { size: 24, fill: o.truth ? NEUTRAL.ink : T.a, font: "Shrikhand" });
      who.x = 30; who.y = oh - 40; card.addChild(who);
      this.root.addChild(card);
    });

    // a row of player pills along the bottom (the room)
    const pills = [
      ["Javi", "#e0a52e", false], ["Marta", "#c0532b", false],
      ["Pablo", "#d9c2a0", true], ["Nacho", "#7bbf9e", false],
    ];
    const pillRow = new Container();
    let px = 0;
    pills.forEach(([n, c, pablo]) => {
      const p = playerPill(n, c, { isPablo: pablo });
      p.x = px; px += p._w + 24;
      pillRow.addChild(p);
    });
    pillRow.x = (DESIGN.w - px) / 2; pillRow.y = DESIGN.h - 110;
    this.root.addChild(pillRow);
  }

  update(dt) {
    this._t += dt;
    this.title.scale.set(1 + Math.sin(this._t * 1.5) * 0.02);
  }
  destroy() { this.root.destroy({ children: true }); }
}
