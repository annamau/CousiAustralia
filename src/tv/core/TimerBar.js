// Countdown bar — GSAP-tweened width (frame-rate independent), alarm color in the
// last seconds, urgency pulse. (§5.4) Flat sticker style, no glow.
import { Container, Graphics } from "pixi.js";
import { Tweens } from "./tween.js";
import { hex, NEUTRAL } from "../../shared/theme.js";

export class TimerBar {
  constructor(w, h, { fill = "#e0a52e", alarm = "#c0532b" } = {}) {
    this.w = w; this.h = h; this.fill = fill; this.alarm = alarm;
    this.root = new Container();
    const track = new Graphics();
    track.roundRect(0, 0, w, h, h / 2).fill({ color: hex(NEUTRAL.ink), alpha: 0.35 }).stroke({ color: hex(NEUTRAL.ink), width: 3 });
    this.bar = new Graphics();
    this.root.addChild(track, this.bar);
    this._draw(1);
    this._tl = null;
  }

  _draw(frac, color = this.fill) {
    this.bar.clear();
    const bw = Math.max(this.h, this.w * frac);
    this.bar.roundRect(0, 0, bw, this.h, this.h / 2).fill({ color: hex(color) });
  }

  /** Animate from full → empty over `seconds`. Calls onDone at the end. */
  start(seconds, onDone) {
    this.stop();
    this._tw = Tweens.to({ f: 1 }, { f: 0 }, {
      duration: seconds, ease: "linear",
      onUpdate: (e) => {
        const f = 1 - e;
        const alarm = f <= 10 / seconds;
        this._draw(f, alarm ? this.alarm : this.fill);
      },
      onComplete: onDone,
    });
    return this._tw;
  }

  stop() { if (this._tw) { this._tw.kill(); this._tw = null; } }
  destroy() { this.stop(); this.root.destroy({ children: true }); }
}
