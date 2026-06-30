// BrokenRoomScene — the mysterious broken-room start screen (P5).
// Shown FIRST when the TV boots. Reveals ZERO game info: a dark, abandoned back-room
// with a flickering fluorescent light and a single EMPEZAR button. Pressing START
// triggers a door-open animation (two panels ease apart + widening bloom) then hands
// off to the opening trailer (IntroScene).
//
// ENGINE RULES followed here:
//   - ALL animation via Tweens.to / Tweens.delay (never browser timer APIs).
//   - Every tween/delay is this.track(…) so Scene.exit() kills it cleanly.
//   - No <video> element is created; no video teardown needed.
//   - The Valve light-style flicker is driven by a tracked Tweens.to, not a timer.
//   - Math.sin in update() is fine (it's pumped by the Pixi ticker — not a timer).
//   - this.key = "broken_room" (matches the BROKEN_ROOM_KEY constant in main.js).

import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { hex, NEUTRAL } from "../../shared/theme.js";
import { Tweens } from "../core/tween.js";
import { ResumePromptOverlay } from "./ResumePromptScene.js";

// ── Valve-style broken-fluorescent flicker string ────────────────────────────
// Each char maps: 'a'→0.0 … 'm'→1.0 … 'z'→2.0 (alphabet position / 12).
// This particular string is the canonical "broken fluorescent" sequence from the
// Valve Source SDK light-flicker tables, parsed at ~10 chars/sec (100ms/char).
const FLICKER_STR = "mmamammmmammamamaaamammma";
const FLICKER_CHAR_DUR = 0.1; // seconds per character

// ── Geometry ─────────────────────────────────────────────────────────────────
const W = DESIGN.w;
const H = DESIGN.h;

// Room colors — deliberately drab and ominous
const C = {
  roomBg:    "#0d0b12",   // near-black
  floorLine: "#1a1724",   // faint floor divide
  wallBack:  "#110e1a",   // back wall (slightly lighter than void)
  doorFrame: "#1e1929",   // door frame suggestion
  doorPanel: "#16121f",   // the door panels (darker than wall)
  doorGlow:  "#dde8ff",   // cold fluorescent light behind the door
  coneBase:  "#bbd0ff",   // spotlight cone at floor level
  coneTop:   "#cce0ff",   // spotlight origin
  btnFill:   "#f7f0e2",   // button surface (the ONE bright element)
  btnBorder: "#1c1a26",   // ink border
  btnText:   "#1c1a26",   // button label
  btnShadow: "#3a2b4d",   // offset shadow under the button
  hintText:  "#9a8faa",   // tiny "o pulsa ESPACIO" hint under the button
};

// Door geometry (centered horizontally, fills most of height)
const DOOR_W = 300;        // each panel width
const DOOR_H = 520;
const DOOR_GAP = 12;       // initial gap between panels (seam)
const DOOR_CX  = W / 2;
const DOOR_TOP = H * 0.18;
const DOOR_BOT = DOOR_TOP + DOOR_H;

// Bloom light rect behind the door (revealed as panels part)
const BLOOM_W = DOOR_W * 2 + DOOR_GAP;  // matches closed door width
const BLOOM_H = DOOR_H;

// Light cone (spotlight on floor)
const CONE_CX = W / 2;
const CONE_TY = DOOR_TOP + 40;  // cone apex: just inside the door top
const CONE_BY = H * 0.78;       // cone base on the floor
const CONE_BW = 260;            // half-width at floor

// START button
const BTN_W = 340;
const BTN_H = 90;
const BTN_X = (W - BTN_W) / 2;
const BTN_Y = H * 0.80;

// ── Helpers ───────────────────────────────────────────────────────────────────
function valveLevel(ch) {
  // 'a'=97 → 0.0, 'm'=109 → 1.0, 'z'=122 → ~2.08 (clamp to 1.6 for alpha)
  return (ch.charCodeAt(0) - 97) / 12;
}

