// SceneManager — holds the current scene, runs the wipe transition on cross-game
// swaps, routes server messages to the active scene. (TV_ENGINE_SPEC §2.2, §10)
import { Transition } from "./Transition.js";

export class SceneManager {
  constructor(ctx) {
    this.ctx = ctx; // { world, app, particles, audio }
    this.registry = new Map(); // key -> () => Scene
    this.current = null;
    this.transition = new Transition(ctx.app);
    this._busy = false;
  }

  register(key, factory) { this.registry.set(key, factory); }

  async goTo(key, data, { transition = false } = {}) {
    // queue the latest target if a swap is in flight (don't drop it)
    if (this._busy) { this._pending = { key, data, transition }; return; }
    const factory = this.registry.get(key);
    if (!factory) { console.warn("no scene:", key); return; }
    this._busy = true;
    try {
      if (transition) await this.transition.wipeIn();
      if (this.current) await this.current.exit();
      const scene = factory(this.ctx);
      scene.key = key;
      this.ctx.world.addChild(scene.root);
      this.current = scene;
      await scene.enter(data);
      if (transition) await this.transition.wipeOut();
    } catch (e) {
      console.error("goTo failed:", key, e);
      this.transition.layer.alpha = 0; // never leave the screen covered
    } finally {
      this._busy = false;
      // apply any target that arrived mid-swap
      if (this._pending) { const p = this._pending; this._pending = null; this.goTo(p.key, p.data, { transition: p.transition }); }
      else { this.onSettled?.(this.current?.key); } // scene settled: let main replay cached TV
    }
  }

  update(dt) { this.current?.update?.(dt); }
  onPhase(state) { this.current?.onPhase?.(state); }
  onTV(data) { this.current?.onTV?.(data); }
  onCue(cue, args) { this.current?.onCue?.(cue, args); }
}
