// Portal — the 7s home-base interstitial between games. Warm, breathing wordmark.
// (TV_ENGINE_SPEC §7.4) Auto-advances server-side; the TV just shows the palate cleanser.
import { Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { heading, label } from "../core/ui.js";
import { AudioManager } from "../audio/AudioManager.js";

const T = theme("lobby");

export class PortalScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "portal";
    this._t = 0;
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    for (let i = 0; i < 40; i++) {
      const x = (i * 137.5) % DESIGN.w, y = ((i * 89) % (DESIGN.h - 80)) + 40, r = 6 + (i % 3) * 6;
      g.circle(x, y, r).fill({ color: hex([T.a, T.b, T.c][i % 3]), alpha: 0.1 });
    }
    this.root.addChild(g);

    this.wm = heading("The F.A.B.I.O of one Pablo", { font: "Lilita One", size: 76, fill: T.a, shadow: T.b, shadowOffset: 6 });
    this.wm.pivot.set(this.wm.width / 2, this.wm.height / 2);
    this.wm.x = DESIGN.w / 2; this.wm.y = DESIGN.h / 2;
    this.root.addChild(this.wm);

    const s = label("Siguiente ronda…", { size: 36, fill: NEUTRAL.cream2 });
    s.x = (DESIGN.w - s.width) / 2; s.y = DESIGN.h / 2 + 110;
    this.root.addChild(s);
  }

  async enter() { AudioManager.music("portal"); }
  update(dt) { this._t += dt; this.wm.scale.set(1 + Math.sin(this._t * 1.1) * 0.02); }
}
