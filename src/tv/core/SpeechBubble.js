// SpeechBubble — a shared "sticker" speech bubble that pops in the BOTTOM-LEFT
// corner, holds for a computed dwell, then fades + self-destroys. Extracted from
// GameLobbyScene._speechBubble so BOTH the per-game lobby (Couso one-liners) and
// the Phase-3 ceremony can reuse one bubble look + one lifecycle.
//
// ENGINE RULE: every animation goes through the custom Tweens engine, and every
// tween is handed to the caller's `track(fn)` so the owning scene's exit() kills
// it. No requestAnimationFrame / setTimeout here. dwellMs is in MILLISECONDS;
// Tweens.delay takes SECONDS (so we divide).
//
// Returns a handle { kill } so a scene teardown can force-destroy the bubble even
// mid-dwell. A guard (`done`) makes .kill() and natural dismissal idempotent —
// they never double-destroy the container.
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { stickerCard, label } from "./ui.js";
import { Tweens } from "./tween.js";
import { DESIGN } from "./App.js";
import { hex, NEUTRAL } from "../../shared/theme.js";

const W = 560; // fixed bubble width (body grows in height only)

/**
 * Show one speech bubble in the bottom-left corner.
 * @param {object}   o
 * @param {string}   o.text       the quote to speak (rendered in curly quotes)
 * @param {string}   o.name       speaker name (coral header, upper-cased)
 * @param {Container} o.layer     the Pixi container to add the bubble to
 * @param {(t:any)=>any} o.track  the owning scene's track() — every tween passes through it
 * @param {number}  [o.dwellMs]   hold time in ms (default scales with word count)
 * @param {()=>void}[o.onDone]    called once after the bubble fully dismisses (natural fade)
 * @returns {{ kill: () => void }} force-teardown handle (used on scene exit)
 */
export function showSpeechBubble({ text, name, layer, track, dwellMs, onDone } = {}) {
  text = text || "";
  name = name || "";

  // compute the dwell from the line length if not given (longer lines linger)
  if (typeof dwellMs !== "number") {
    const wordCount = text.split(/\s+/).filter(Boolean).length;
    dwellMs = Math.max(2400, 600 * wordCount + 1000);
  }

  const bub = new Container();

  // body (sticker card) — start at a default height, grow if the wrapped quote is tall
  let bodyH = 150;
  let body = stickerCard(W, bodyH, { fill: NEUTRAL.paper, radius: 22, outlineW: 6 });
  bub.addChild(body);

  // coral name header
  const who = label(name.toUpperCase(), { size: 22, fill: hex("#e2654e"), font: "Lilita One" });
  who.x = 26; who.y = 16; bub.addChild(who);

  // wrapped quote
  const line = new Text({
    text: `"${text}"`,
    style: new TextStyle({
      fontFamily: "Nunito", fontSize: 27, fontWeight: "800", fill: hex(NEUTRAL.ink),
      wordWrap: true, wordWrapWidth: W - 52, lineHeight: 32,
    }),
  });
  line.x = 26; line.y = 50; bub.addChild(line);

  // tall-text auto-grow: swap the body for a taller card behind everything
  const grown = Math.max(150, 60 + line.height + 24);
  if (grown > bodyH) {
    bodyH = grown;
    body.destroy({ children: true });
    body = stickerCard(W, bodyH, { fill: NEUTRAL.paper, radius: 22, outlineW: 6 });
    bub.addChildAt(body, 0);
  }

  // small downward tail nub at the bottom edge of the (possibly grown) bubble
  const tail = new Graphics();
  tail.moveTo(W / 2 - 18, bodyH).lineTo(W / 2 + 18, bodyH).lineTo(W / 2, bodyH + 28).closePath()
    .fill({ color: hex(NEUTRAL.paper) }).stroke({ color: hex(NEUTRAL.ink), width: 6 });
  bub.addChild(tail);

  // POSITION: bottom-left corner. No roster-band clamp, no ay-320.
  bub.x = 40;
  bub.y = DESIGN.h - bodyH - 40;
  bub.alpha = 0; bub.scale.set(0.7);
  layer.addChild(bub);

  let done = false;
  const finish = (runOnDone) => {
    if (done) return;
    done = true;
    if (bub && !bub.destroyed) bub.destroy({ children: true });
    if (runOnDone && typeof onDone === "function") onDone();
  };

  // pop in
  track(Tweens.to(bub, { alpha: 1 }, { duration: 0.18 }));
  track(Tweens.to(bub.scale, { x: 1, y: 1 }, { duration: 0.32, ease: "back.out" }));

  // hold for dwell (PURE delay — not an alpha tween, which would fight the pop-in),
  // then fade + shrink out and, on the fade's completion, destroy + signal onDone.
  track(Tweens.delay(dwellMs / 1000).then(() => {
    if (done) return; // killed during the dwell
    track(Tweens.to(bub, { alpha: 0 }, { duration: 0.4, onComplete: () => finish(true) }));
    track(Tweens.to(bub.scale, { x: 0.85, y: 0.85 }, { duration: 0.4 }));
  }));

  // force-teardown handle: destroy immediately, do NOT fire onDone (the scene is
  // tearing down — the queue is being cleared by the caller, not advanced).
  return {
    kill() { finish(false); },
  };
}
