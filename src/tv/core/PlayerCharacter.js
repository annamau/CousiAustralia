// One player in the game-lobby roster: their chosen Couso persona (CousoSprite — or a
// recolored DinoSprite for the legacy/placeholder path), a name label under its feet,
// and — for the VIP (isPablo) — a small gold crown floating above. Built once per player
// and DIFFED in place by GameLobbyScene (we never tear the whole roster down, so avatar
// animations keep running). The avatar is recreated only when the player's character
// actually changes; the crown toggles without a rebuild.
//
// On first appearance a Couso plays its persona SPAWN animation (playSpawn) — a code-tween
// recipe (scale/position/rotation/alpha + squash) synced to a signature SFX cue. The motion
// is applied to inner layers (_slot offset + whole-card scale/alpha/rotation) so it never
// fights GameLobbyScene's home-position layout of card.x/card.y.
import { Container, Graphics } from "pixi.js";
import { DinoSprite } from "./DinoSprite.js";
import { CousoSprite } from "./CousoSprite.js";
import { characterById } from "../../shared/characters.js";
import { label } from "./ui.js";
import { Tweens } from "./tween.js";
import { AudioManager } from "../audio/AudioManager.js";
import { NEUTRAL, hex } from "../../shared/theme.js";

const DINO_SCALE = 5; // 24px sprite × 5 = 120px tall dino — readable across a room

export const PLAYER_CARD_LAYOUT = {
  w: 206,
  h: 312,
  r: 24,
  pad: 18,
  avatarH: 274,
  cellW: 260,
  cellH: 420,
};

const CROWN_Y = -PLAYER_CARD_LAYOUT.h + PLAYER_CARD_LAYOUT.pad - 6;

export class PlayerCharacter extends Container {
  /** @param {object} p roster player {id,name,character,characterName,sprite,sheet,tint,isPablo,connected,color}
   *  @param {string} [game] the game id of the current lobby → selects a per-game style sprite variant */
  constructor(p, game = null) {
    super();
    this.playerId = p.id;
    this._game = game || null;
    this._dino = null;
    this._crown = null;
    this._sheet = null;
    this._tint = null;
    this._sprite = null;       // persona sprite id (Couso path) — part of the diff key
    this._character = null;     // persona character id (for the speech-bubble anchor)
    this._isPablo = false;
    this._emoting = false;
    this._spawned = false;     // playSpawn runs at most once per card

    // Layout scenes can scale the whole visual card for sparse rosters without
    // touching the outer container's scale, which spawn animations own.
    this._content = new Container();
    this.addChild(this._content);

    // a backing "sticker card" panel sits BEHIND the avatar — it frames the character,
    // makes it pop, and hides the white background-removal fringe on the sprite edges.
    this._panel = new Container();
    this._content.addChild(this._panel);

    // the avatar lives in a slot we can offset/squash independently of the card's
    // home position (set by GameLobbyScene._layoutRoster on card.x/card.y).
    this._dinoSlot = new Container();
    this._content.addChild(this._dinoSlot);

    // name label, centered under the feet
    this._name = label("", { size: 30, fill: NEUTRAL.cream, weight: "800" });
    this._name.anchor?.set?.(0.5, 0); // Text supports anchor in Pixi 8
    this._content.addChild(this._name);

    this.apply(p);
  }

