// Animated, recolored dino sprite for the TV (Pixi). Loads the 576×24 sheet, builds
// per-frame textures (24×24), plays an animation, applies a tint. Pumped by the
// scene's update(dt). (ArksDigital dino, CC-BY.)
import { Assets, Texture, Rectangle, Sprite, Container } from "pixi.js";
import { DINO_ANIM, DINO_FRAME, DINO_FRAMES } from "../../shared/characters.js";
import { hex } from "../../shared/theme.js";

const baseCache = new Map(); // sheet -> Promise<Texture[]> (24 frame textures)

async function frameTextures(sheet) {
  if (baseCache.has(sheet)) return baseCache.get(sheet);
  const p = (async () => {
    const tex = await Assets.load(`/assets/characters/dino_${sheet}.png`);
    tex.source.scaleMode = "nearest"; // crisp pixels
    const frames = [];
    for (let i = 0; i < DINO_FRAMES; i++) {
      frames.push(new Texture({ source: tex.source, frame: new Rectangle(i * DINO_FRAME, 0, DINO_FRAME, DINO_FRAME) }));
    }
    return frames;
  })();
  baseCache.set(sheet, p);
  return p;
}

export class DinoSprite extends Container {
  /** @param {string} sheet doux|mort|tard|vita  @param {string} tint hex  @param {number} scale px-per-pixel */
  constructor(sheet, tint = "#ffffff", scale = 4, anim = "idle") {
    super();
    this.sprite = new Sprite();
    this.sprite.anchor.set(0.5, 1); // feet at origin
    this.sprite.scale.set(scale);
    if (tint && tint.toLowerCase() !== "#ffffff") this.sprite.tint = hex(tint);
    this.addChild(this.sprite);
    this._frames = null;
    this._anim = DINO_ANIM[anim] || DINO_ANIM.idle;
    this._i = 0; this._t = 0; this._fps = 8;
    frameTextures(sheet).then((fr) => { this._frames = fr; this.sprite.texture = fr[this._anim[0]]; });
  }
  /** Switch animation. By default it loops. Pass {once, onComplete} to play the
   *  clip a single time through and then fire onComplete (the scene uses this to
   *  return the dino to idle and ACK the emote to the server). */
  setAnim(name, { once = false, onComplete = null } = {}) {
    this._anim = DINO_ANIM[name] || DINO_ANIM.idle;
    this._i = 0; this._t = 0;
    this._once = once;
    this._onComplete = onComplete;
    if (this._frames) this.sprite.texture = this._frames[this._anim[0]];
  }
  update(dt) {
    if (!this._frames) return;
    this._t += dt;
    if (this._t >= 1 / this._fps) {
      this._t = 0;
      const next = this._i + 1;
      if (next >= this._anim.length) {
        // reached the end of the clip
        if (this._once) {
          // one-shot: hold the last frame, fire onComplete exactly once
          const cb = this._onComplete;
          this._once = false; this._onComplete = null;
          if (cb) cb();
          return;
        }
        this._i = 0; // loop
      } else {
        this._i = next;
      }
      this.sprite.texture = this._frames[this._anim[this._i]];
    }
  }
}
