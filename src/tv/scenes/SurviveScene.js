// Survive the Internet TV scene (SOBREVIVE A COUSO) — Y2K/retro-web world.
// answer → twist → vote → reveal. Renders the 5 fake-website templates as cards
// (review/news/checkin/crowdfunding/photo). The photo template uses the real Pablo memes.
import { Container, Graphics, Sprite, Assets } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label, fitHeading } from "../core/ui.js";
import { titleSting } from "../beats/index.js";
import { enterSequence } from "../beats/enterReveals.js";
import { makeCountdown } from "../core/Countdown.js";
import { AudioManager } from "../audio/AudioManager.js";

const T = theme("survive_the_internet");
const PLAT = {
  review: { name: "ReseñasYa", color: "#e0a52e" },
  news: { name: "Noticias del Día", color: "#c2476b" },
  checkin: { name: "DóndeEstoy", color: "#3f6db0" },
  crowdfunding: { name: "FináncialoTú", color: "#3aa0c4" },
  photo: { name: "FotoMuro", color: "#c2476b" },
};

export class SurviveScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "survive_the_internet";
    this._t = 0;
    this._cd = null; // active countdown (timed sub-states own it)
    this._themeDisplay = T.display; // P4 E2E reads this via __despedida.currentFont()
    this._bg();
    // Rubik Mono One is an extremely wide mono display — fit the long title hard so
    // "SOBREVIVE A COUSO" never clips off-screen.
    this.title = fitHeading("SOBREVIVE A COUSO", { font: T.display, size: 70, fill: T.a, shadow: T.b, shadowOffset: 5 }, DESIGN.w - 140);
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 36;
    this.root.addChild(this.title);
    this.stage = new Container(); this.root.addChild(this.stage);
  }

  async enter() {
    AudioManager.music("survive_the_internet");
    // open-the-box morph → fake-browser-load reveal, non-blocking alongside the sting
    this.track(enterSequence("survive_the_internet", { root: this.root, ctx: this.ctx, theme: T }));
    this.track(titleSting({ logo: this.title, particles: this.ctx.particles, accent: T.a }));
  }

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    // retro wireframe grid (cream world)
    for (let x = 0; x < DESIGN.w; x += 80) g.rect(x, 0, 2, DESIGN.h).fill({ color: hex(T.a), alpha: 0.06 });
    for (let y = 0; y < DESIGN.h; y += 80) g.rect(0, y, DESIGN.w, 2).fill({ color: hex(T.a), alpha: 0.06 });
    this.root.addChild(g);
  }

  _clear() {
    if (this._cd) { this._cd.stop(); this._cd = null; } // kill its tweens before destroy
    this.stage.removeChildren().forEach((c) => c.destroy());
  }

  // Spawn the per-game countdown for a timed sub-state (bottom-right).
  _spawnCd(seconds) {
    this._cd = makeCountdown("survive_the_internet", { seconds: Number.isFinite(seconds) ? seconds : 12, size: 190 });
    this._cd.x = DESIGN.w - 230; this._cd.y = DESIGN.h - 200;
    this.stage.addChild(this._cd);
  }

  // Re-sync on every timed payload: skew-proof deadline first, seconds fallback.
  // Collapse (early-close pop) when everyone has submitted.
  _syncCd(d) {
    if (!this._cd) return;
    if (Number.isFinite(d.deadlineTs)) this._cd.setDeadline(d.deadlineTs);
    else if (Number.isFinite(d.seconds)) this._cd.setRemaining(d.seconds);
    if (Number.isFinite(d.count) && Number.isFinite(d.total) && d.total > 0 && d.count >= d.total) {
      this._cd.collapse();
    }
  }

  onTV(d) {
    if (!d || !d.state) return;
    if (d.state === "answer") this._progress(d, "Escribe algo inocente sobre Pablo…", d.count, d.total);
    else if (d.state === "twist") this._progress(d, "Retorciendo las respuestas en internet…", d.count, d.total);
    else if (d.state === "vote") this._vote(d);
    else if (d.state === "reveal") this._reveal(d);
  }

  _progress(d, msg, count, total) {
    this._clear();
    const t = label(msg, { size: 44, fill: NEUTRAL.ink, weight: "800" });
    t.x = (DESIGN.w - t.width) / 2; t.y = 360; this.stage.addChild(t);
    const p = label(`${count || 0}/${total || 0}`, { size: 60, fill: T.b, font: T.display });
    p.x = (DESIGN.w - p.width) / 2; p.y = 440; this.stage.addChild(p);
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint("Tus palabras, sacadas de contexto. Que empiece la humillación.");
  }

  async _vote(d) {
    this._clear();
    const items = d.items || [];
    // show up to 2 fake-website cards side by side (the current matchup), or a grid
    const cols = Math.min(2, items.length);
    const cw = 720, ch = 460, gap = 50;
    const ox = (DESIGN.w - (cols * cw + (cols - 1) * gap)) / 2;
    for (let i = 0; i < Math.min(items.length, 2); i++) {
      const card = await this._fakeSite(items[i], cw, ch);
      card.x = ox + i * (cw + gap); card.y = 180;
      this.stage.addChild(card);
    }
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint("Vota la humillación más bestia desde el móvil.");
  }

  async _reveal(d) {
    this._clear();
    const items = (d.items || []).slice().sort((a, b) => (b.voteCount || 0) - (a.voteCount || 0));
    const top = items[0];
    const t = fitHeading("LA PEOR HUMILLACIÓN", { font: T.display, size: 56, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 4 }, DESIGN.w - 160);
    t.pivot.set(t.width / 2, 0); t.x = DESIGN.w / 2; t.y = 150; this.stage.addChild(t);
    if (top) {
      const card = await this._fakeSite(top, 820, 480);
      card.x = (DESIGN.w - 820) / 2; card.y = 240; this.stage.addChild(card);
      this.ctx.particles?.burst(DESIGN.w / 2, 300, 120, T.b);
      const votes = label(`${top.voteCount || 0} votos · ${top.author || ""}`, { size: 36, fill: NEUTRAL.ink, font: T.display });
      votes.x = (DESIGN.w - votes.width) / 2; votes.y = DESIGN.h - 80; this.stage.addChild(votes);
    }
    this._hint("");
  }

  // build a fake-website card for a twisted item
  async _fakeSite(item, w, h) {
    const c = new Container();
    const plat = PLAT[item.template] || PLAT.review;
    const card = stickerCard(w, h, { fill: NEUTRAL.paper, radius: 18, outlineW: 5 });
    c.addChild(card);
    // browser chrome bar
    const bar = new Graphics();
    bar.roundRect(0, 0, w, 64, 18).fill({ color: hex(plat.color) });
    bar.rect(0, 40, w, 24).fill({ color: hex(plat.color) });
    card.addChild(bar);
    bar.circle(28, 32, 9).fill({ color: hex(NEUTRAL.paper), alpha: 0.8 });
    bar.circle(56, 32, 9).fill({ color: hex(NEUTRAL.paper), alpha: 0.5 });
    const site = label(plat.name, { size: 28, fill: NEUTRAL.cream, font: T.display });
    site.x = 84; site.y = 18; card.addChild(site);

    const body = new Container(); body.x = 30; body.y = 90; card.addChild(body);
    // photo template → load the real Pablo meme
    if (item.template === "photo" && item.photo) {
      const tex = await Assets.load(`/assets/survive_memes/${item.photo}`).catch(() => null);
      if (tex) {
        const sp = new Sprite(tex);
        const maxW = w - 60, maxH = h - 230;
        const sc = Math.min(maxW / tex.width, maxH / tex.height);
        sp.width = tex.width * sc; sp.height = tex.height * sc;
        sp.x = (w - 60 - sp.width) / 2; body.addChild(sp);
      }
    }
    // the twist text (the damaging caption) + attribution
    const cap = label("“" + (item.twistText || "") + "”", { size: 34, fill: NEUTRAL.ink, weight: "800" });
    cap.style.wordWrap = true; cap.style.wordWrapWidth = w - 60;
    cap.y = item.template === "photo" ? h - 200 : 0; body.addChild(cap);
    const attr = label("— atribuido a " + (item.author || "Pablo"), { size: 26, fill: "#9a6a3a" });
    attr.y = (item.template === "photo" ? h - 200 : 0) + cap.height + 14; body.addChild(attr);
    // the original innocent answer, small (so the room sees the out-of-context gag)
    const orig = label("(en realidad dijo: " + (item.originalAnswer || "") + ")", { size: 22, fill: "#b08a5a" });
    orig.style.wordWrap = true; orig.style.wordWrapWidth = w - 60; orig.y = attr.y + 36; body.addChild(orig);
    return c;
  }

  _hint(text) {
    if (this._hintTxt) { this._hintTxt.destroy(); this._hintTxt = null; }
    if (!text) return;
    this._hintTxt = label(text, { size: 28, fill: NEUTRAL.ink, weight: "800" });
    this._hintTxt.x = (DESIGN.w - this._hintTxt.width) / 2; this._hintTxt.y = DESIGN.h - 56;
    this.root.addChild(this._hintTxt);
  }

  onCue(cue, args) { if (cue === "voice") AudioManager.voice(args?.alias); else if (cue === "sfx") AudioManager.cue(args?.name); }
  onPhase() {}
  async exit() {
    if (this._cd) { this._cd.stop(); this._cd = null; } // kill any live collapse tween
    await super.exit();
  }
  update(dt) {
    this._t += dt;
    this.title.scale.set(1 + Math.sin(this._t * 1.4) * 0.012);
    this._cd?.update(dt);
  }
}
