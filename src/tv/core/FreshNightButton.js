// A small persistent bottom-right "✕ Empezar de cero" button on the TV. Lets the host
// discard a resumed/in-progress night and start clean (HOST.FRESH_NIGHT → server resets
// to the LOBBY). Lives on a top layer above all scenes. Hidden on the broken-room boot
// screen (nothing to discard there); shown once a night is underway.
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "./App.js";
import { hex, NEUTRAL, theme } from "../../shared/theme.js";
import { centeredLabel } from "./ui.js";
import { HOST } from "../../shared/protocol.js";

const T = theme("lobby");

export class FreshNightButton extends Container {
  /** @param {(action:string,payload:object)=>void} send  ctx.send */
  constructor(send) {
    super();
    this._send = send;
    this.zIndex = 99998; // below the pause/settings overlays, above scene content
    this.visible = false;
    this._confirm = false; // two-tap confirm so it can't be hit by accident

    const w = 270, h = 64;
    this._w = w; this._h = h;
    this._sh = new Graphics(); this._sh.roundRect(0, 5, w, h, 14).fill({ color: hex(NEUTRAL.ink) });
    this._body = new Graphics();
    this.addChild(this._sh, this._body);
    this._label = centeredLabel("✕ Empezar de cero", { font: "Nunito", size: 26, fill: NEUTRAL.cream });
    this._label.x = w / 2; this._label.y = h / 2; this.addChild(this._label);
    this._paint(false);

    // bottom-right with a margin
    this.x = DESIGN.w - w - 40;
    this.y = DESIGN.h - h - 36;

    this.eventMode = "static"; this.cursor = "pointer";
    this.on("pointertap", () => this._tap());
  }

  _paint(confirm) {
    this._body.clear();
    this._body.roundRect(0, 0, this._w, this._h, 14)
      .fill({ color: hex(confirm ? "#c0392b" : T.bg) })
      .stroke({ color: hex(NEUTRAL.ink), width: 4 });
  }

  _setLabel(text) {
    this._label.text = text; // centeredLabel is a plain Text — .text is live
    this._label.x = this._w / 2;
  }

  _tap() {
    if (!this._confirm) {
      // first tap → arm a confirm (red); auto-disarm after 3.5s
      this._confirm = true; this._paint(true); this._setLabel("¿Seguro? Pulsa otra vez");
      clearTimeout(this._armT);
      this._armT = setTimeout(() => this._disarm(), 3500);
      return;
    }
    // second tap → discard the night on the server, then HARD-RESET the TV to the
    // broken-room boot by reloading the page. Reloading guarantees a truly clean slate
    // (re-reads the now-empty server + replays the cabinet/trailer intro) — no stale
    // scene can linger. Small delay so the FRESH_NIGHT message flushes first.
    this._disarm();
    this._send?.(HOST.FRESH_NIGHT, {});
    setTimeout(() => { try { location.reload(); } catch {} }, 250);
  }

  _disarm() {
    clearTimeout(this._armT);
    this._confirm = false; this._paint(false); this._setLabel("✕ Empezar de cero");
  }

  /** Show/hide based on the live phase — hidden on the broken-room boot screen. */
  syncForScene(sceneKey) {
    const hide = sceneKey === "broken_room" || sceneKey === "game_intro";
    if (hide && this.visible) this._disarm();
    this.visible = !hide;
  }
}
