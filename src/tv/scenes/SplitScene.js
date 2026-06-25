// Split the Room TV scene — Twilight-Zone-ish sci-fi world (Fredoka, indigo/teal/amber).
// fill → vote → reveal(the needle swing). Consumes S2C.TV {state:...}.
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label } from "../core/ui.js";
import { titleSting, drumroll } from "../beats/index.js";
import { enterSequence } from "../beats/enterReveals.js";
import { Needle } from "../games/split/Needle.js";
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
    this._bg();
    this.title = heading("SPLIT THE ROOM", { font: "Fredoka", size: 84, fill: T.a, shadow: T.b, shadowOffset: 5 });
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

  _clear() { this.stage.removeChildren().forEach((c) => c.destroy()); }

  _dilemmaCard(text, sub) {
    const w = 1500, h = 280;
    const card = stickerCard(w, h, { fill: T.surface, radius: 26, outlineW: 6 });
    card.x = (DESIGN.w - w) / 2; card.y = 190;
    if (sub) { const s = label(sub, { size: 28, fill: T.c, font: "Fredoka" }); s.x = 40; s.y = 26; card.addChild(s); }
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
    this._hint("Un Pablo rellena el hueco. El resto votaréis SÍ o NO.");
  }

  _vote(d) {
    this._clear();
    this.stage.addChild(this._dilemmaCard(d.dilemma || "", "VOTAD: ¿SÍ o NO?"));
    const prog = label(`Votando…  ${d.count || 0}/${d.total || 0}`, { size: 38, fill: NEUTRAL.cream });
    prog.x = (DESIGN.w - prog.width) / 2; prog.y = 540;
    this.stage.addChild(prog);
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
      const banner = heading("¡SUPER SPLIT!", { font: "Fredoka", size: 88, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 5 });
      banner.pivot.set(banner.width / 2, 0); banner.x = DESIGN.w / 2; banner.y = 560;
      this.stage.addChild(banner);
    }
    const pts = label(`${d.author?.name || "Autor"}: +${d.points || 0}`, { size: 44, fill: NEUTRAL.cream, font: "Fredoka" });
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
  update(dt) { this._t += dt; this.title.scale.set(1 + Math.sin(this._t * 1.4) * 0.015); }
}
