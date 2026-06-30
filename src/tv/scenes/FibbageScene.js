// Fibbage TV scene (playable) — 70s lounge world, consumes S2C.TV {state:...} payloads
// and runs Beats. write → vote → reveal. (TV_ENGINE_SPEC §10.3 + the server contract.)
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label } from "../core/ui.js";
import { titleSting, answerReveal } from "../beats/index.js";
import { enterSequence } from "../beats/enterReveals.js";
import { makeCountdown } from "../core/Countdown.js";
import { AudioManager } from "../audio/AudioManager.js";
import { CUE } from "../../shared/protocol.js";

const T = theme("fibbage");

export class FibbageScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "fibbage";
    this._t = 0;
    this._cd = null; // active countdown (timed sub-states own it)
    this._themeDisplay = T.display; // P4 E2E reads this via __despedida.currentFont()
    this._bg();
    this.title = heading("FIBBAGE", { font: T.display, size: 96, fill: T.a, shadow: T.b, shadowOffset: 6 });
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 40;
    this.root.addChild(this.title);

    this.stage = new Container(); // swappable sub-state content
    this.root.addChild(this.stage);
  }

  async enter() {
    AudioManager.music("fibbage");
    // open-the-box morph → spotlight/curtain reveal, non-blocking alongside the sting
    this.track(enterSequence("fibbage", { root: this.root, ctx: this.ctx, theme: T }));
    this.track(titleSting({ logo: this.title, particles: this.ctx.particles, accent: T.a }));
  }

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    const cx = DESIGN.w / 2, cy = 200;
    for (let i = 0; i < 24; i++) {
      const a0 = (i / 24) * Math.PI * 2, a1 = ((i + 0.5) / 24) * Math.PI * 2, R = 1600;
      g.moveTo(cx, cy).lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R)
        .lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R)
        .fill({ color: hex(i % 2 ? T.b : T.a), alpha: 0.09 });
    }
    this.root.addChild(g);
  }

  _clearStage() {
    if (this._cd) { this._cd.stop(); this._cd = null; } // kill its tweens before destroy
    this.stage.removeChildren().forEach((c) => c.destroy());
  }

  // Spawn the per-game countdown for a timed sub-state (bottom-right).
  _spawnCd(seconds) {
    this._cd = makeCountdown("fibbage", { seconds: Number.isFinite(seconds) ? seconds : 12, size: 190 });
    this._cd.x = DESIGN.w - 230; this._cd.y = DESIGN.h - 200;
    this.stage.addChild(this._cd);
  }

  // Re-sync on every timed payload: prefer the skew-proof absolute deadline; fall
  // back to seconds. Collapse (early-close pop) when everyone has submitted.
  _syncCd(d) {
    if (!this._cd) return;
    if (Number.isFinite(d.deadlineTs)) this._cd.setDeadline(d.deadlineTs);
    else if (Number.isFinite(d.seconds)) this._cd.setRemaining(d.seconds);
    if (Number.isFinite(d.count) && Number.isFinite(d.total) && d.total > 0 && d.count >= d.total) {
      this._cd.collapse();
    }
  }

  _questionCard(text, sublabel) {
    const qw = 1480, qh = 280;
    const card = stickerCard(qw, qh, { fill: T.c, radius: 26, outlineW: 6 });
    card.x = (DESIGN.w - qw) / 2; card.y = 200;
    if (sublabel) {
      const sl = label(sublabel, { size: 28, fill: T.b, font: T.display });
      sl.x = 40; sl.y = 26; card.addChild(sl);
    }
    const q = label(text, { size: 50, fill: NEUTRAL.ink, weight: "800" });
    q.style.wordWrap = true; q.style.wordWrapWidth = qw - 80; q.style.lineHeight = 62;
    q.x = 40; q.y = sublabel ? 78 : 50; card.addChild(q);
    return card;
  }

  onTV(data) {
    if (!data || !data.state) return;
    if (data.state === "write") this._renderWrite(data);
    else if (data.state === "vote") this._renderVote(data);
    else if (data.state === "reveal") this._renderReveal(data);
  }

  _renderWrite(d) {
    this._clearStage();
    this.stage.addChild(this._questionCard(d.prompt || d.promptShort || "", "INVENTA UNA MENTIRA"));
    // progress: how many have submitted
    const prog = label(`Escribiendo mentiras…  ${d.count || 0}/${d.total || 0}`, { size: 40, fill: NEUTRAL.cream });
    prog.x = (DESIGN.w - prog.width) / 2; prog.y = 560;
    this.stage.addChild(prog);
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint("Mienten desde el móvil. Cuela tu trola entre las demás.");
  }

  _renderVote(d) {
    this._clearStage();
    this.stage.addChild(this._questionCard(d.question || "", "¿CUÁL ES LA VERDAD?"));
    const opts = d.options || [];
    const ow = 700, oh = 110, gapX = 40, gapY = 26;
    const cols = 2;
    const ox = (DESIGN.w - (ow * cols + gapX * (cols - 1))) / 2;
    const oy = 540;
    this._optCards = {};
    opts.forEach((o, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const card = stickerCard(ow, oh, { fill: T.surface, radius: 16, outlineW: 5 });
      card.x = ox + col * (ow + gapX); card.y = oy + row * (oh + gapY);
      const at = label(o.label, { size: 36, fill: NEUTRAL.cream, weight: "800" });
      at.style.wordWrap = true; at.style.wordWrapWidth = ow - 50; at.x = 28; at.y = (oh - Math.min(at.height, oh)) / 2;
      card.addChild(at);
      this.stage.addChild(card);
      this._optCards[o.id] = card;
    });
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint("Vota la VERDADERA desde el móvil. Cae en una mentira y bebes.");
  }

  async _renderReveal(d) {
    this._clearStage();
    const reveals = d.reveals || [];
    const title = heading("LA VERDAD…", { font: T.display, size: 64, fill: T.a, shadow: T.b, shadowOffset: 5 });
    title.pivot.set(title.width / 2, 0); title.x = DESIGN.w / 2; title.y = 210;
    this.stage.addChild(title);

    // a single reveal card we animate the truth into (Beat C)
    const cw = 1100, ch = 200;
    const card = stickerCard(cw, ch, { fill: T.a, radius: 22, outlineW: 6 });
    card.x = (DESIGN.w - cw) / 2; card.y = 330;
    this.stage.addChild(card);
    const ans = label("", { size: 56, fill: NEUTRAL.ink, weight: "800" });
    ans.anchor.set(0.5, 0);
    card.addChild(ans);
    const attribution = label("", { size: 34, fill: NEUTRAL.ink, font: T.display });
    attribution.x = 40; attribution.y = ch - 56; card.addChild(attribution);

    const truth = reveals.find((r) => r.isTrue) || reveals[0] || { label: "—", voters: [] };
    // the beat jitters/slams `ans`; with anchor 0.5 it stays centered as text changes
    ans._baseX = cw / 2; ans._baseY = 50;
    ans.x = ans._baseX; ans.y = ans._baseY;

    await answerReveal({
      label: ans,
      setText: () => { ans.text = truth.label; },
      attribution,
      particles: this.ctx.particles,
      accent: T.a,
      roastHit: (truth.voterCount || 0) > 0,
    });
    const voters = (truth.voters || []).join(", ");
    attribution.text = voters ? `La votaron: ${voters}` : "No la votó nadie. A beber.";

    if (d.winner) {
      AudioManager.cue(CUE.WIN_FANFARE);
      const w = label(`Mejor trola: ${d.winner}`, { size: 44, fill: NEUTRAL.cream, font: T.display });
      w.x = (DESIGN.w - w.width) / 2; w.y = 600;
      this.stage.addChild(w);
    }
    this._hint("");
  }

  _hint(text) {
    if (this._hintTxt) { this._hintTxt.destroy(); this._hintTxt = null; }
    if (!text) return;
    this._hintTxt = label(text, { size: 30, fill: NEUTRAL.cream2, weight: "400" });
    this._hintTxt.x = (DESIGN.w - this._hintTxt.width) / 2; this._hintTxt.y = DESIGN.h - 80;
    this.root.addChild(this._hintTxt);
  }

  onCue(cue, args) {
    if (cue === "voice") AudioManager.voice(args?.alias);
    else if (cue === "sfx") AudioManager.cue(args?.name);
    else if (cue === "reveal") { /* handled by onTV reveal */ }
  }

  onPhase() {}

  async exit() {
    if (this._cd) { this._cd.stop(); this._cd = null; } // kill any live collapse tween
    await super.exit();
  }

  update(dt) {
    this._t += dt;
    this.title.scale.set(1 + Math.sin(this._t * 1.5) * 0.015);
    this._cd?.update(dt);
  }
}