// ── Scene ─────────────────────────────────────────────────────────────────────
export class BrokenRoomScene extends Scene {
  /** @param {object} ctx  @param {() => void} onStart  called when door-open ends */
  constructor(ctx, onStart) {
    super(ctx);
    this.key = "broken_room";
    this._onStart = typeof onStart === "function" ? onStart : () => {};
    this._started = false;     // one-shot guard for _startDoor
    this._t = 0;               // update() clock for subtle bobbing
    this._bulbY = 0;           // bulb sway offset (driven by update sin)
    this._lightObj = null;     // { alpha } proxy used by the flicker tween
    this._lightGraphics = null;

    // Build the room in layer order (back → front)
    this._buildRoom();
    this._buildLightCone();
    this._buildDoor();
    this._buildStartButton();
    this._buildHint();

    // Kick off the flicker loop
    this._startFlicker();

    // Animate the scene in: fade from black over ~0.6s
    const overlay = new Graphics();
    overlay.rect(0, 0, W, H).fill({ color: hex("#000000") });
    this.root.addChild(overlay);
    this.track(Tweens.to(overlay, { alpha: 0 }, { duration: 0.6, ease: "power2.out" }));

    // SPACE or Enter → trigger the door opening
    this._onKey = (e) => {
      if (e.code === "Space" || e.key === " " || e.key === "Enter") {
        e.preventDefault?.();
        this._startDoor();
      }
    };
    window.addEventListener("keydown", this._onKey);
  }

  async enter() {}

  /**
   * P4: called by main.js onWelcome when the server sends a WELCOME with resumable info.
   * If the snapshot is resumable AND this scene is still the active one (not yet started),
   * show the resume prompt overlay. The overlay sends HOST.RESUME_NIGHT or HOST.FRESH_NIGHT
   * and then self-destructs; the BrokenRoomScene continues unmodified.
   *
   * @param {{ resumable?: boolean, playerCount?: number, leader?: string|null, savedAt?: string|null }} snap
   */
  onWelcome(snap) {
    if (!snap || !snap.resumable) return;
    if (this._started) return; // door already opening — too late for the prompt
    if (this._resumeOverlay) return; // already shown
    if (!this.ctx.send) return; // send not wired yet (should not happen, but guard)
    this._resumeOverlay = new ResumePromptOverlay(
      this,
      {
        playerCount: snap.playerCount || 0,
        leader: snap.leader || null,
        savedAt: snap.savedAt || null,
      },
      this.ctx.send
    );
  }

  // ── Room background ─────────────────────────────────────────────────────────
  _buildRoom() {
    const g = new Graphics();

    // Sky-void top band
    g.rect(0, 0, W, H).fill({ color: hex(C.roomBg) });

    // Back wall (slightly lighter — textural separation from void)
    g.rect(0, H * 0.14, W, H * 0.68).fill({ color: hex(C.wallBack) });

    // Floor (a faint horizontal darker stripe)
    g.rect(0, H * 0.78, W, H * 0.22).fill({ color: hex(C.floorLine) });

    // Very faint baseboard line
    g.moveTo(0, H * 0.78).lineTo(W, H * 0.78)
      .stroke({ color: hex("#2a2438"), width: 2, alpha: 0.4 });

    // Two faint wall cracks for grime / abandoned texture
    // Left crack
    g.moveTo(W * 0.18, H * 0.22).lineTo(W * 0.195, H * 0.38).lineTo(W * 0.185, H * 0.46)
      .stroke({ color: hex("#090710"), width: 1.5, alpha: 0.55 });
    // Right crack
    g.moveTo(W * 0.79, H * 0.30).lineTo(W * 0.775, H * 0.45).lineTo(W * 0.785, H * 0.56)
      .stroke({ color: hex("#090710"), width: 1.5, alpha: 0.55 });

    // Door frame (painted rectangle cut into the wall)
    const FT = DOOR_TOP - 14;
    const FB = DOOR_BOT + 8;
    const FL = DOOR_CX - DOOR_W - DOOR_GAP / 2 - 18;
    const FR = DOOR_CX + DOOR_W + DOOR_GAP / 2 + 18;
    g.rect(FL, FT, FR - FL, FB - FT).fill({ color: hex(C.doorFrame) });
    // Frame inner recess line
    g.rect(FL + 6, FT + 6, FR - FL - 12, FB - FT - 6).fill({ color: hex(C.wallBack) });

    this.root.addChild(g);
  }

  // ── Light cone (the spotlight puddle on the floor) ──────────────────────────
  _buildLightCone() {
    const g = new Graphics();
    // Cone: a triangle from the bulb apex to the floor
    g.moveTo(CONE_CX, CONE_TY)
      .lineTo(CONE_CX - CONE_BW, CONE_BY)
      .lineTo(CONE_CX + CONE_BW, CONE_BY)
      .closePath()
      .fill({ color: hex(C.coneBase), alpha: 0.12 });

    // Floor ellipse (brightest at center)
    g.ellipse(CONE_CX, CONE_BY, CONE_BW * 0.85, 30)
      .fill({ color: hex(C.coneBase), alpha: 0.22 });

    this._lightGraphics = g;
    this.root.addChild(g);

    // Proxy object: the flicker tween writes to .alpha, update() applies it.
    this._lightObj = { alpha: 1 };
  }

