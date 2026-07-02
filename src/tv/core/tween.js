// Tiny tween engine on the Pixi ticker (GSAP's rAF ticker is frozen in this bundle,
// and updateRoot pumping doesn't update tweens — so we own this). Covers what the
// beats need: property tweens, easing, delays, sequencing via promises, onUpdate.
//
// Pump from the app ticker: TweenEngine.update(dtSeconds).

const EASE = {
  linear: (t) => t,
  "power2.out": (t) => 1 - Math.pow(1 - t, 2),
  "power2.in": (t) => t * t,
  "power2.inOut": (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  "power3.out": (t) => 1 - Math.pow(1 - t, 3),
  "expo.out": (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  "expo.in": (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)),
  // back.out with default overshoot ~1.7
  "back.out": (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  "back.out(2)": (t) => { const c1 = 2, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  "bounce.out": (t) => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
  "elastic.out": (t) => {
    const c4 = (2 * Math.PI) / 3;
    return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
};

const active = new Set();

class Tween {
  constructor(target, props, { duration = 0.3, ease = "linear", delay = 0, onUpdate, onComplete } = {}) {
    this.target = target;
    this.duration = Math.max(0.0001, duration);
    this.ease = EASE[ease] || EASE.linear;
    this.delay = delay;
    this.onUpdate = onUpdate;
    this.onComplete = onComplete;
    this.ignorePause = false;
    this.t = -delay;
    this._from = null; // captured on first tick (so chained tweens read current value)
    this._props = props;
    this._done = false;
    this._promise = new Promise((res) => { this._resolve = res; });
    active.add(this);
  }
  _capture() {
    this._from = {};
    for (const k in this._props) this._from[k] = getPath(this.target, k);
  }
  tick(dt) {
    // A destroyed Pixi DisplayObject nulls its internal render state, so a tween
    // still writing to it (e.g. a scene's untracked fire-and-forget enter-flourish
    // tween racing a defensive overlay teardown — see SurviveScene/FibbageScene
    // _clearEntryOverlays) throws on the next setPath and previously poisoned the
    // WHOLE update() loop for every OTHER active tween that frame (one bad target
    // silently froze all animation project-wide until a hard page reload). Kill
    // just this tween instead — same outcome as calling .kill() on it directly.
    // Two shapes: tweening a Container/Text/Graphics directly (has .destroyed), or
    // tweening one of its sub-properties like .scale/.pivot (a Pixi ObservablePoint,
    // which has no .destroyed of its own but tracks its owner via ._observer).
    if (!this.target || this.target.destroyed || this.target._observer?.destroyed) { this.kill(); return; }
    this.t += dt;
    if (this.t < 0) return;
    if (this._from === null) this._capture();
    const k = Math.min(1, this.t / this.duration);
    const e = this.ease(k);
    for (const key in this._props) {
      setPath(this.target, key, this._from[key] + (this._props[key] - this._from[key]) * e);
    }
    if (this.onUpdate) this.onUpdate(e, k);
    if (k >= 1 && !this._done) {
      this._done = true;
      active.delete(this);
      if (this.onComplete) this.onComplete();
      this._resolve();
    }
  }
  then(fn) { return this._promise.then(fn); }
  kill() { this._done = true; active.delete(this); this._resolve(); }
}

function getPath(o, path) {
  if (!path.includes(".")) return o[path];
  return path.split(".").reduce((a, k) => a?.[k], o);
}
function setPath(o, path, v) {
  if (o == null) return; // target went away mid-tween — no-op (tick() also guards this)
  if (!path.includes(".")) { o[path] = v; return; }
  const parts = path.split("."); const last = parts.pop();
  const obj = parts.reduce((a, k) => a?.[k], o);
  if (obj) obj[last] = v;
}

export const Tweens = {
  to(target, props, opts = {}) {
    const tw = new Tween(target, props, opts);
    tw.ignorePause = !!opts.ignorePause;
    return tw;
  },
  // a pure delay that resolves after `sec`
  delay(sec, opts = {}) {
    const tw = new Tween({}, {}, { duration: sec, ...opts });
    tw.ignorePause = !!opts.ignorePause;
    return tw;
  },
  setPaused(paused) { this._paused = !!paused; },
  isPaused() { return !!this._paused; },
  update(dt) {
    for (const t of [...active]) {
      if (this._paused && !t.ignorePause) continue;
      t.tick(dt);
    }
  },
  killAll() { for (const t of [...active]) t.kill(); },
};
