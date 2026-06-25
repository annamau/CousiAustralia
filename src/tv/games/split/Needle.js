// The Split the Room vote-split needle — a gauge that swings elastically to the
// SÍ/NO split. The drama is the swing. (TV_ENGINE_SPEC §5.5)
// target_deg = lerp(-60, 60, noPct/100): -60° = all SÍ (left), +60° = all NO (right),
// 0° = perfect 50/50.
import { Container, Graphics } from "pixi.js";
import { Tweens } from "../../core/tween.js";
import { theme, hex, NEUTRAL } from "../../../shared/theme.js";
import { heading, label } from "../../core/ui.js";

const T = theme("split_the_room");

export class Needle extends Container {
  constructor(w = 900) {
    super();
    this.w = w;
    const r = w / 2;
    this.r = r;

    // gauge arc background (flat half-disc, thick outline)
    const face = new Graphics();
    face.moveTo(-r, 0).arc(0, 0, r, Math.PI, 0).lineTo(r, 0).closePath()
      .fill({ color: hex(T.surface) }).stroke({ color: hex(NEUTRAL.ink), width: 6 });
    // SÍ (left) / NO (right) zones tinted lightly
    face.moveTo(-r + 6, 0).arc(0, 0, r - 6, Math.PI, Math.PI * 1.5).lineTo(0, 0).closePath().fill({ color: hex(T.a), alpha: 0.25 });
    face.moveTo(0, 0).arc(0, 0, r - 6, Math.PI * 1.5, 0).lineTo(r - 6, 0).closePath().fill({ color: hex(T.b), alpha: 0.25 });
    this.addChild(face);

    // SÍ / NO end labels
    const si = heading("SÍ", { font: "Fredoka", size: 56, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 3 });
    si.x = -r + 20; si.y = -70; this.addChild(si);
    const no = heading("NO", { font: "Fredoka", size: 56, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 3 });
    no.x = r - 110; no.y = -70; this.addChild(no);

    // the needle (a thick triangle from the pivot)
    this.needle = new Graphics();
    this.needle.moveTo(0, 14).lineTo(-16, 0).lineTo(0, -(r - 40)).lineTo(16, 0).closePath()
      .fill({ color: hex(T.c) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    this.needle.rotation = 0;
    this.addChild(this.needle);
    // pivot hub
    const hub = new Graphics();
    hub.circle(0, 0, 26).fill({ color: hex(NEUTRAL.ink) }).stroke({ color: hex(T.c), width: 5 });
    this.addChild(hub);

    // % readouts
    this.siPctTxt = label("", { size: 48, fill: T.a, font: "Fredoka" });
    this.siPctTxt.anchor.set(0.5); this.siPctTxt.x = -r + 80; this.siPctTxt.y = 60; this.addChild(this.siPctTxt);
    this.noPctTxt = label("", { size: 48, fill: T.b, font: "Fredoka" });
    this.noPctTxt.anchor.set(0.5); this.noPctTxt.x = r - 80; this.noPctTxt.y = 60; this.addChild(this.noPctTxt);
  }

  /** Swing to the split (elastic). noPct 0..100. Returns a promise resolving when settled. */
  swingTo(siPct, noPct) {
    const targetRad = (lerp(-60, 60, noPct / 100)) * Math.PI / 180;
    this.siPctTxt.text = ""; this.noPctTxt.text = "";
    // count the % up alongside the swing
    Tweens.to({ v: 0 }, { v: noPct }, {
      duration: 1.1, ease: "power2.out",
      onUpdate: (e) => { const np = Math.round(noPct * e); this.noPctTxt.text = np + "%"; this.siPctTxt.text = (100 - np) + "%"; },
    });
    return Tweens.to(this.needle, { rotation: targetRad }, { duration: 1.1, ease: "elastic.out" }).then();
  }

  jitter(amp) { this.needle.rotation = (Math.random() * 2 - 1) * amp * Math.PI / 180; }
}

function lerp(a, b, t) { return a + (b - a) * t; }
