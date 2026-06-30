// Split the Room TV scene — Twilight-Zone-ish sci-fi world (Oswald, indigo/teal/amber).
// fill → vote → reveal(the needle swing). Consumes S2C.TV {state:...}.
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label, fitHeading } from "../core/ui.js";
import { titleSting, drumroll } from "../beats/index.js";
import { enterSequence } from "../beats/enterReveals.js";
import { Needle } from "../games/split/Needle.js";
import { makeCountdown } from "../core/Countdown.js";
import { Shake } from "../core/Shake.js";
import { AudioManager } from "../audio/AudioManager.js";
import { CUE } from "../../shared/protocol.js";
import { SHAKE_TRAUMA_BIG } from "../juice.config.js";

const T = theme("split_the_room");

export class SplitScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "split_the_room";
    this._t = 0;
    this._cd = null; // active countdown (timed sub-states own it)
    this._themeDisplay = T.display; // P4 E2E reads this via __despedida.currentFont()
    this._bg();
    // Oswald is a condensed face (bundled at weight 700) — request 700 so it matches
    // the @font-face exactly, and fit the wide title so it never clips.
    this.title = fitHeading("SPLIT THE ROOM", { font: T.display, weight: "700", size: 84, fill: T.a, shadow: T.b, shadowOffset: 5 }, DESIGN.w - 160);
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 40;
    this.root.addChild(this.title);
    this.stage = new Container(); this.root.addChild(this.stage);
  }

  async enter() {
    AudioManager.music("split_the_room");
    // open-the-box morph → needle-swing-and-break reveal, non-blocking alongside the sting
    this.track(enterSequence("split_the_room", { root: this.root, ctx: this.ctx, theme: T }));
    this.track(titleSting({ logo: this.title, particles: this.ctx.particles, accent: T.a }));
  }

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    // faint starfield (flat dots, no glow)
    for (let i = 0; i < 90; i++) {
      const x = (i * 211) % DESIGN.w, y = (i * 137) % DESIGN.h, r = (i % 4) + 1;
      g.circle(x, y, r).fill({ color: hex(NEUTRAL.cream), alpha: 0.10 });
    }
    this.root.addChild(g);
  }

  _clear() {
    if (this._cd) { this._cd.stop(); this._cd = null; } // kill its tweens before destroy
    this.stage.removeChildren().forEach((c) => c.destroy());
  }

  // Spawn the per-game countdown for a timed sub-state (bottom-right).
  _spawnCd(seconds) {
    this._cd = makeCountdown("split_the_room", { seconds: Number.isFinite(seconds) ? seconds : 12, size: 190 });
    this._cd.x = DESIGN.w - 230; this._cd.y = DESIGN.h - 200;
    this.stage.addChild(this._cd);
  }

  // Re-sync on every timed payload: skew-proof deadline first, seconds fallback.
  // Collapse (early-close pop) when everyone has submitted — but only where a real
  // multi-submitter race exists (the `fill` state is one author with a static 1/1,
  // so it opts out via allowCollapse:false to avoid an instant pop).
  _syncCd(d, { allowCollapse = true } = {}) {
    if (!this._cd) return;
    if (Number.isFinite(d.deadlineTs)) this._cd.setDeadline(d.deadlineTs);
    else if (Number.isFinite(d.seconds)) this._cd.setRemaining(d.seconds);
    if (allowCollapse && Number.isFinite(d.count) && Number.isFinite(d.total) && d.total > 0 && d.count >= d.total) {
      this._cd.collapse();
    }
  }

  _dilemmaCard(text, sub) {
    const w = 1500, h = 280;
    const card = stickerCard(w, h, { fill: T.surface, radius: 26, outlineW: 6 });
    card.x = (DESIGN.w - w) / 2; card.y = 190;
    if (sub) { const s = label(sub, { size: 28, fill: T.c, font: T.display }); s.x = 40; s.y = 26; card.addChild(s); }
    const q = label(text, { size: 50, fill: NEUTRAL.cream, weight: "800" });
    q.style.wordWrap = true; q.style.wordWrapWidth = w - 80; q.style.lineHeight = 62;
    q.x = 40; q.y = sub ? 76 : 50; card.addChild(q);
    return card;
  }

  onTV(d) {
    if (!d || !d.state) return;
    if (d.state === "fill") this._fill(d);
    else if (d.state === "vote") this._vote(d);
    else if (d.state === "reveal") this._reveal(d);
  }

  _fill(d) {
    this._clear();
    const tmpl = (d.dilemmaTemplate || "").replace(/_{3,}|\{\{BLANK\}\}/g, "______");
    this.stage.addChild(this._dilemmaCard(tmpl, `${d.author?.name || "Alguien"} está completando el dilema…`));
    this._spawnCd(d.seconds);
    this._syncCd(d, { allowCollapse: false }); // single author 1/1 — never auto-pop
    this._hint("Un Pablo rellena el hueco. El resto votaréis SÍ o NO.");
  }

  _vote(d) {
    this._clear();
    this.stage.addChild(this._dilemmaCard(d.dilemma || "", "VOTAD: ¿SÍ o NO?"));
    const prog = label(`Votando…  ${d.count || 0}/${d.total || 0}`, { size: 38, fill: NEUTRAL.cream });
    prog.x = (DESIGN.w - prog.width) / 2; prog.y = 540;
    this.stage.addChild(prog);
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint("Cada voto cuenta. Quien quede en minoría, bebe.");
  }

  async _reveal(d) {
    this._clear();
    this.stage.addChild(this._dilemmaCard(d.dilemma || "", "EL VEREDICTO"));
    const needle = new Needle(900);
    needle.x = DESIGN.w / 2; needle.y = 760;
    this.stage.addChild(needle);
    this._needle = needle;

    // drumroll (jitter the needle) then swing
    await drumroll({ target: needle.needle, duration: 2.0 }).then();
    await needle.swingTo(d.siPct ?? 50, d.noPct ?? 50);

    if (d.superSplit) {
      this.ctx.particles?.burst(needle.x, needle.y - 120, 200, T.a);
      Shake.add(SHAKE_TRAUMA_BIG);
      AudioManager.cue(CUE.WIN_FANFARE);
      // Oswald condensed (weight 700): match the @font-face + fit so it never clips.
      const banner = fitHeading("¡SUPER SPLIT!", { font: T.display, weight: "700", size: 88, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 5 }, DESIGN.w - 200);
      banner.pivot.set(banner.width / 2, 0); banner.x = DESIGN.w / 2; banner.y = 560;
      this.stage.addChild(banner);
    }
    const pts = label(`${d.author?.name || "Autor"}: +${d.points || 0}`, { size: 44, fill: NEUTRAL.cream, font: T.display });
    pts.x = (DESIGN.w - pts.width) / 2; pts.y = DESIGN.h - 90;
    this.stage.addChild(pts);
    this._hint("");
  }

  _hint(text) {
    if (this._hintTxt) { this._hintTxt.destroy(); this._hintTxt = null; }
    if (!text) return;
    this._hintTxt = label(text, { size: 30, fill: NEUTRAL.cream2, weight: "400" });
    this._hintTxt.x = (DESIGN.w - this._hintTxt.width) / 2; this._hintTxt.y = DESIGN.h - 64;
    this.root.addChild(this._hintTxt);
  }

  onCue(cue, args) {
    if (cue === "voice") AudioManager.voice(args?.alias);
    else if (cue === "sfx") AudioManager.cue(args?.name);
  }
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
