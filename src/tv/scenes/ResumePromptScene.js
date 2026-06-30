// ResumePromptScene — P4 crash-recovery boot prompt.
// Shown as an OVERLAY on the BrokenRoomScene when the server WELCOME carries
// { resumable: true }. Two choices:
//   - "¿Retomar la noche anterior?" → HOST.RESUME_NIGHT → server hydrates room
//   - "Empezar de cero"             → HOST.FRESH_NIGHT  → server discards snapshot
//
// ENGINE RULES:
//   - ALL animation via Tweens.to (never rAF/setTimeout in scene code).
//   - Every tween is this.track(…) so Scene.exit() kills it cleanly.
//   - keydown listener is removed in exit().
//   - No video teardown needed (no video element).
//   - This is a thin overlay Container added to the BrokenRoomScene root, NOT a
//     full scene swap — BrokenRoomScene stays alive underneath. When the host picks
//     an option, this overlay is destroyed and the BrokenRoomScene's _startDoor()
//     continues normally.
//
// USAGE (in BrokenRoomScene):
//   import { ResumePromptOverlay } from "./ResumePromptScene.js";
//   // called from onWelcome() when snap.resumable:
//   this._resumeOverlay = new ResumePromptOverlay(this, resumeInfo, ctx.send);

import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { hex, NEUTRAL } from "../../shared/theme.js";
import { Tweens } from "../core/tween.js";
import { HOST } from "../../shared/protocol.js";
import { stickerCard, heading, label } from "../core/ui.js";

const W = DESIGN.w;
const H = DESIGN.h;

// Card geometry — centered modal
const CARD_W = 820;
const CARD_H = 440;
const CARD_X = (W - CARD_W) / 2;
const CARD_Y = (H - CARD_H) / 2;

// Colors — use existing cream/ink from BrokenRoomScene aesthetic
const C = {
  dim: "#000000",
  cardFill: "#1e1a2e",
  accent: "#f7f0e2",   // cream
  resumeBtn: "#2bbd8e", // teal-green = go
  freshBtn: "#c0392b",  // red = start over
  btnText: "#f7f0e2",
  hint: "#9a8faa",
};

