// One player in the game-lobby roster: their chosen Pablo-dino (DinoSprite), a name
// label under its feet, and — for the VIP (isPablo) — a small gold crown floating
// above. Built once per player and DIFFED in place by GameLobbyScene (we never tear
// the whole roster down, so dino animations keep running). The dino is recreated only
// when the player's character actually changes; the crown toggles without a rebuild.
import { Container, Graphics } from "pixi.js";
import { DinoSprite } from "./DinoSprite.js";
import { label } from "./ui.js";
import { NEUTRAL, hex } from "../../shared/theme.js";

const DINO_SCALE = 5; // 24px sprite × 5 = 120px tall dino — readable across a room

export class PlayerCharacter extends Container {
  /** @param {object} p roster player {id,name,character,sheet,tint,isPablo,connected,color} */
  constructor(p) {
    super();
    this.playerId = p.id;
    this._dino = null;
    this._crown = null;
    this._sheet = null;
    this._tint = null;
    this._isPablo = false;
    this._emoting = false;

    // a base "ground" the dino stands on (its feet anchor at y=0)
    this._dinoSlot = new Container();
    this.addChild(this._dinoSlot);

    // name label, centered under the feet
    this._name = label("", { size: 26, fill: NEUTRAL.cream, weight: "800" });
    this._name.anchor?.set?.(0.5, 0); // Text supports anchor in Pixi 8
    this.addChild(this._name);

    this.apply(p);
  }

  /** Diff this card to a fresh roster entry. Rebuilds the dino ONLY on a real
   *  character/sheet/tint change; toggles the crown and updates the name cheaply. */
  apply(p) {
    // name (+ dim when disconnected)
    this._name.text = p.name || "";
    this._name.y = 18; // just below the feet (y=0)
    this.alpha = p.connected === false ? 0.45 : 1;

    // character → dino. Unpicked players (no character yet) show a neutral "?" dino.
    const sheet = p.sheet || null;
    const tint = p.character ? `#${(p.tint || "ffffff").replace(/^#/, "")}` : null;
    // build on the FIRST apply (so the "?" placeholder appears even with sheet=null),
    // then only rebuild on a real character/sheet/tint change.
    if (!this._dino || sheet !== this._sheet || tint !== this._tint) {
      this._sheet = sheet; this._tint = tint;
      this._buildDino(sheet, tint, !!p.character);
    }

    // VIP crown (gold, above the dino's head). Toggle only — no rebuild.
    if (!!p.isPablo !== this._isPablo) {
      this._isPablo = !!p.isPablo;
      if (this._isPablo) this._addCrown(); else this._removeCrown();
    }
  }

  _buildDino(sheet, tint, picked) {
    if (this._dino) { this._dino.destroy({ children: true }); this._dino = null; }
    if (picked && sheet) {
      this._dino = new DinoSprite(sheet, tint || "#ffffff", DINO_SCALE, "idle");
    } else {
      // placeholder: a neutral grey dino (doux desaturated) + a "?" badge so the
      // slot reads as "joined but hasn't picked yet" rather than empty.
      this._dino = new DinoSprite("doux", "#7d7d7d", DINO_SCALE, "idle");
      const q = label("?", { size: 40, fill: NEUTRAL.cream, weight: "800", font: "Lilita One" });
      q.anchor?.set?.(0.5, 1);
      q.y = -56; // above the head
      this._dino.addChild(q);
    }
    this._dinoSlot.addChild(this._dino);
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
    c.y = -132; // sits above a 120px-tall dino's head
    this._crown = c;
    this.addChild(c);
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

  update(dt) {
    this._dino?.update(dt);
    // gentle crown bob
    if (this._crown) this._crown.y = -132 + Math.sin((this._t = (this._t || 0) + dt) * 3) * 3;
  }
}
