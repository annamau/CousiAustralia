// Scoreboard scene — Beat D drama: count-ups, rows reorder leader-last, Pablo tagged.
// Consumes S2C.TV {rows:[{id,name,score,color,isPablo,delta}]}. (TV_ENGINE_SPEC §4 Beat D)
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { fitHeading, label } from "../core/ui.js";
import { countUp, reorderRows } from "../beats/index.js";
import { Tweens } from "../core/tween.js";

const T = theme("lobby");
const ROW_H = 96;

export class ScoreboardScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "scoreboard";
    this._t = 0;
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    this.root.addChild(g);

    this.title = fitHeading("TOTAL DE LA NOCHE", { font: "Lilita One", size: 88, fill: T.a, shadow: T.b, shadowOffset: 5 }, DESIGN.w - 120, 48);
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 50;
    this.root.addChild(this.title);

    this.rowsBox = new Container();
    this.rowsBox.x = (DESIGN.w - 1000) / 2; this.rowsBox.y = 220;
    this.root.addChild(this.rowsBox);
    this._cards = [];
  }

  async enter(data) { if (data && data.rows) this.onTV({ rows: data.rows }); }

  onTV(data) {
    if (!data || !data.rows) return;
    const rows = data.rows;
    this.rowsBox.removeChildren().forEach((c) => c.destroy());
    this._cards = [];
    rows.forEach((r, i) => {
      const card = this._row(r, i);
      card.x = 0; card.y = i * ROW_H; // already sorted by server; animate count-up
      this.rowsBox.addChild(card);
      this._cards.push(card);
      this.track(countUp(card._scoreTxt, Math.max(0, (r.score || 0) - (r.delta || 0)), r.score || 0));
      // Leader (server sorts leader-first → index 0) gets a slight pop. Scale the card
      // container only; card.y stays at i*ROW_H so the 8-row layout never shifts.
      if (i === 0) this.track(Tweens.to(card.scale, { x: 1.04, y: 1.04 }, { duration: 0.3, ease: "back.out" }));
    });
  }

  _row(r, i) {
    const isLeader = i === 0;
    const c = new Container();
    const w = 1000, h = 80;
    const color = hex(r.color || "#f2b138");
    const g = new Graphics();
    // Leader gets a thicker GOLD stroke; everyone else the ink outline.
    g.roundRect(0, 0, w, h, 16).fill({ color: hex(T.surface) })
      .stroke({ color: isLeader ? hex("#f2c14e") : hex(NEUTRAL.ink), width: isLeader ? 6 : 4 });
    g.roundRect(0, 0, 14, h, 7).fill({ color }); // color spine
    c.addChild(g);
    // Leader: drawn gold crown glyph to the LEFT of the name (no emoji, per project rule).
    const nameX = isLeader ? 96 : 36;
    if (isLeader) { const crown = this._crownGlyph(); crown.x = 56; crown.y = h / 2; c.addChild(crown); }
    const name = label((r.isPablo ? "★ " : "") + r.name, { size: 40, fill: NEUTRAL.cream });
    name.x = nameX; name.y = (h - name.height) / 2; c.addChild(name);
    const score = label(String(r.score || 0), { size: 48, fill: T.a, font: "Lilita One" });
    score.anchor.set(1, 0.5); score.x = w - 36; score.y = h / 2; c.addChild(score);
    c._scoreTxt = score;
    if (r.delta) {
      const d = label((r.delta > 0 ? "+" : "") + r.delta, { size: 26, fill: r.delta > 0 ? T.c : T.b });
      d.anchor.set(1, 0.5); d.x = w - 150; d.y = h / 2; c.addChild(d);
    }
    return c;
  }

  // A small 3-point gold crown drawn with Graphics (adapted from PlayerCharacter._addCrown),
  // centered on its local origin so the caller positions it via crown.x/crown.y.
  _crownGlyph() {
    const c = new Graphics();
    const gold = hex("#f2c14e"), goldDk = hex("#caa033"), ink = hex(NEUTRAL.ink);
    c.moveTo(-26, 4).lineTo(-26, -14).lineTo(-13, -2).lineTo(0, -20)
     .lineTo(13, -2).lineTo(26, -14).lineTo(26, 4).closePath()
     .fill({ color: gold }).stroke({ color: ink, width: 3 });
    c.rect(-26, 0, 52, 6).fill({ color: goldDk }).stroke({ color: ink, width: 3 });
    c.circle(-13, -2, 2.5).fill({ color: hex("#e2654e") });
    c.circle(0, -16, 3).fill({ color: hex("#e2654e") });
    c.circle(13, -2, 2.5).fill({ color: hex("#e2654e") });
    return c;
  }

  update(dt) { this._t += dt; this.title.scale.set(1 + Math.sin(this._t * 1.2) * 0.012); }
}