export class ResumePromptOverlay {
  /**
   * @param {import('../core/Scene.js').Scene} parentScene  — the BrokenRoomScene
   * @param {{ playerCount: number, leader: string|null, savedAt: string|null }} info
   * @param {(action: string, payload: object) => void} send  — ctx.send
   */
  constructor(parentScene, info, send) {
    this._scene = parentScene;
    this._send = send;
    this._chosen = false;

    // Root container added to the parent scene's root so it inherits transforms.
    this.root = new Container();
    this.root.zIndex = 9000;
    parentScene.root.addChild(this.root);
    parentScene.root.sortableChildren = true;

    // Dim overlay (blocks interaction with background)
    const dim = new Graphics();
    dim.rect(0, 0, W, H).fill({ color: hex(C.dim), alpha: 0 });
    dim.eventMode = "static"; // consume pointer events so nothing behind it fires
    this.root.addChild(dim);
    parentScene.track(Tweens.to(dim, { alpha: 0.72 }, { duration: 0.35, ease: "power2.out" }));

    // Card
    const card = stickerCard(CARD_W, CARD_H, { fill: C.cardFill, radius: 24, outlineW: 6 });
    card.x = CARD_X; card.y = CARD_Y;
    card.alpha = 0; card.scale.set(0.92);
    this.root.addChild(card);
    parentScene.track(Tweens.to(card, { alpha: 1 }, { duration: 0.3, delay: 0.1 }));
    parentScene.track(Tweens.to(card.scale, { x: 1, y: 1 }, { duration: 0.35, delay: 0.1, ease: "back.out" }));

    // Title
    const title = heading("¿Retomar la noche anterior?", {
      font: "Lilita One", size: 52, fill: C.accent, shadow: "#000000", shadowOffset: 3,
    });
    title.x = 48; title.y = 36; card.addChild(title);

    // Summary line: "X jugadores · líder: Y"
    const parts = [];
    if (info.playerCount) parts.push(`${info.playerCount} jugadores`);
    if (info.leader) parts.push(`líder: ${info.leader}`);
    const summaryText = parts.length ? parts.join("  ·  ") : "noche en progreso";
    const summary = label(summaryText, { size: 34, fill: NEUTRAL.cream2 });
    summary.x = 48; summary.y = 130; card.addChild(summary);

    // Hint
    const hint = label("El servidor encontró una noche guardada. ¿Retomamos?", {
      size: 26, fill: C.hint,
    });
    hint.style.wordWrap = true; hint.style.wordWrapWidth = CARD_W - 96;
    hint.x = 48; hint.y = 192; card.addChild(hint);

    // RESUME button
    const resumeBtn = this._makeButton("↩ Retomar la noche", C.resumeBtn, () => this._pick(HOST.RESUME_NIGHT));
    resumeBtn.x = 48; resumeBtn.y = 300; card.addChild(resumeBtn);

    // FRESH button
    const freshBtn = this._makeButton("✕ Empezar de cero", C.freshBtn, () => this._pick(HOST.FRESH_NIGHT));
    freshBtn.x = CARD_W - 48 - 320; freshBtn.y = 300; card.addChild(freshBtn);

    // Keyboard: Enter/R → resume, Escape/F/Delete → fresh
    this._onKey = (e) => {
      if (this._chosen) return;
      if (e.key === "Enter" || e.key === "r" || e.key === "R") {
        e.preventDefault?.();
        this._pick(HOST.RESUME_NIGHT);
      } else if (e.key === "Escape" || e.key === "f" || e.key === "F" || e.key === "Delete") {
        e.preventDefault?.();
        this._pick(HOST.FRESH_NIGHT);
      }
    };
    window.addEventListener("keydown", this._onKey);
  }

  _makeButton(text, fillColor, onClick) {
    const BW = 320, BH = 72;
    const c = new Container();
    const bg = new Graphics();
    bg.roundRect(0, 0, BW, BH, 14)
      .fill({ color: hex(fillColor) })
      .stroke({ color: hex(NEUTRAL.ink), width: 4 });
    c.addChild(bg);
    const sh = new Graphics();
    sh.roundRect(5, 5, BW, BH, 14).fill({ color: hex(NEUTRAL.ink), alpha: 0.3 });
    c.addChildAt(sh, 0);
    const lbl = new Text({
      text,
      style: new TextStyle({
        fontFamily: "Lilita One, sans-serif",
        fontSize: 30,
        fontWeight: "400",
        fill: hex(C.btnText),
      }),
    });
    lbl.anchor.set(0.5, 0.5);
    lbl.x = BW / 2; lbl.y = BH / 2 + 2;
    c.addChild(lbl);
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointertap", onClick);
    // hover scale
    c.on("pointerenter", () => {
      this._scene.track(Tweens.to(c.scale, { x: 1.04, y: 1.04 }, { duration: 0.12 }));
    });
    c.on("pointerleave", () => {
      this._scene.track(Tweens.to(c.scale, { x: 1, y: 1 }, { duration: 0.12 }));
    });
    return c;
  }

  _pick(action) {
    if (this._chosen) return;
    this._chosen = true;
    window.removeEventListener("keydown", this._onKey);
    this._send(action, {});
    // Fade out and destroy the overlay so BrokenRoomScene regains full control.
    this._scene.track(
      Tweens.to(this.root, { alpha: 0 }, {
        duration: 0.25, ease: "power2.in",
        onComplete: () => {
          try { this.root.destroy({ children: true }); } catch {}
        },
      })
    );
  }

  /** Clean up if the parent scene exits before the user picks. */
  destroy() {
    if (this._onKey) window.removeEventListener("keydown", this._onKey);
    try { this.root.destroy({ children: true }); } catch {}
  }
}
