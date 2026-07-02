// Countdown.js — a reusable, per-game-styled countdown that DEPLETES to show the
// remaining time. One factory, makeCountdown(gid, {seconds, size, onDone}), returns
// a Pixi Container with:
//    .setRemaining(t)  — clamp + snap the visual to `t` seconds left (authoritative
//                        sync from the server, e.g. SCENE.TUTORIAL `seconds`).
//    .update(dt)       — local tick; drains by dt each frame the scene pumps it.
//    .stop()           — freeze the local tick (server takes over) / on done.
//
// NEVER rAF: redraw is driven by the owning scene's update(dt) (it calls .update()).
// Each game gets a distinct, on-theme depletion visual (see _drawers below). All
// purely presentational — `onDone` fires once when the local tick reaches 0, but the
// SERVER is authoritative for actually advancing the phase.
//
// Colors come from THEMES[gid] (warm, flat, thick-outline; NO neon, NO emoji).
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { THEMES, hex, NEUTRAL } from "../../shared/theme.js";
import { Tweens } from "./tween.js";

function gt(gid) { return THEMES[gid] || THEMES.lobby; }

// Small mono/label helper local to the countdown (keeps it self-contained).
function txt(text, { font = "Nunito", size = 30, fill = NEUTRAL.cream, weight = "800", spacing = 0 } = {}) {
  return new Text({ text, style: new TextStyle({ fontFamily: font, fontSize: size, fontWeight: weight, fill: hex(fill), letterSpacing: spacing }) });
}

// The single weight each bundled DISPLAY face actually ships (see src/shared/fonts.css).
// Requesting a weight no face provides makes the browser nearest-weight-match, so the
// digit renders the right typeface but not at the asked weight. Use this so a digit
// drawn with `font: T.display` asks for the face's REAL weight.
const DISPLAY_WEIGHT = {
  "Lilita One": "400", "Caprasimo": "400", "Oswald": "700", "Bungee": "400",
  "Rubik Mono One": "400", "Anton": "400", "Bangers": "400",
};
function displayWeight(font) { return DISPLAY_WEIGHT[font] || "400"; }