  // ── The door (two panels + bloom rect) ─────────────────────────────────────
  _buildDoor() {
    // The bloom light sits BEHIND the panels — add it first
    const bloom = new Graphics();
    bloom.rect(
      DOOR_CX - BLOOM_W / 2, DOOR_TOP,
      BLOOM_W, BLOOM_H
    ).fill({ color: hex(C.doorGlow) });
    bloom.alpha = 0; // starts invisible (revealed by the door-open)
    this._bloom = bloom;
    this.root.addChild(bloom);

    // Left panel
    const leftPanel = new Graphics();
    leftPanel.rect(0, 0, DOOR_W, DOOR_H).fill({ color: hex(C.doorPanel) });
    leftPanel.x = DOOR_CX - DOOR_W - DOOR_GAP / 2;
    leftPanel.y = DOOR_TOP;
    this._leftPanel = leftPanel;
    this.root.addChild(leftPanel);

    // Right panel
    const rightPanel = new Graphics();
    rightPanel.rect(0, 0, DOOR_W, DOOR_H).fill({ color: hex(C.doorPanel) });
    rightPanel.x = DOOR_CX + DOOR_GAP / 2;
    rightPanel.y = DOOR_TOP;
    this._rightPanel = rightPanel;
    this.root.addChild(rightPanel);

    // Door detail: door panels have a faint inner-panel rectangle (architectural)
    const detailL = new Graphics();
    detailL.rect(16, 16, DOOR_W - 32, DOOR_H - 32)
      .stroke({ color: hex("#2a1f3a"), width: 3, alpha: 0.5 });
    detailL.rect(16, 16, DOOR_W - 32, (DOOR_H - 48) / 2)
      .stroke({ color: hex("#2a1f3a"), width: 2, alpha: 0.3 });
    leftPanel.addChild(detailL);

    const detailR = new Graphics();
    detailR.rect(16, 16, DOOR_W - 32, DOOR_H - 32)
      .stroke({ color: hex("#2a1f3a"), width: 3, alpha: 0.5 });
    detailR.rect(16, 16, DOOR_W - 32, (DOOR_H - 48) / 2)
      .stroke({ color: hex("#2a1f3a"), width: 2, alpha: 0.3 });
    rightPanel.addChild(detailR);

    // Doorknob on left panel (right side, middle height)
    const knobL = new Graphics();
    knobL.circle(DOOR_W - 28, DOOR_H * 0.52, 9).fill({ color: hex("#3a2f52") });
    knobL.circle(DOOR_W - 28, DOOR_H * 0.52, 7).stroke({ color: hex("#221a36"), width: 2 });
    leftPanel.addChild(knobL);

    // Doorknob on right panel (left side, middle height)
    const knobR = new Graphics();
    knobR.circle(24, DOOR_H * 0.52, 9).fill({ color: hex("#3a2f52") });
    knobR.circle(24, DOOR_H * 0.52, 7).stroke({ color: hex("#221a36"), width: 2 });
    rightPanel.addChild(knobR);
  }

  // ── START button ───────────────────────────────────────────────────────────
  _buildStartButton() {
    const c = new Container();

    // Shadow under the button (offset sticker-style)
    const shadow = new Graphics();
    shadow.roundRect(8, 8, BTN_W, BTN_H, 14).fill({ color: hex(C.btnShadow), alpha: 0.7 });
    c.addChild(shadow);

    // Button surface
    const face = new Graphics();
    face.roundRect(0, 0, BTN_W, BTN_H, 14)
      .fill({ color: hex(C.btnFill) })
      .stroke({ color: hex(C.btnBorder), width: 5 });
    c.addChild(face);

    // Label
    const label = new Text({
      text: "EMPEZAR",
      style: new TextStyle({
        fontFamily: "Lilita One, sans-serif",
        fontSize: 48,
        fontWeight: "400",
        fill: hex(C.btnText),
        letterSpacing: 2,
      }),
    });
    label.anchor.set(0.5, 0.5);
    label.x = BTN_W / 2;
    label.y = BTN_H / 2 + 2;
    c.addChild(label);

    c.x = BTN_X;
    c.y = BTN_Y;
    c.alpha = 0;
    c.cursor = "pointer";
    c.eventMode = "static";
    c.on("pointertap", () => this._startDoor());

    this._btnContainer = c;
    this.root.addChild(c);

    // Fade the button in after a short pause
    this.track(Tweens.to(c, { alpha: 1 }, { duration: 0.7, delay: 0.5, ease: "power2.out" }));
  }

