// Couso persona avatar for the TV (Pixi). The art-first replacement for DinoSprite:
// instead of slicing a recolored sprite-sheet, it shows a transparent persona PNG
//   /assets/characters/couso/{sprite}.png        (idle)
//   /assets/characters/couso/{sprite}_{state}.png (talk|celebrate|hurt — OPTIONAL)
// and switches texture by STATE (not by per-frame animation — these are stills; the
// motion is the code-tween spawn in PlayerCharacter.playSpawn).
//
// Crucially it renders a colored PLACEHOLDER (rounded block + persona initial) until
// the real PNG is dropped in, so the character system is fully playable before the
// Higgsfield sprites exist. It mirrors DinoSprite's surface (constructor / setAnim /
// update) so PlayerCharacter treats the two interchangeably.
import { Assets, Sprite, Container, Graphics, Text, TextStyle } from "pixi.js";
import { hex, NEUTRAL } from "../../shared/theme.js";

// Target on-screen height for a Couso — big enough to read the art clearly across a room.
const COUSO_H = 200;

// Map full game ids → the short per-game style token used in the variant filename
// (matches docs/prompts/PER_GAME_CHARACTER_STYLES.md: {sprite}__{token}.png). Games not
// listed use their id verbatim.
const GAME_VARIANT_TOKEN = { split_the_room: "split", survive_the_internet: "survive" };

const texCache = new Map(); // url -> Promise<Texture|null> (null = absent/failed)

function loadTex(url) {
  if (texCache.has(url)) return texCache.get(url);
  const p = Assets.load(url)
    .then((tex) => {
      if (tex?.source) tex.source.scaleMode = "linear"; // smooth vector art (not pixel)
      return tex;
    })
    .catch(() => null); // missing PNG → null → placeholder stays
  texCache.set(url, p);
  return p;
}

export class CousoSprite extends Container {
  /**
   * @param {string} sprite persona sprite id (the {sprite} in the PNG path)
   * @param {string} color  persona accent color (placeholder fill + tint hint)
   * @param {number} height target px height on screen
   * @param {string} initial 1–2 chars drawn on the placeholder
   */
  constructor(sprite, color = "#888888", height = COUSO_H, initial = "?", variant = null) {
    super();
    this._sprite = sprite;
    this._color = color;
    this._height = height;
    // optional per-game style id → tries {sprite}__{token}.png first (token via the map)
    this._variant = variant ? (GAME_VARIANT_TOKEN[variant] || variant) : null;
    this._state = "idle";
    this._hasArt = false;

    // The image sprite (empty until/unless a PNG loads), feet at origin.
    this.img = new Sprite();
    this.img.anchor.set(0.5, 1);
    this.img.visible = false;
    this.addChild(this.img);

    // The placeholder shown while there's no art for the idle state.
    this._placeholder = this._buildPlaceholder(color, height, initial);
    this.addChild(this._placeholder);

    this._loadState("idle");
  }

  _buildPlaceholder(color, height, initial) {
    const w = Math.round(height * 0.72);
    const c = new Container();
    const g = new Graphics();
    // a rounded "standee" block, feet at y=0 (so it aligns with the dino baseline)
    g.roundRect(-w / 2, -height, w, height, 18)
      .fill({ color: hex(color) })
      .stroke({ color: hex(NEUTRAL.ink), width: 5 });
    // a lighter head band so it reads as a little character, not just a box
    g.roundRect(-w / 2, -height, w, Math.round(height * 0.34), 18).fill({ color: hex("#ffffff"), alpha: 0.16 });
    c.addChild(g);
    const t = new Text({
      text: initial,
      style: new TextStyle({ fontFamily: "Lilita One, sans-serif", fontSize: Math.round(height * 0.4), fill: hex(NEUTRAL.cream), fontWeight: "800" }),
    });
    t.anchor.set(0.5);
    t.y = -height * 0.52;
    c.addChild(t);
    return c;
  }

  // Resolve the PNG for a state and show it. Lookup order, first hit wins:
  //   1. per-game variant:  {sprite}__{variant}{_state}.png   (only if a variant is set)
  //   2. base:              {sprite}{_state}.png
  //   3. (state≠idle) fall back to the idle texture; else the placeholder stays.
  // The double-underscore `__{variant}` namespace never collides with `_{state}`.
  _loadState(state) {
    const suffix = state === "idle" ? "" : `_${state}`;
    const base = `/assets/characters/couso/${this._sprite}`;
    const candidates = [];
    if (this._variant) candidates.push(`${base}__${this._variant}${suffix}.png`);
    candidates.push(`${base}${suffix}.png`);

    const tryNext = (i) => {
      if (i >= candidates.length) {
        // nothing for this state → fall back to idle if we have base/variant art
        if (state !== "idle" && this._hasArt) this._loadState("idle");
        return;
      }
      loadTex(candidates[i]).then((tex) => {
        if (this._state !== state) return; // state changed while loading — ignore
        if (tex) {
          this.img.texture = tex;
          this.img.scale.set(this._height / (tex.height || this._height));
          this.img.visible = true;
          this._placeholder.visible = false;
          if (state === "idle") this._hasArt = true;
        } else {
          tryNext(i + 1); // this candidate is absent → try the next (variant → base)
        }
      });
    };
    tryNext(0);
  }

  /** State switch (idle|talk|celebrate|hurt). Mirrors DinoSprite.setAnim's signature so
   *  PlayerCharacter.playEmote works unchanged: these are stills, so a one-shot `once`
   *  emote just swaps the texture and immediately fires onComplete (the scene ACKs). */
  setAnim(name, { once = false, onComplete = null } = {}) {
    // map dino anim names → persona expression states
    const STATE = { idle: "idle", move: "talk", kick: "celebrate", hurt: "hurt", crouch: "idle" };
    const state = STATE[name] || "idle";
    if (state !== this._state) {
      this._state = state;
      this._loadState(state);
    }
    if (once && onComplete) onComplete(); // stills can't "play through" — ACK now
  }

  // No per-frame animation to pump (stills). Present so the card's update(dt) is safe.
  update(/* dt */) {}
}
