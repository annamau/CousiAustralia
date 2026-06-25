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
  setAnim(name) { this._anim = DINO_ANIM[name] || DINO_ANIM.idle; this._i = 0; }
  update(dt) {
    if (!this._frames) return;
    this._t += dt;
    if (this._t >= 1 / this._fps) {
      this._t = 0;
      this._i = (this._i + 1) % this._anim.length;
      this.sprite.texture = this._frames[this._anim[this._i]];
    }
  }
}
