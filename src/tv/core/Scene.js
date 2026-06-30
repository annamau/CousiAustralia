// Scene base — one root container, lifecycle, GSAP-tween tracking for clean exit.
// (TV_ENGINE_SPEC §2.1)
import { Container } from "pixi.js";

export class Scene {
  constructor(ctx) {
    this.ctx = ctx; // { world, app, particles, audio }
    this.key = "scene";
    this.root = new Container();
    this.root.sortableChildren = true;
    this._tls = [];
  }
  track(tl) { this._tls.push(tl); return tl; }
  async enter(/* data */) {}
  update(/* dt */) {}
  onPhase(/* state */) {}
  onTV(/* data */) {}
  onCue(/* cue, args */) {}
  // Called when the host opens/closes the Escape pause menu. Scenes with media
  // (a <video> trailer, the winner video) override this to pause/resume it so a
  // pause truly freezes EVERYTHING. Default: no-op.
  onPause(/* paused:boolean */) {}
  async exit() {
    this._tls.forEach((t) => { try { t.kill(); } catch {} });
    this._tls.length = 0;
    this.root.destroy({ children: true });
  }
}
