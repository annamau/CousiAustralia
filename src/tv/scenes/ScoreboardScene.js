// Scoreboard scene — Beat D drama: count-ups, rows reorder leader-last, Pablo tagged.
// Consumes S2C.TV {rows:[{id,name,score,color,isPablo,delta}]}. (TV_ENGINE_SPEC §4 Beat D)
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { fitHeading, label, stickerCard } from "../core/ui.js";
import { countUp, reorderRows } from "../beats/index.js";
import { Tweens } from "../core/tween.js";
import { AudioManager } from "../audio/AudioManager.js";

const T = theme("lobby");
const BT = theme("bracketeering");
const ROW_H = 96;
// Rows stack from rowsBox.y (220, or lower with a stakes banner) at ROW_H each.
// At 9 rows that's 220+9·96 = 1084 — 4px over the 1080 frame. Compress the row
// pitch when there are many players so the last row never clips off the bottom.
function rowPitch(n) { return n > 8 ? 86 : ROW_H; }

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
    this._stakesTxt = null;
    this._creditsBox = null;
  }

  async enter(data) { if (data && data.rows) this.onTV(data); }

  // Optional `stakesMessage` (e.g. EL COUSÓN's round-multiplier hype line) renders
  // as a banner between the title and the rows. Generic on this shared scene so any
  // game can pass it; absent/falsy → no banner, rows keep their normal y=220 start.
  _renderStakes(text) {
    if (this._stakesTxt) { this._stakesTxt.destroy(); this._stakesTxt = null; }
    if (!text) { this.rowsBox.y = 220; return; }
    this._stakesTxt = label(text, { size: 34, fill: T.c, font: "Lilita One" });
    this._stakesTxt.style.wordWrap = true;
    this._stakesTxt.style.wordWrapWidth = DESIGN.w - 200;
    this._stakesTxt.style.align = "center";
    this._stakesTxt.x = (DESIGN.w - this._stakesTxt.width) / 2; this._stakesTxt.y = 152;
    this.root.addChild(this._stakesTxt);
    this.rowsBox.y = 220 + this._stakesTxt.height + 16;
  }

  onTV(data) {
    if (!data || !data.rows) return;
    if (data.game === "bracketeering" && data.bracketCredits) {
      this._renderBracketCredits(data);
      return;
    }
    this._clearCredits();
    this.title.visible = true;
    this.rowsBox.visible = true;
    // #7 phase 4 ambience (EL COUSÓN only — the loop-back board AND the final-wrap
    // board both land here per advanceToReveal/endGame, so both share this one call).
    // Scoped to data.game === "fibbage" so this shared scene doesn't touch ambience
    // for any other game's scoreboard, or the cross-game night-total board.
    if (data.game === "fibbage") AudioManager.music("fibbage_next");
    this._renderStakes(data.stakesMessage);
    const rows = data.rows;
    const pitch = rowPitch(rows.length);
    this.rowsBox.removeChildren().forEach((c) => c.destroy());
    this._cards = [];
    rows.forEach((r, i) => {
      const card = this._row(r, i);
      card.x = 0; card.y = i * pitch; // already sorted by server; animate count-up
      this.rowsBox.addChild(card);
      this._cards.push(card);
      this.track(countUp(card._scoreTxt, Math.max(0, (r.score || 0) - (r.delta || 0)), r.score || 0));
      // Leader (server sorts leader-first → index 0) gets a slight pop. Scale the card
      // container only; card.y stays at i*ROW_H so the 8-row layout never shifts.
      if (i === 0) this.track(Tweens.to(card.scale, { x: 1.04, y: 1.04 }, { duration: 0.3, ease: "back.out" }));
    });
  }

  _clearCredits() {
    if (this._creditsBox) {
      this._creditsBox.destroy({ children: true });
      this._creditsBox = null;
    }
  }

  _renderBracketCredits(data) {
    this._clearCredits();
    this._renderStakes(null);
    this.title.visible = false;
    this.rowsBox.visible = false;
    AudioManager.music("bracketeering", { force: true });

    const credits = data.bracketCredits || {};
    const root = new Container();
    this._creditsBox = root;
    this.root.addChild(root);

    const bg = new Graphics();
    bg.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(BT.bg) });
    for (let i = -5; i <= 5; i++) {
      const spread = i * 150;
      bg.poly([DESIGN.w / 2, -40, DESIGN.w / 2 + spread - 80, DESIGN.h, DESIGN.w / 2 + spread + 80, DESIGN.h])
        .fill({ color: hex(BT.a), alpha: 0.035 });
    }
    root.addChild(bg);

    const title = fitHeading("CRÉDITOS DE LA COUSA MAYOR", { font: "Anton", size: 72, fill: BT.b, shadow: NEUTRAL.ink, shadowOffset: 5 }, DESIGN.w - 160, 42);
    title.x = (DESIGN.w - title.width) / 2; title.y = 54;
    root.addChild(title);

    this._creditsChampions(root, credits.champions || []);
    this._creditsStats(root, credits.stats || []);
    this._creditsWinner(root, credits.winner);
  }

  _creditsWinner(root, winner) {
    const card = stickerCard(660, 560, { fill: BT.a, radius: 26, outlineW: 8, shadow: 10 });
    card.x = (DESIGN.w - 660) / 2; card.y = 250;
    const tag = label("COUSO GANADOR", { size: 36, fill: NEUTRAL.inkSoft, font: "Anton" });
    tag.x = (660 - tag.width) / 2; tag.y = 42; card.addChild(tag);
    const name = fitHeading((winner?.isPablo ? "★ " : "") + (winner?.name || "Sin ganador"), { font: "Anton", size: 78, fill: NEUTRAL.ink, shadow: NEUTRAL.paper, shadowOffset: 3 }, 580, 42);
    name.x = (660 - name.width) / 2; name.y = 145; card.addChild(name);
    const score = label(`${winner?.score || 0} puntos`, { size: 54, fill: NEUTRAL.ink, font: "Anton" });
    score.x = (660 - score.width) / 2; score.y = 270; card.addChild(score);
    const line = label("Apuestas, votos y gloria dudosa.", { size: 30, fill: NEUTRAL.inkSoft, weight: "800" });
    line.x = (660 - line.width) / 2; line.y = 370; card.addChild(line);
    root.addChild(card);
    card.scale.set(0.85); card.alpha = 0;
    this.track(Tweens.to(card, { alpha: 1 }, { duration: 0.25 }));
    this.track(Tweens.to(card.scale, { x: 1, y: 1 }, { duration: 0.45, ease: "back.out(2)" }));
  }

  _creditsChampions(root, champions) {
    const panel = stickerCard(500, 650, { fill: BT.surface, radius: 20, outlineW: 6 });
    panel.x = 80; panel.y = 230;
    const title = label("CAMPEONAS", { size: 34, fill: BT.b, font: "Anton" });
    title.x = 28; title.y = 26; panel.addChild(title);
    champions.slice(0, 3).forEach((c, i) => {
      const y = 94 + i * 170;
      const set = label(String(c.setName || `Cuadro ${i + 1}`).toUpperCase(), { size: 24, fill: BT.a, font: "Anton" });
      set.x = 28; set.y = y; panel.addChild(set);
      const ans = label("“" + (c.answer || "") + "”", { size: 26, fill: NEUTRAL.cream, weight: "800" });
      ans.style.wordWrap = true; ans.style.wordWrapWidth = 430; ans.style.lineHeight = 31; ans.style.breakWords = true;
      fitTextTo(ans, 430, 76, 17);
      ans.x = 28; ans.y = y + 34; panel.addChild(ans);
      const author = label("— " + (c.isPablo ? "★ " : "") + (c.author || (c.isArn ? "Arn" : "Anónimo")), { size: 22, fill: BT.c, font: "Anton" });
      fitTextTo(author, 430, 30, 16);
      author.x = 28; author.y = y + 114; panel.addChild(author);
    });
    root.addChild(panel);
  }

  _creditsStats(root, stats) {
    const panel = stickerCard(500, 650, { fill: BT.surface, radius: 20, outlineW: 6 });
    panel.x = DESIGN.w - 580; panel.y = 230;
    const title = label("ESTADÍSTICAS", { size: 34, fill: BT.b, font: "Anton" });
    title.x = 28; title.y = 26; panel.addChild(title);
    stats.filter((s) => s && s.value !== 0 && s.value !== "0 monedas").slice(0, 8).forEach((s, i) => {
      const y = 92 + i * 64;
      const k = label(String(s.label || "").toUpperCase(), { size: 22, fill: BT.c, font: "Anton" });
      k.x = 28; k.y = y; panel.addChild(k);
      const v = fitHeading(String(s.value ?? ""), { font: "Anton", size: 34, fill: BT.a, shadow: NEUTRAL.ink, shadowOffset: 2 }, 220, 22);
      v.x = 450 - v.width; v.y = y - 8; panel.addChild(v);
    });
    root.addChild(panel);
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
      d.anchor.set(1, 0.5); d.x = score.x - score.width - 16; d.y = h / 2; c.addChild(d);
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

function fitTextTo(txt, maxW, maxH, minSize = 14) {
  let size = parseFloat(txt.style.fontSize || 24);
  while ((txt.width > maxW || txt.height > maxH) && size > minSize) {
    size -= 2;
    txt.style.fontSize = size;
  }
}