  /** Diff this card to a fresh roster entry. Rebuilds the avatar ONLY on a real
   *  character change (Couso sprite, or legacy sheet/tint); toggles the crown and
   *  updates the name cheaply. */
  apply(p) {
    // name (+ dim when disconnected)
    this._name.text = p.name || "";
    this._name.y = 32; // just below the card's bottom edge (feet at y=0, card pads below)
    this.alpha = p.connected === false ? 0.45 : 1;

    // character → avatar. Couso personas carry `sprite`; legacy/placeholder uses sheet/tint.
    const sprite = p.sprite || null;
    const sheet = p.sheet || null;
    const tint = p.character ? `#${(p.tint || "ffffff").replace(/^#/, "")}` : null;
    // build on the FIRST apply (so the "?" placeholder appears even with no character),
    // then only rebuild on a real character change.
    if (!this._dino || sprite !== this._sprite || sheet !== this._sheet || tint !== this._tint) {
      // a SWITCH (already had a character, now a different one) → replay the spawn anim
      const isSwitch = !!this._dino && !!this._character && p.character !== this._character;
      if (isSwitch) this._spawned = false;
      this._sprite = sprite; this._sheet = sheet; this._tint = tint;
      this._character = p.character || null;
      this._buildAvatar(p);
    } else {
      this._character = p.character || null;
    }

    // VIP crown (gold, above the head). Toggle only — no rebuild.
    if (!!p.isPablo !== this._isPablo) {
      this._isPablo = !!p.isPablo;
      if (this._isPablo) this._addCrown(); else this._removeCrown();
    }
  }

  _buildAvatar(p) {
    if (this._dino) { this._dino.destroy({ children: true }); this._dino = null; }
    const persona = p.character ? characterById(p.character) : null;
    // backing panel — persona accent for Cousos, neutral surface otherwise
    this._buildPanel(persona ? (persona.color || p.color) : "#6b6275");
    if (p.sprite && persona) {
      // Couso persona — art-first sprite (placeholder block until the PNG lands).
      // `this._game` (set by GameLobbyScene) selects a per-game style variant PNG when present.
      const initial = (persona.name || "?").replace(/^(el |la |the )/i, "").charAt(0).toUpperCase();
      this._dino = new CousoSprite(p.sprite, persona.color || p.color || "#888888", PLAYER_CARD_LAYOUT.avatarH, initial, this._game || null);
      this._dinoSlot.addChild(this._dino);
      this.playSpawn(p.character); // persona entrance + signature SFX (once per card)
      return;
    } else if (p.character && p.sheet) {
      // legacy dino path (kept for compatibility / non-Couso rosters)
      this._dino = new DinoSprite(p.sheet, this._tint || "#ffffff", DINO_SCALE, "idle");
    } else {
      // placeholder: a neutral grey dino + a "?" badge so the slot reads as
      // "joined but hasn't picked yet" rather than empty.
      this._dino = new DinoSprite("doux", "#7d7d7d", DINO_SCALE, "idle");
      const q = label("?", { size: 40, fill: NEUTRAL.cream, weight: "800", font: "Lilita One" });
      q.anchor?.set?.(0.5, 1);
      q.y = -56; // above the head
      this._dino.addChild(q);
    }
    this._dinoSlot.addChild(this._dino);
  }

  // The rounded "sticker card" behind the avatar. Feet sit at y=0, so the panel spans
  // from ~ -PANEL_H..+pad. Persona-accent border + soft dark fill so the white sprite
  // fringe disappears against it and the character reads as a framed game token.
  _buildPanel(accent) {
    this._panel.removeChildren().forEach((c) => c.destroy());
    const { w: W, h: H, r: R, pad } = PLAYER_CARD_LAYOUT; // pad = how far the card extends below the feet
    const g = new Graphics();
    // drop shadow
    g.roundRect(-W / 2 + 5, -H + pad + 6, W, H, R).fill({ color: hex(NEUTRAL.ink), alpha: 0.35 });
    // card body (warm dark surface so light sprites pop and edge-fringe vanishes)
    g.roundRect(-W / 2, -H + pad, W, H, R).fill({ color: hex("#2c2738") }).stroke({ color: hex(accent || "#6b6275"), width: 6 });
    // a soft accent glow band at the top (a "spotlight" feel)
    g.roundRect(-W / 2 + 8, -H + pad + 8, W - 16, 92, R - 8).fill({ color: hex(accent || "#6b6275"), alpha: 0.18 });
    // a flat "stage" ellipse near the feet
    g.ellipse(0, -3, W * 0.34, 16).fill({ color: hex(NEUTRAL.ink), alpha: 0.3 });
    this._panel.addChild(g);
  }