// ── the public factory ───────────────────────────────────────────────────────
export function makeCountdown(gid, { seconds = 12, size = 220, onDone } = {}) {
  const T = gt(gid);
  const c = new Container();
  c._gid = gid;
  c._theme = T;
  c._total = Math.max(0.001, seconds);
  c._remaining = c._total;
  c._running = true;
  c._fired = false;
  c._onDone = onDone;
  c._size = size;
  c._t = 0; // wall clock for subtle idle motion (spinner dot, blink)

  // pick the per-game drawer (falls back to a generic draining ring/bar)
  const drawer = DRAWERS[gid] || DRAWERS._generic;
  drawer.build(c, T, size);
  c._draw = (frac) => drawer.draw(c, T, size, frac, c._t);

  // initial paint
  c._draw(1);

  c.setRemaining = (t) => {
    c._remaining = Math.max(0, Math.min(c._total, t));
    if (c._remaining <= 0 && c._running) c._finish();
    c._draw(c._remaining / c._total);
  };
  // Skew-proof sync: take the SERVER's absolute deadline (epoch ms) and re-derive
  // the seconds-left from the LOCAL clock each call, so client/server clock skew
  // never accumulates. setRemaining stays seconds-based (do not change it).
  c.setDeadline = (deadlineTs) => {
    c._deadlineTs = deadlineTs;
    c.setRemaining((deadlineTs - Date.now()) / 1000);
  };
  c.setTotal = (t) => { c._total = Math.max(0.001, t); c._remaining = Math.min(c._remaining, c._total); };
  // Early-close beat: everyone submitted, so snap to zero with a pop + accent flash,
  // then fire _finish once. Tweens-driven (NEVER rAF — backgrounded TV tabs throttle
  // rAF). Idempotent and killable: stop()/exit kills the live tween via _collapseTws.
  c.collapse = () => {
    if (c._collapsing || c._fired) return;
    c._collapsing = true;
    c._running = false; // freeze the local drain; the beat owns the visual now
    c._collapseTws = [];
    // accent flash: a full-bleed tint over the widget that blooms then fades.
    // Tracked on c._flash so an interrupted collapse (stop()/scene exit kills the
    // tweens, so onComplete never runs) still destroys it instead of orphaning it.
    const flash = new Graphics();
    flash.rect(-c._size, -c._size, c._size * 2, c._size * 2).fill({ color: hex(T.b) });
    flash.alpha = 0;
    c.addChild(flash);
    c._flash = flash;
    c._collapseTws.push(Tweens.to(flash, { alpha: 0.55 }, { duration: 0.1, ease: "power2.out" }));
    c._collapseTws.push(Tweens.to(flash, { alpha: 0 }, { duration: 0.28, delay: 0.1, ease: "power2.in" }));
    // pop: scale 1 → 1.15 → 0, then finish
    c._collapseTws.push(
      Tweens.to(c.scale, { x: 1.15, y: 1.15 }, { duration: 0.12, ease: "back.out(2)" })
    );
    c._collapseTws.push(
      Tweens.to(c.scale, { x: 0, y: 0 }, { duration: 0.22, delay: 0.12, ease: "power2.in",
        onComplete: () => { try { c._flash?.destroy(); } catch {} c._flash = null; c._finish?.(); } })
    );
    // drain the digits to zero in lockstep with the pop
    c._collapseTws.push(
      Tweens.to(c, { _remaining: 0 }, { duration: 0.18, ease: "power2.in",
        onUpdate: () => c._draw(Math.max(0, c._remaining) / c._total) })
    );
  };
  c.stop = () => {
    c._running = false;
    (c._collapseTws || []).forEach((t) => { try { t.kill(); } catch {} });
    // If a collapse was interrupted mid-flight, the scale-tween onComplete never
    // ran, so destroy the orphaned flash here instead of leaking it.
    if (c._flash) { try { c._flash.destroy(); } catch {} c._flash = null; }
  };
  c._finish = () => {
    c._running = false;
    if (!c._fired) { c._fired = true; try { c._onDone?.(); } catch {} }
  };

  c.update = (dt) => {
    c._t += dt;
    if (c._running) {
      c._remaining = Math.max(0, c._remaining - dt);
      if (c._remaining <= 0) c._finish();
    }
    c._draw(c._remaining / c._total);
  };

  return c;
}

// seconds remaining (ceil so "12,11,10…1" reads naturally, never shows 0 until done)
function secsLeft(c) { return Math.max(0, Math.ceil(c._remaining)); }

// ════════════════════════════════════════════════════════════════════════════
// PER-GAME DRAWERS. Each: build(c,T,size) mounts persistent display objects onto
// the container (stored on c._g.*); draw(c,T,size,frac,t) repaints for fraction
// remaining (1 → full, 0 → empty). All flat fills + ink outlines, on-theme.
// ════════════════════════════════════════════════════════════════════════════
const DRAWERS = {};

