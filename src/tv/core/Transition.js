// Black wipe ≥0.5s that fully covers the screen before a theme/scene swap. (§7.1)
// Driven by the Tweens engine (pumped by the Pixi ticker) — a bare requestAnimationFrame
// gets throttled when the tab is backgrounded, which would freeze the wipe.
import { Container, Graphics } from "pixi.js";
import { Tweens } from "./tween.js";
import { DESIGN } from "./App.js";
import { WIPE_SEC } from "../juice.config.js";
import { hex, NEUTRAL } from "../../shared/theme.js";
import { AudioManager } from "../audio/AudioManager.js";
import { CUE } from "../../shared/protocol.js";

export class Transition {
  constructor(app) {
    this.layer = new Container();
    this.layer.zIndex = 9999;
    const g = new Graphics();
    g.rect(-200, -200, DESIGN.w + 400, DESIGN.h + 400).fill(hex(NEUTRAL.ink));
    this.layer.addChild(g);
    this.layer.alpha = 0;
    this.layer.eventMode = "none";
    app.stage.addChild(this.layer);
  }
  wipeIn() {
    AudioManager.cue(CUE.WHOOSH);
    this.layer.alpha = 0;
    return Tweens.to(this.layer, { alpha: 1 }, { duration: WIPE_SEC, ease: "expo.in" }).then();
  }
  wipeOut() {
    this.layer.alpha = 1;
    return Tweens.to(this.layer, { alpha: 0 }, { duration: WIPE_SEC, ease: "expo.out" }).then();
  }
}