  _addCrown() {
    if (this._crown) return;
    const c = new Graphics();
    const gold = hex("#f2c14e"), goldDk = hex("#caa033"), ink = hex(NEUTRAL.ink);
    // simple 3-point crown band
    c.moveTo(-26, 4).lineTo(-26, -14).lineTo(-13, -2).lineTo(0, -20)
     .lineTo(13, -2).lineTo(26, -14).lineTo(26, 4).closePath()
     .fill({ color: gold }).stroke({ color: ink, width: 3 });
    c.rect(-26, 0, 52, 6).fill({ color: goldDk }).stroke({ color: ink, width: 3 });
    // gem dots
    c.circle(-13, -2, 2.5).fill({ color: hex("#e2654e") });
    c.circle(0, -16, 3).fill({ color: hex("#e2654e") });
    c.circle(13, -2, 2.5).fill({ color: hex("#e2654e") });
    c.y = CROWN_Y; // sits above the avatar's head (on the panel's top edge)
    this._crown = c;
    this._content.addChild(c);
  }

  _removeCrown() {
    if (this._crown) { this._crown.destroy(); this._crown = null; }
  }

  /** Play one emote clip once-through, then return to idle and call `done()` (the
   *  scene ACKs the server in that callback). Guards against overlap. */
  playEmote(name, done) {
    if (!this._dino || this._emoting) { done?.(); return; }
    this._emoting = true;
    this._dino.setAnim(name, {
      once: true,
      onComplete: () => {
        this._emoting = false;
        this._dino?.setAnim("idle");
        done?.();
      },
    });
  }

  // ── PERSONA SPAWN ANIMATIONS (Couso) ────────────────────────────────────────
  // Each recipe animates the inner _dinoSlot (position/rotation offset) and the whole
  // card (scale/alpha) — NEVER card.x/card.y, which GameLobbyScene owns for layout.
  // It fires the persona's signature SFX cue on the sfx bus (ducks bgm via the voice
  // bus only). Runs at most once per card. Recipes mirror the playbook §3.
  playSpawn(personaId) {
    if (this._spawned) return;
    this._spawned = true;
    const persona = characterById(personaId);
    if (!persona) { this._genericPop(); return; }

    // signature sound (real OGG if present, procedural fallback otherwise)
    if (persona.sound) AudioManager.cue(persona.sound);

    const slot = this._dinoSlot;
    const recipe = SPAWN_RECIPES[persona.spawn] || SPAWN_RECIPES._default;
    recipe(this, slot);
  }

  // a clean default entrance (also the fallback for unknown spawn keys)
  _genericPop() {
    this.alpha = 0; this.scale.set(0.6);
    this.track(Tweens.to(this, { alpha: 1 }, { duration: 0.2 }));
    this.track(Tweens.to(this.scale, { x: 1, y: 1 }, { duration: 0.45, ease: "back.out" }));
  }

  // track a tween so it dies with the scene's tracker if the card is torn down mid-flight
  track(t) { (this._tweens ||= []).push(t); return t; }

  setDisplayScale(scale = 1) {
    if (this._displayScale === scale) return;
    this._displayScale = scale;
    this._content.scale.set(scale);
  }

  speechAnchor() {
    const scale = this._displayScale || 1;
    return {
      x: this.x,
      y: this.y - (PLAYER_CARD_LAYOUT.h - PLAYER_CARD_LAYOUT.pad + 34) * scale,
    };
  }

  update(dt) {
    this._dino?.update(dt);
    // gentle crown bob
    if (this._crown) this._crown.y = CROWN_Y + Math.sin((this._t = (this._t || 0) + dt) * 3) * 3;
  }

  destroy(opts) {
    if (this._tweens) for (const t of this._tweens) t.kill?.();
    super.destroy(opts);
  }
}

