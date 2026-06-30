// Quixort TV scene (COUS-ORDEN) — hacker-terminal world (Bungee, slate/lime/brick).
// sort → reveal. Consumes S2C.TV {state:...}. The reveal shows the correct order
// dropping in with a terminal/glitch flavor + per-player scores.
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label } from "../core/ui.js";
import { titleSting, drumroll } from "../beats/index.js";
import { enterSequence } from "../beats/enterReveals.js";
import { Tweens } from "../core/tween.js";
import { makeCountdown } from "../core/Countdown.js";
import { AudioManager } from "../audio/AudioManager.js";
import { CUE } from "../../shared/protocol.js";

const T = theme("quixort");

export class QuixortScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "quixort";
    this._t = 0;
    this._cd = null; // active countdown (timed sub-states own it)
    this._themeDisplay = T.display; // P4 E2E reads this via __despedida.currentFont()
    this._bg();
    this.title = heading("COUS-ORDEN", { font: T.display, size: 76, fill: T.a, shadow: T.b, shadowOffset: 5 });
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 40;
    this.root.addChild(this.title);
    this.stage = new Container(); this.root.addChild(this.stage);
  }

  async enter() {
    AudioManager.music("quixort");
    // open-the-box morph → terminal-boot reveal, non-blocking alongside the sting
    this.track(enterSequence("quixort", { root: this.root, ctx: this.ctx, theme: T }));
    this.track(titleSting({ logo: this.title, particles: this.ctx.particles, accent: T.a }));
  }

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    // terminal scanlines (flat horizontal bars, low alpha)
    for (let y = 0; y < DESIGN.h; y += 6) g.rect(0, y, DESIGN.w, 2).fill({ color: hex(T.a), alpha: 0.04 });
    this.root.addChild(g);
  }

  _clear() {
    if (this._cd) { this._cd.stop(); this._cd = null; } // kill its tweens before destroy
    this.stage.removeChildren().forEach((c) => c.destroy());
  }

  // Spawn the per-game countdown for a timed sub-state (bottom-right).
  _spawnCd(seconds) {
    this._cd = makeCountdown("quixort", { seconds: Number.isFinite(seconds) ? seconds : 12, size: 190 });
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

  _header(title, prompt, axis, practice) {
    const w = 1500, h = 200;
    const card = stickerCard(w, h, { fill: T.surface, radius: 20, outlineW: 6 });
    card.x = (DESIGN.w - w) / 2; card.y = 150;
    const tl = label("> " + (title || ""), { size: 38, fill: T.a, font: "Space Mono" });
    tl.x = 36; tl.y = 24; card.addChild(tl);
    const p = label(prompt || "", { size: 30, fill: NEUTRAL.cream, weight: "800" });
    p.style.wordWrap = true; p.style.wordWrapWidth = w - 72; p.x = 36; p.y = 78; card.addChild(p);
    const ax = label("ORDEN: " + (axis || ""), { size: 26, fill: T.b, font: "Space Mono" });
    ax.x = 36; ax.y = h - 44; card.addChild(ax);
    if (practice) { const pr = label("PRÁCTICA", { size: 26, fill: T.c, font: "Bungee" }); pr.x = w - 200; pr.y = 24; card.addChild(pr); }
    return card;
  }

  onTV(d) {
    if (!d || !d.state) return;
    if (d.state === "sort") this._sort(d);
    else if (d.state === "reveal") this._reveal(d);
  }

  _sort(d) {
    this._clear();
    this.stage.addChild(this._header(d.title, d.prompt, d.axis, d.practice));
    // show the (shuffled) blocks as terminal rows + progress
    const blocks = d.blocks || [];
    const bw = 1300, bh = 64, gap = 12;
    const ox = (DESIGN.w - bw) / 2, oy = 400;
    blocks.forEach((b, i) => {
      const row = new Graphics();
      row.roundRect(0, 0, bw, bh, 12).fill({ color: hex(T.surface) }).stroke({ color: hex(T.c), width: 3 });
      const c = new Container(); c.x = ox; c.y = oy + i * (bh + gap); c.addChild(row);
      const lbl = label(b.label, { size: 30, fill: NEUTRAL.cream, font: "Space Mono", weight: "400" });
      lbl.x = 24; lbl.y = (bh - lbl.height) / 2; c.addChild(lbl);
      this.stage.addChild(c);
    });
    const prog = label(`Ordenando…  ${d.count || 0}/${d.total || 0}`, { size: 36, fill: T.a, font: "Space Mono" });
    prog.x = (DESIGN.w - prog.width) / 2; prog.y = oy + blocks.length * (bh + gap) + 20;
    this.stage.addChild(prog);
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint(d.practice ? "Ronda de práctica: arrastrad los bloques. No puntúa." : "Arrastrad los bloques al orden correcto. Hay UNA verdad.");
  }

  async _reveal(d) {
    this._clear();
    const header = this._header(d.title, "EL ORDEN CORRECTO:", "", d.practice);
    this.stage.addChild(header);
    AudioManager.cue(CUE.GLITCH_STAB);
    // drumroll jitters the HEADER card (not the title — the title sting owns the title)
    await drumroll({ target: header, duration: 1.6 }).then();

    const correct = d.correctOrder || [];
    const bw = 1300, bh = 60, gap = 10, ox = (DESIGN.w - bw) / 2, oy = 380;
    // drop each correct row in sequence (terminal "printing" feel)
    for (let i = 0; i < correct.length; i++) {
      const b = correct[i];
      const c = new Container(); c.x = ox; c.y = oy + i * (bh + gap);
      const row = new Graphics();
      row.roundRect(0, 0, bw, bh, 12).fill({ color: hex(T.a) }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
      c.addChild(row);
      const num = label(String(i + 1), { size: 30, fill: NEUTRAL.ink, font: "Bungee" });
      num.x = 22; num.y = (bh - num.height) / 2; c.addChild(num);
      const lbl = label(b.label, { size: 30, fill: NEUTRAL.ink, weight: "800" });
      lbl.x = 80; lbl.y = (bh - lbl.height) / 2; c.addChild(lbl);
      c.alpha = 0; this.stage.addChild(c);
      Tweens.to(c, { alpha: 1 }, { duration: 0.18, delay: i * 0.12 });
    }
    AudioManager.cue(CUE.CORRECT_DING);

    // per-player scores (if scored)
    if (!d.practice && Array.isArray(d.perScore) && d.perScore.length) {
      const best = [...d.perScore].sort((a, b) => b.points - a.points)[0];
      const line = label(`${best.name}: +${best.points}${best.perfect ? "  ¡PERFECTO!" : ""}`, { size: 40, fill: T.a, font: "Space Mono" });
      line.x = (DESIGN.w - line.width) / 2; line.y = DESIGN.h - 90;
      this.stage.addChild(line);
      if (best.perfect) { this.ctx.particles?.burst(DESIGN.w / 2, DESIGN.h - 90, 120, T.a); AudioManager.cue(CUE.WIN_FANFARE); }
    }
    this._hint("");
  }

  _hint(text) {
    if (this._hintTxt) { this._hintTxt.destroy(); this._hintTxt = null; }
    if (!text) return;
    this._hintTxt = label(text, { size: 28, fill: NEUTRAL.cream2, weight: "400" });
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
    this.title.scale.set(1 + Math.sin(this._t * 1.4) * 0.015);
    this._cd?.update(dt);
  }
}