// QUIXORT — hacker terminal: big lime digits ticking down + a draining bar made of
// block glyphs that empty right-to-left, on slate. (Bungee/Space Mono, lime/brick.)
DRAWERS.quixort = {
  build(c, T, size) {
    const g = c._g = {};
    g.panel = new Graphics(); c.addChild(g.panel);
    g.digits = txt("12", { font: "Bungee", size: size * 0.42, fill: T.a });
    g.digits.anchor?.set?.(0.5);
    c.addChild(g.digits);
    g.bar = txt("", { font: "Space Mono", size: size * 0.13, fill: T.a, spacing: 1 });
    c.addChild(g.bar);
    g.cells = 16;
  },
  draw(c, T, size, frac, t) {
    const g = c._g;
    const w = size * 1.5, h = size * 0.92;
    g.panel.clear();
    g.panel.roundRect(-w / 2, -h / 2, w, h, 14).fill({ color: hex(T.surface) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    // scanline tint
    for (let y = -h / 2 + 6; y < h / 2; y += 8) g.panel.rect(-w / 2 + 4, y, w - 8, 2).fill({ color: hex(T.a), alpha: 0.05 });
    // cursor-blink on the digits when low
    const low = secsLeft(c) <= 3;
    g.digits.text = String(secsLeft(c)).padStart(2, "0");
    g.digits.style.fill = hex(low ? T.b : T.a);
    g.digits.x = 0; g.digits.y = -h * 0.12;
    g.digits.alpha = low ? (0.55 + 0.45 * Math.abs(Math.sin(t * 6))) : 1;
    // draining block bar: [█████░░░░░]
    const filled = Math.round(g.cells * frac);
    g.bar.text = "[" + "█".repeat(filled) + "·".repeat(g.cells - filled) + "]";
    g.bar.style.fill = hex(filled <= 3 ? T.b : T.a);
    g.bar.x = -g.bar.width / 2; g.bar.y = h * 0.20;
  },
};

// SURVIVE THE INTERNET — Y2K browser: a "loading…" progress bar that DRAINS inside
// a fake browser chrome, plus a 3-dot spinner. (display font, blue/magenta on cream.)
DRAWERS.survive_the_internet = {
  build(c, T, size) {
    const g = c._g = {};
    g.chrome = new Graphics(); c.addChild(g.chrome);
    g.bar = new Graphics(); c.addChild(g.bar);
    g.dots = new Graphics(); c.addChild(g.dots);
    g.label = txt("CARGANDO", { font: T.display, size: size * 0.105, fill: NEUTRAL.ink });
    g.label.anchor?.set?.(0.5);
    c.addChild(g.label);
    g.secs = txt("12", { font: T.display, weight: displayWeight(T.display), size: size * 0.17, fill: T.b });
    g.secs.anchor?.set?.(0.5);
    c.addChild(g.secs);
  },
  draw(c, T, size, frac, t) {
    const g = c._g;
    const w = size * 1.55, h = size * 0.9, r = 12;
    g.chrome.clear();
    // window
    g.chrome.roundRect(-w / 2, -h / 2, w, h, r).fill({ color: NEUTRAL.paper }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    // title bar + traffic lights
    g.chrome.roundRect(-w / 2, -h / 2, w, h * 0.26, r).fill({ color: hex(T.a) });
    g.chrome.rect(-w / 2, -h / 2 + h * 0.13, w, h * 0.13).fill({ color: hex(T.a) });
    [-1, 0, 1].forEach((i) => g.chrome.circle(-w / 2 + 26 + i * 22, -h / 2 + h * 0.13, 6).fill({ color: NEUTRAL.paper, alpha: 0.85 - i * 0.2 }));
    // progress track + draining fill
    const tx = -w / 2 + 28, tw = w - 56, ty = h * 0.18, th = 24;
    g.bar.clear();
    g.bar.roundRect(tx, ty, tw, th, th / 2).fill({ color: hex(NEUTRAL.cream2) }).stroke({ color: hex(NEUTRAL.ink), width: 3 });
    g.bar.roundRect(tx, ty, Math.max(th, tw * frac), th, th / 2).fill({ color: hex(frac < 0.25 ? T.b : T.a) });
    // 3-dot spinner (one dot brightens, marching) — driven by t, not rAF
    g.dots.clear();
    const phase = Math.floor(t * 4) % 3;
    [-1, 0, 1].forEach((i, idx) => g.dots.circle(i * 18, -h / 2 + h * 0.13, 5).fill({ color: hex(T.b), alpha: idx === phase ? 1 : 0.3 }));
    g.dots.x = 0;
    // labels: stacked vertical layout so "CARGANDO" and "45S" never collide.
    g.secs.text = secsLeft(c) + "S";
    g.label.scale.set(1);
    if (g.label.width > tw) g.label.scale.x = tw / g.label.width;
    g.label.x = 0; g.label.y = -h * 0.17;
    g.secs.x = 0; g.secs.y = h * 0.005;
    g.secs.style.fill = hex(frac < 0.25 ? T.b : T.a);
  },
};

// FIBBAGE — a circular ring of "bulbs" (marquee globes) that go out one-by-one as
// time drains, with the number in the middle. (display font, amber/brick on brown.)
DRAWERS.fibbage = {
  build(c, T, size) {
    const g = c._g = {};
    g.ring = new Graphics(); c.addChild(g.ring);
    g.num = txt("12", { font: T.display, weight: displayWeight(T.display), size: size * 0.34, fill: T.a });
    g.num.anchor?.set?.(0.5);
    c.addChild(g.num);
    g.bulbs = 14;
  },
  draw(c, T, size, frac, t) {
    const g = c._g;
    const R = size * 0.42;
    g.ring.clear();
    // backing disc (marquee plate)
    g.ring.circle(0, 0, R + 26).fill({ color: hex(T.surface) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    const lit = Math.round(g.bulbs * frac);
    for (let i = 0; i < g.bulbs; i++) {
      const a = (-Math.PI / 2) + (i / g.bulbs) * Math.PI * 2;
      const x = Math.cos(a) * R, y = Math.sin(a) * R;
      const on = i < lit;
      // gentle chase glimmer on the last-lit bulb
      const glow = on && i === lit - 1 ? 0.6 + 0.4 * Math.abs(Math.sin(t * 5)) : 1;
      g.ring.circle(x, y, 12).fill({ color: hex(on ? T.a : NEUTRAL.ink), alpha: on ? glow : 0.35 }).stroke({ color: hex(NEUTRAL.ink), width: 3 });
    }
    g.num.text = String(secsLeft(c));
    g.num.style.fill = hex(lit <= 3 ? T.b : T.a);
    g.num.x = 0; g.num.y = 0;
  },
};

// SPLIT THE ROOM — a vertical "tension gauge" that drains from the top, with a
// center marker line (the 50/50 axis) and the number. (display font, teal/gold on navy.)
DRAWERS.split_the_room = {
  build(c, T, size) {
    const g = c._g = {};
    g.tube = new Graphics(); c.addChild(g.tube);
    g.fill = new Graphics(); c.addChild(g.fill);
    g.num = txt("12", { font: T.display, weight: displayWeight(T.display), size: size * 0.24, fill: NEUTRAL.cream });
    g.num.anchor?.set?.(0.5);
    c.addChild(g.num);
  },
  draw(c, T, size, frac, t) {
    const g = c._g;
    const w = size * 0.5, h = size * 0.96, x = -w / 2, y = -h / 2, r = w / 2;
    g.tube.clear();
    g.tube.roundRect(x, y, w, h, r).fill({ color: hex(T.surface) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    // draining liquid from the bottom up (depletes top-down)
    const fh = h * frac;
    g.fill.clear();
    g.fill.roundRect(x, y + (h - fh), w, fh, r).fill({ color: hex(frac < 0.25 ? T.b : T.a) });
    // mid-line marker (the SÍ/NO split)
    g.fill.rect(x - 8, -2, w + 16, 4).fill({ color: hex(T.b) });
    g.num.text = String(secsLeft(c));
    g.num.style.fill = hex(frac < 0.25 ? NEUTRAL.cream : NEUTRAL.ink);
    g.num.x = 0; g.num.y = 0;
  },
};

// BRACKETEERING — a tournament bracket line that retracts: a horizontal seed line
// with a moving node that travels back toward the seed as time drains. (Anton, orange.)
DRAWERS.bracketeering = {
  build(c, T, size) {
    const g = c._g = {};
    g.lines = new Graphics(); c.addChild(g.lines);
    g.num = txt("12", { font: "Anton", size: size * 0.30, fill: T.b });
    g.num.anchor?.set?.(0.5);
    c.addChild(g.num);
  },
  draw(c, T, size, frac, t) {
    const g = c._g;
    const w = size * 1.4, h = size * 0.8;
    g.lines.clear();
    g.lines.roundRect(-w / 2, -h / 2, w, h, 14).fill({ color: hex(T.surface) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    // two seed stubs that converge to a node; the connector drains right→left
    const lx = -w / 2 + 40, rx = w / 2 - 40, midY = 0, sp = h * 0.26;
    g.lines.rect(lx, -sp - 3, 60, 6).fill({ color: hex(T.c) });
    g.lines.rect(lx, sp - 3, 60, 6).fill({ color: hex(T.c) });
    // vertical join + horizontal connector whose length = frac
    const joinX = lx + 60;
    g.lines.rect(joinX - 3, -sp, 6, sp * 2).fill({ color: hex(T.c) });
    const connFull = rx - joinX;
    g.lines.rect(joinX, midY - 4, Math.max(8, connFull * frac), 8).fill({ color: hex(frac < 0.25 ? T.b : T.a) });
    // travelling node
    g.lines.circle(joinX + connFull * frac, midY, 12).fill({ color: hex(T.b) }).stroke({ color: hex(NEUTRAL.ink), width: 3 });
    g.num.text = String(secsLeft(c));
    g.num.x = joinX + connFull * 0.5; g.num.y = midY - sp * 1.1;
  },
};

// TEE K.O. — an ink drip: an ink reservoir whose level falls and a drip that grows
// then releases. Hand-drawn shirt-press flavor. (Bangers, red/blue on cream paper.)
DRAWERS.tee_ko = {
  build(c, T, size) {
    const g = c._g = {};
    g.well = new Graphics(); c.addChild(g.well);
    g.drip = new Graphics(); c.addChild(g.drip);
    // A dark ink-stroked outline UNDER the fill color so the digit reads against
    // EITHER the paper background or the ink fill — no more picking cream-on-paper
    // (invisible) by mis-reading which region y:0 falls in. The fill is also fixed
    // up below: previously cream/ink was chosen by `frac < 0.45` even though the
    // bottom-anchored ink fill only actually covers y:0 once frac >= 0.5, so a
    // cream digit was rendered on bare white paper for most of a low-frac countdown.
    g.num = txt("12", { font: "Bangers", size: size * 0.30, fill: NEUTRAL.ink });
    g.num.anchor?.set?.(0.5);
    g.num.style.stroke = { color: hex(NEUTRAL.paper), width: Math.max(2, size * 0.02) };
    c.addChild(g.num);
  },
  draw(c, T, size, frac, t) {
    const g = c._g;
    const R = size * 0.4;
    g.well.clear();
    // ink bottle (rounded) outline
    g.well.roundRect(-R, -R, R * 2, R * 2, 22).fill({ color: NEUTRAL.paper }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    // ink level (drains top-down)
    const ih = (R * 2) * frac;
    g.well.roundRect(-R + 6, R - ih, R * 2 - 12, ih, 18).fill({ color: hex(frac < 0.25 ? T.a : T.b) });
    // a forming drip below the well, pulsing on t
    g.drip.clear();
    const dr = 7 + 4 * Math.abs(Math.sin(t * 3));
    g.drip.circle(0, R + 18, dr).fill({ color: hex(T.b) });
    g.num.text = String(secsLeft(c));
    // The digit sits at y:0 (well center). The bottom-anchored ink fill covers
    // y:0 only once ih >= R (frac >= 0.5) — pick cream ONLY then (on-dark-ink);
    // otherwise ink-colored (on-paper), and the paper-colored stroke above keeps
    // it legible at the seam either way.
    g.num.style.fill = hex(frac >= 0.5 ? NEUTRAL.cream : NEUTRAL.ink);
    g.num.style.stroke.color = hex(frac >= 0.5 ? hex(frac < 0.25 ? T.a : T.b) : NEUTRAL.paper);
    g.num.x = 0; g.num.y = 0;
  },
};

// GENERIC FALLBACK — a draining ring arc in the game accent + center number.
// Used for any gid without a bespoke drawer (and as a safe default).
DRAWERS._generic = {
  build(c, T, size) {
    const g = c._g = {};
    g.ring = new Graphics(); c.addChild(g.ring);
    g.num = txt("12", { font: T.display || "Nunito", weight: displayWeight(T.display), size: size * 0.30, fill: T.a });
    g.num.anchor?.set?.(0.5);
    c.addChild(g.num);
  },
  draw(c, T, size, frac) {
    const g = c._g;
    const R = size * 0.4, lw = 18;
    g.ring.clear();
    // track
    g.ring.circle(0, 0, R).stroke({ color: hex(T.surface), width: lw });
    // draining arc from top, clockwise, length = frac of full circle
    const start = -Math.PI / 2;
    const end = start + Math.PI * 2 * Math.max(0.0001, frac);
    g.ring.arc(0, 0, R, start, end).stroke({ color: hex(frac < 0.25 ? T.b : T.a), width: lw, cap: "round" });
    g.num.text = String(secsLeft(c));
    g.num.style.fill = hex(frac < 0.25 ? T.b : T.a);
    g.num.x = 0; g.num.y = 0;
  },
};