  // ── "o pulsa ESPACIO" hint beneath the button ──────────────────────────────
  _buildHint() {
    const hint = new Text({
      text: "o pulsa ESPACIO",
      style: new TextStyle({
        fontFamily: "Nunito",
        fontSize: 26,
        fontWeight: "800",
        fill: hex(C.hintText),
      }),
    });
    hint.anchor.set(0.5, 0);
    hint.x = W / 2;
    hint.y = BTN_Y + BTN_H + 18;
    hint.alpha = 0;
    this._hint = hint;
    this.root.addChild(hint);
    this.track(Tweens.to(hint, { alpha: 1 }, { duration: 0.7, delay: 0.8, ease: "power2.out" }));
  }

  // ── Valve-style broken-fluorescent flicker (Tweens-only, looped) ───────────
  // Drives this._lightObj.alpha from the FLICKER_STR lookup, SNAPPED (no interpolation).
  // One tracked Tweens.to per loop iteration; onComplete re-queues the next iteration.
  _startFlicker() {
    const str = FLICKER_STR;
    const totalDur = str.length * FLICKER_CHAR_DUR;
    const obj = this._lightObj;

    const loop = () => {
      const tw = Tweens.to(
        { i: 0 }, { i: str.length },
        {
          duration: totalDur,
          ease: "linear",
          onUpdate: (e) => {
            // SNAP: pick the character at the current time index
            const idx = Math.min(str.length - 1, Math.floor(e * str.length));
            obj.alpha = Math.min(1.6, Math.max(0, valveLevel(str[idx])));
          },
          onComplete: () => {
            // Re-queue the loop only if we haven't been killed (scene still active)
            if (!this._started) {
              this.track(loop());
            }
          },
        }
      );
      return tw;
    };

    this.track(loop());
  }

  // ── update(dt) — subtle ambient motion, safe to use sin() here ─────────────
  update(dt) {
    this._t += dt;

    // Apply flicker to the light cone graphics
    if (this._lightGraphics && this._lightObj) {
      this._lightGraphics.alpha = this._lightObj.alpha * 0.28 + 0.04; // keep a dim baseline
    }

    // Subtle hint pulse (same pattern as IntroScene's skip hint)
    if (this._hint && this._hint.alpha > 0.5) {
      this._hint.alpha = 0.5 + Math.sin(this._t * 1.8) * 0.25;
    }
  }

  // ── Door-open + bloom reveal → call onStart ─────────────────────────────────
  _startDoor() {
    if (this._started) return; // one-shot guard
    this._started = true;

    // Stop the flicker loop (no new re-queues; currently tracked ones killed by exit)
    // The button and hint fade out as the door opens
    this.track(Tweens.to(this._btnContainer, { alpha: 0 }, { duration: 0.25, ease: "power2.in" }));
    this.track(Tweens.to(this._hint, { alpha: 0 }, { duration: 0.2, ease: "power2.in" }));

    // Bloom behind the door fades in immediately as the panels part
    this.track(Tweens.to(this._bloom, { alpha: 1 }, { duration: 0.55, ease: "power2.out" }));

    // Distance each panel travels to fully open (travel off-edge, but 400px reads well)
    const PANEL_TRAVEL = 420;
    const DOOR_DURATION = 0.80;

    // Left panel slides left
    this.track(Tweens.to(
      this._leftPanel,
      { x: this._leftPanel.x - PANEL_TRAVEL },
      { duration: DOOR_DURATION, ease: "expo.out" }
    ));

    // Right panel slides right
    this.track(Tweens.to(
      this._rightPanel,
      { x: this._rightPanel.x + PANEL_TRAVEL },
      { duration: DOOR_DURATION, ease: "expo.out" }
    ));

    // Full white flash overlaid on the whole scene at the end of the door open
    const flash = new Graphics();
    flash.rect(0, 0, W, H).fill({ color: 0xffffff });
    flash.alpha = 0;
    this.root.addChild(flash);

    // Flash ramps up starting at ~0.65s (door is mostly open), peaks at 1.0, held briefly
    this.track(
      Tweens.to(flash, { alpha: 1 }, { duration: 0.35, delay: 0.62, ease: "power2.in" })
    );

    // Safety net: call onStart after 1.3s even if something stalls
    this.track(Tweens.delay(1.3).then(() => this._onStart()));
  }

  // ── exit() — remove the keydown listener, then let super kill tweens + root ─
  async exit() {
    window.removeEventListener("keydown", this._onKey);
    // P4: clean up the resume prompt overlay if still alive.
    if (this._resumeOverlay) {
      this._resumeOverlay.destroy();
      this._resumeOverlay = null;
    }
    await super.exit();
  }
}
