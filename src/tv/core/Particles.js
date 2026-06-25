// Pooled confetti/puff emitter. Research decision: a plain Container of Sprites for
// ≤200 particles (NOT @pixi/particle-emitter, NOT the v8 ParticleContainer whose API
// changed). One-shot bursts, integrated on the app ticker (not GSAP). (§5.3)
import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { hex } from "../../shared/theme.js";

const POOL = 260; // a bit over CONFETTI_COUNT

// a tiny rounded-square white texture we tint per particle
let _tex = null;
function chipTexture(app) {
  if (_tex) return _tex;
  const g = new Graphics();
  g.roundRect(0, 0, 18, 12, 3).fill(0xffffff);
  _tex = app.renderer.generateTexture(g);
  return _tex;
}

export class Particles {
  constructor(app, layer) {
    this.app = app;
    this.box = new Container();
    layer.addChild(this.box);
    const tex = chipTexture(app);
    this.pool = [];
    for (let i = 0; i < POOL; i++) {
      const s = new Sprite(tex);
      s.anchor.set(0.5);
      s.visible = false;
      this.box.addChild(s);
      this.pool.push({ s, vx: 0, vy: 0, vr: 0, life: 0, max: 0 });
    }
    this._cursor = 0;
  }

  /** Fire `count` particles from (x,y) in theme colors. one-shot, explosive. */
  burst(x, y, count, colors) {
    const pal = Array.isArray(colors) ? colors : [colors];
    for (let i = 0; i < count; i++) {
      const p = this.pool[this._cursor];
      this._cursor = (this._cursor + 1) % this.pool.length;
      const ang = Math.random() * Math.PI * 2;
      const spd = 380 + Math.random() * 560;
      p.s.x = x; p.s.y = y;
      p.s.tint = hex(pal[i % pal.length]);
      p.s.rotation = Math.random() * Math.PI;
      p.s.scale.set(0.7 + Math.random() * 0.8);
      p.s.alpha = 1;
      p.s.visible = true;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd - 220; // bias upward
      p.vr = (Math.random() * 2 - 1) * 8;
      p.max = 1.1 + Math.random() * 0.7;
      p.life = p.max;
    }
  }

  update(dt) {
    const G = 1200; // gravity px/s^2
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; continue; }
      p.vy += G * dt;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      p.s.rotation += p.vr * dt;
      p.s.alpha = Math.min(1, p.life / 0.5);
    }
  }
}