// ── Spawn recipe table (keyed by persona.spawn) ──────────────────────────────
// Each takes (card, slot). card = the PlayerCharacter (scale/alpha/rotation safe to
// tween); slot = the avatar's inner Container (position/rotation offset, restored to 0).
// All durations tuned to land ~0.6–1.3s so 6–8 simultaneous spawns stay snappy.
const T = (target, props, opts, card) => card.track(Tweens.to(target, props, opts));

const SPAWN_RECIPES = {
  // Bebé — toddle-dash in from the left, squash on the brake, joy-hop.
  toddle_dash(card, slot) {
    card.alpha = 1; slot.x = -160;
    T(slot, { x: 0 }, { duration: 0.5, ease: "power3.out" }, card).then(() => {
      card.scale.set(1.15, 0.85); // squash on stop
      T(card.scale, { x: 1, y: 1 }, { duration: 0.35, ease: "bounce.out" }, card);
      T(slot, { y: -18 }, { duration: 0.18, ease: "power2.out" }, card)
        .then(() => T(slot, { y: 0 }, { duration: 0.22, ease: "bounce.out" }, card)); // joy-hop
    });
  },

  // Cazador — the sofa slides in from the right, tilt-settles, shoulder bob.
  sofa_slide(card, slot) {
    card.alpha = 1; slot.x = 180; card.rotation = 0.07;
    T(slot, { x: 0 }, { duration: 0.55, ease: "power2.out" }, card);
    T(card, { rotation: 0 }, { duration: 0.6, ease: "back.out" }, card).then(() => {
      T(slot, { y: -6 }, { duration: 0.18 }, card).then(() => T(slot, { y: 0 }, { duration: 0.2, ease: "power2.out" }, card));
    });
  },

  // Chainsaw — one black frame, slam-in 1.4→1, camera jitter, red flicker.
  door_kick(card, slot) {
    card.alpha = 0; card.scale.set(1.4);
    T(card, { alpha: 1 }, { duration: 0.08, delay: 0.08 }, card);
    T(card.scale, { x: 1, y: 1 }, { duration: 0.4, delay: 0.08, ease: "power3.out" }, card);
    // ±6px camera jitter on the slot for ~250ms
    let jt = 0; const jitter = Tweens.to({}, {}, {
      duration: 0.33, delay: 0.12,
      onUpdate: () => { jt += 1; slot.x = (jt % 2 ? 1 : -1) * (6 - jt * 0.3); },
      onComplete: () => { slot.x = 0; },
    });
    card.track(jitter);
    // red flicker ×2 — a horror-red wash over the avatar via a flickering overlay
    // (no filter render-pass; the perf-budget note prefers shapes over filters).
    const wash = new Graphics();
    wash.roundRect(-PLAYER_CARD_LAYOUT.w / 2 + 8, -PLAYER_CARD_LAYOUT.h + PLAYER_CARD_LAYOUT.pad + 8,
      PLAYER_CARD_LAYOUT.w - 16, PLAYER_CARD_LAYOUT.h - PLAYER_CARD_LAYOUT.pad - 8, PLAYER_CARD_LAYOUT.r - 8)
      .fill({ color: hex("#e21f1f") });
    wash.alpha = 0;
    slot.addChild(wash);
    card._spawnFx = wash;
    const flick = Tweens.to({}, {}, {
      duration: 0.5, delay: 0.14, ease: "linear",
      onUpdate: (e) => { wash.alpha = 0.5 * (1 - e) * (Math.sin(e * 22) > 0 ? 1 : 0.15); },
      onComplete: () => { wash.alpha = 0; wash.destroy(); card._spawnFx = null; },
    });
    card.track(flick);
  },

  // Viejoven — slow over-damped shuffle in, lazy yawn stretch, soft slump.
  shuffle_yawn(card, slot) {
    card.alpha = 0; slot.x = -90;
    T(card, { alpha: 1 }, { duration: 0.4 }, card);
    T(slot, { x: 0 }, { duration: 1.1, ease: "power2.out" }, card).then(() => {
      card.scale.set(1, 1);
      T(card.scale, { y: 1.12 }, { duration: 0.5, ease: "power2.inOut" }, card)
        .then(() => T(card.scale, { y: 1 }, { duration: 0.5, ease: "power2.inOut" }, card)); // yawn
      T(slot, { y: -8 }, { duration: 0.2 }, card).then(() => T(slot, { y: 0 }, { duration: 0.4, ease: "power2.out" }, card)); // slump
    });
  },

  // Judío — happy hop with a shoulder shrug on landing.
  dreidel_hop(card, slot) {
    card.alpha = 1; slot.y = 0; card.scale.set(0.9, 1.05);
    T(card.scale, { x: 1, y: 1 }, { duration: 0.3, ease: "back.out" }, card);
    T(slot, { y: -28 }, { duration: 0.26, ease: "power2.out" }, card)
      .then(() => T(slot, { y: 0 }, { duration: 0.3, ease: "bounce.out" }, card)
        .then(() => { // shoulder shrug
          T(card, { rotation: 0.05 }, { duration: 0.1 }, card).then(() => T(card, { rotation: 0 }, { duration: 0.12 }, card));
        }));
  },

  // Comunista — triumphant rise from below with a heroic scale overshoot.
  rise_fist(card, slot) {
    card.alpha = 0; slot.y = 90; card.scale.set(0.8);
    T(card, { alpha: 1 }, { duration: 0.25 }, card);
    T(slot, { y: 0 }, { duration: 0.5, ease: "back.out" }, card);
    T(card.scale, { x: 1.05, y: 1.05 }, { duration: 0.35, ease: "power2.out" }, card)
      .then(() => T(card.scale, { x: 1, y: 1 }, { duration: 0.2, ease: "power2.out" }, card));
  },

  // Acne Warrior — charge in with inertia, squash-brake, firm pose.
  sword_charge(card, slot) {
    card.alpha = 1; slot.x = -150; card.rotation = -0.12;
    T(slot, { x: 0 }, { duration: 0.42, ease: "power3.out" }, card).then(() => {
      card.scale.set(1.2, 0.85);
      T(card.scale, { x: 1, y: 1 }, { duration: 0.3, ease: "back.out" }, card);
    });
    T(card, { rotation: 0 }, { duration: 0.45, ease: "power2.out" }, card);
  },

  // Accidentado — fly in fast with wobble, violent squash bounces, settle.
  moto_crash(card, slot) {
    card.alpha = 1; slot.x = 220; card.rotation = 0.5;
    T(slot, { x: 0 }, { duration: 0.4, ease: "power3.in" }, card).then(() => {
      // 2 violent squash bounces then settle upright
      card.scale.set(1.35, 0.7);
      T(card.scale, { x: 0.85, y: 1.2 }, { duration: 0.16 }, card)
        .then(() => T(card.scale, { x: 1.1, y: 0.92 }, { duration: 0.14 }, card)
          .then(() => T(card.scale, { x: 1, y: 1 }, { duration: 0.2, ease: "bounce.out" }, card)));
    });
    T(card, { rotation: 0 }, { duration: 0.55, ease: "back.out" }, card);
  },

  // Mouso — slow dramatic fade + drop, elegant tilt.
  neon_drop(card, slot) {
    card.alpha = 0; slot.y = -30; card.rotation = 0;
    T(card, { alpha: 1 }, { duration: 0.4, ease: "power2.out" }, card);
    T(slot, { y: 0 }, { duration: 0.5, ease: "power2.out" }, card).then(() => {
      T(card, { rotation: -0.05 }, { duration: 0.3, ease: "power2.out" }, card); // moody tilt
    });
  },

  _default(card) { card._genericPop(); },
};
