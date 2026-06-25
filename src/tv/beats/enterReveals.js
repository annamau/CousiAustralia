// Per-game ENTER reveals — "open the box → fall into THIS game's world".
// Two layers, both built as TEMPORARY overlay Containers on the scene root that
// self-destroy on completion (so they never block the live game UI):
//   1) boxMorphReveal — UNIVERSAL: a square in the game's bg color expands from
//      center to fill the frame (lid-split + iris), then dissolves onto the scene.
//   2) enterReveal     — PER-GAME themed flourish (terminal boot, browser load,
//      spotlight+curtain, needle-break, bracket draw, ink splat).
//
// All Tweens-driven (NEVER rAF — frozen in this bundle). Match the beat style in
// index.js: short, returns a tween/promise. Colors come from THEMES[gid].
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { Tweens } from "../core/tween.js";
import { DESIGN } from "../core/App.js";
import { THEMES, hex, NEUTRAL } from "../../shared/theme.js";
import { Shake } from "../core/Shake.js";
import { AudioManager } from "../audio/AudioManager.js";
import { CUE } from "../../shared/protocol.js";

const CX = DESIGN.w / 2;
const CY = DESIGN.h / 2;

// A full-screen overlay container mounted above all scene content. Passive to
// pointers (eventMode "none") so it can never swallow input, and it removes
// itself on tear-down. zIndex sits above the scene's sortableChildren content.
function overlay(root, z = 9000) {
  const c = new Container();
  c.eventMode = "none";
  c.zIndex = z;
  c.sortableChildren = true;
  root.addChild(c);
  // _done stops any recursive loops (they check _stop/destroyed) AND destroys the node,
  // so an early scene exit can't leave orphan tweens writing to a dead overlay.
  c._done = () => { c._stop = true; try { c.destroy({ children: true }); } catch {} };
  return c;
}

function gt(gid) { return THEMES[gid] || THEMES.lobby; }

// monospace/terminal-friendly text helper (no shadow container, just a Text)
function mono(text, { font = "Space Mono", size = 36, fill = NEUTRAL.cream } = {}) {
  return new Text({ text, style: new TextStyle({ fontFamily: font, fontSize: size, fill: hex(fill) }) });
}

// ─────────────────────────────────────────────────────────────────────────────
// UNIVERSAL box-open morph. A square in the game's bg color sits small at center
// (as if the lobby box just popped), pulses, then irises/zooms out to fill the
// whole frame, splits down the middle (lid-split), and dissolves onto the scene.
// ~0.5s. Returns the final tween's promise.
// ─────────────────────────────────────────────────────────────────────────────
export function boxMorphReveal({ root, ctx, theme, gid }) {
  const t = theme || gt(gid);
  const o = overlay(root, 9500);
  AudioManager.cue(CUE.WHOOSH);

  // The "box face": a rounded square in the game's bg color, ink-outlined like a
  // GameBox cover, starting small at screen center.
  const S = Math.max(DESIGN.w, DESIGN.h) * 1.15; // big enough to cover when scaled to 1
  const left = new Graphics();
  const right = new Graphics();
  // each half is half the face; we draw them as full panels clipped by position
  left.roundRect(-S / 2, -S / 2, S / 2, S, 40).fill({ color: hex(t.bg) }).stroke({ color: hex(NEUTRAL.ink), width: 10 });
  right.roundRect(0, -S / 2, S / 2, S, 40).fill({ color: hex(t.bg) }).stroke({ color: hex(NEUTRAL.ink), width: 10 });
  // a thin lid-stripe in accent across the top (echoes the GameBox lid band)
  const lid = new Graphics();
  lid.roundRect(-S / 2, -S / 2, S, 130, 40).fill({ color: hex(t.a), alpha: 0.16 });

  const face = new Container();
  face.addChild(left, right, lid);
  face.x = CX; face.y = CY;
  face.scale.set(0.18);
  o.addChild(face);

  // 1) tiny anticipation pop, 2) iris/zoom to fill, 3) lid-split + dissolve.
  Tweens.to(face.scale, { x: 0.16, y: 0.16 }, { duration: 0.08, ease: "power2.out" });
  return Tweens.to(face.scale, { x: 1, y: 1 }, { duration: 0.34, delay: 0.08, ease: "expo.in" })
    .then(() => {
      Shake.add(0.12);
      // split the two halves apart and fade the whole face out to reveal the scene
      Tweens.to(left, { x: -S * 0.55 }, { duration: 0.22, ease: "power2.in" });
      Tweens.to(right, { x: S * 0.55 }, { duration: 0.22, ease: "power2.in" });
      Tweens.to(lid, { alpha: 0 }, { duration: 0.16, ease: "power2.out" });
      return Tweens.to(face, { alpha: 0 }, { duration: 0.22, ease: "power2.out", onComplete: o._done });
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// PER-GAME reveals. Each builds a self-cleaning overlay, plays a themed beat
// (~0.6–1.2s), and resolves when done. They sit ABOVE the scene (which is already
// mounted under them) so the world is visible the instant the overlay clears.
// ─────────────────────────────────────────────────────────────────────────────

// FIBBAGE — spotlight sweep + curtain part + marquee-bulb chase.
function fibbageEnter({ root }) {
  const t = gt("fibbage");
  const o = overlay(root);

  // two stage curtains parting from center
  const cw = DESIGN.w / 2 + 20;
  const mk = (sign) => {
    const g = new Graphics();
    g.rect(0, 0, cw, DESIGN.h).fill({ color: hex(t.surface) });
    g.rect(sign > 0 ? 0 : cw - 14, 0, 14, DESIGN.h).fill({ color: hex(t.b) }); // inner trim
    g.y = 0;
    return g;
  };
  const lC = mk(+1); lC.x = 0;
  const rC = mk(-1); rC.x = DESIGN.w / 2 - 20;
  o.addChild(lC, rC);

  // elliptical spotlight sweeping left→right
  const spot = new Graphics();
  spot.ellipse(0, 0, 220, 360).fill({ color: hex("#fff2d6") });
  spot.y = CY; spot.x = -200; spot.alpha = 0;
  o.addChild(spot);

  // marquee bulbs along the top
  const bulbs = [];
  for (let i = 0; i < 7; i++) {
    const b = new Graphics();
    b.circle(0, 0, 16).fill({ color: hex(t.a) }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
    b.x = 180 + i * ((DESIGN.w - 360) / 6); b.y = 70; b.alpha = 0.25;
    o.addChild(b); bulbs.push(b);
  }

  AudioManager.cue(CUE.DRUMROLL);
  Tweens.to(lC, { x: -cw }, { duration: 0.55, ease: "power2.inOut" });
  Tweens.to(rC, { x: DESIGN.w }, { duration: 0.55, ease: "power2.inOut" });
  Tweens.to(spot, { x: DESIGN.w + 200 }, {
    duration: 0.7, ease: "power2.inOut",
    onUpdate: (e) => { spot.alpha = Math.sin(e * Math.PI) * 0.22; },
  });
  bulbs.forEach((b, i) => Tweens.to(b, { alpha: 1 }, { duration: 0.1, delay: 0.6 + i * 0.04, ease: "power2.out" }));

  return Tweens.delay(0.6).then(() => {
    AudioManager.cue(CUE.REVEAL_STING);
    Shake.add(0.12);
    return Tweens.delay(0.55).then(o._done);
  });
}

// SPLIT THE ROOM — meter needle swings in, overshoots, strikes center & "breaks".
function splitEnter({ root }) {
  const t = gt("split_the_room");
  const o = overlay(root);

  const r = 360;
  // gauge arc (180°) track
  const arc = new Graphics();
  arc.moveTo(-r, 0).arc(0, 0, r, Math.PI, 0).lineTo(r, 0).closePath()
    .fill({ color: hex(t.surface), alpha: 0.85 }).stroke({ color: hex(t.c), width: 8 });
  arc.x = CX; arc.y = CY + 160; arc.alpha = 0;
  o.addChild(arc);

  // the needle (thick triangle) pivoting at the arc center
  const needle = new Graphics();
  needle.moveTo(0, 14).lineTo(-14, 0).lineTo(0, -(r - 30)).lineTo(14, 0).closePath()
    .fill({ color: hex(t.a) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
  needle.x = arc.x; needle.y = arc.y; needle.rotation = -1.4;
  o.addChild(needle);

  // the divider crack down the screen center (hidden until the strike)
  const crack = new Graphics();
  crack.moveTo(0, 0).lineTo(-12, DESIGN.h * 0.5).lineTo(8, DESIGN.h).lineTo(-4, DESIGN.h).lineTo(0, 0)
    .fill({ color: hex(NEUTRAL.cream) });
  crack.x = CX; crack.y = 0; crack.pivot.set(0, 0); crack.scale.set(1, 0);
  o.addChild(crack);

  Tweens.to(arc, { alpha: 1 }, { duration: 0.4, ease: "power2.out" });
  AudioManager.cue(CUE.WHOOSH);
  // swing far-left → far-right (overshoot), then settle to center.
  Tweens.to(needle, { rotation: 1.4 }, { duration: 0.55, ease: "back.out(2)" })
    .then(() => {
      AudioManager.cue(CUE.GLITCH_STAB);
      Shake.add(0.22);
      Tweens.to(crack.scale, { y: 1 }, { duration: 0.12, ease: "power2.out" });
      return Tweens.to(needle, { rotation: 0 }, { duration: 0.35, ease: "elastic.out", delay: 0.05 });
    })
    .then(() => {
      // fade the whole rig out to reveal the scene under it
      Tweens.to(arc, { alpha: 0 }, { duration: 0.22, ease: "power2.out" });
      Tweens.to(needle, { alpha: 0 }, { duration: 0.22, ease: "power2.out" });
    });

  return Tweens.delay(0.95).then(() => Tweens.to(crack, { alpha: 0 }, { duration: 0.2, onComplete: o._done }));
}

// QUIXORT — terminal boot: monospace lines type in, then the pane wipes away.
function quixortEnter({ root }) {
  const t = gt("quixort");
  const o = overlay(root);

  // dark terminal pane
  const paneW = 1200, paneH = 520;
  const pane = new Container();
  const bg = new Graphics();
  bg.roundRect(0, 0, paneW, paneH, 14).fill({ color: hex(t.surface) }).stroke({ color: hex(t.a), width: 4, alpha: 0.6 });
  pane.addChild(bg);
  pane.x = CX - paneW / 2; pane.y = CY - paneH / 2;
  pane.pivot.set(0, 0);
  o.addChild(pane);

  const lines = ["> COUS-ORDEN v1.0", "> cargando reglas...", "> ordena o muere [OK]"];
  const fulls = lines;
  const texts = lines.map((_, i) => {
    const tx = mono("", { font: "Space Mono", size: 40, fill: i === 2 ? t.a : t.c });
    tx.x = 48; tx.y = 60 + i * 70; pane.addChild(tx); return tx;
  });
  // blinking cursor
  const cursor = mono("_", { font: "Space Mono", size: 40, fill: t.a });
  cursor.x = 48; cursor.y = 60; pane.addChild(cursor);
  const blink = () => Tweens.to(cursor, { alpha: 0 }, { duration: 0.4, ease: "linear" })
    .then(() => { if (!o.destroyed) { cursor.alpha = 1; if (!o._stop) blink(); } });
  blink();

  // scanline sweep (looped, low alpha) over the pane
  const scan = new Graphics();
  scan.rect(0, 0, paneW, 8).fill({ color: hex(t.a), alpha: 0.18 });
  pane.addChild(scan); scan.y = 0;
  const sweep = () => Tweens.to(scan, { y: paneH }, { duration: 0.9, ease: "linear" })
    .then(() => { if (!o.destroyed && !o._stop) { scan.y = 0; sweep(); } });
  sweep();

  // type each line in sequence (char batches), key-click per line
  let delay = 0.15;
  texts.forEach((tx, i) => {
    const full = fulls[i];
    const dur = 0.018 * full.length;
    Tweens.to({ n: 0 }, { n: full.length }, {
      duration: dur, delay, ease: "linear",
      onUpdate: (e) => {
        tx.text = full.slice(0, Math.round(e * full.length));
        cursor.y = tx.y; cursor.x = 48 + tx.width + 6;
      },
      onComplete: () => AudioManager.cue(CUE.SUBMIT_BLIP),
    });
    delay += dur + 0.18;
  });

  // on the final line, wipe the pane away (collapse upward) to reveal the board
  const total = delay + 0.1;
  return Tweens.delay(total).then(() => {
    o._stop = true;
    AudioManager.cue(CUE.GLITCH_STAB);
    Shake.add(0.1);
    cursor.alpha = 0;
    pane.pivot.set(0, paneH); pane.y += paneH; // pivot top→collapse upward feel
    Tweens.to(pane.scale, { y: 0 }, { duration: 0.3, ease: "power2.in" });
    return Tweens.to(pane, { alpha: 0 }, { duration: 0.28, ease: "power2.out", onComplete: o._done });
  });
}

// SURVIVE THE INTERNET — fake browser chrome loads, URL types, glitch, page paints.
function surviveEnter({ root }) {
  const t = gt("survive_the_internet");
  const o = overlay(root);

  const winW = 1300, winH = 560;
  const win = new Container();
  win.x = CX - winW / 2; win.y = CY - winH / 2 - 20;
  o.addChild(win);

  // window body
  const body = new Graphics();
  body.roundRect(0, 0, winW, winH, 16).fill({ color: hex(t.surface) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
  win.addChild(body);
  // chrome bar
  const chrome = new Graphics();
  chrome.roundRect(0, 0, winW, 70, 16).fill({ color: hex("#dcd2bd") });
  chrome.rect(0, 50, winW, 20).fill({ color: hex("#dcd2bd") });
  win.addChild(chrome);
  // three dots
  [t.b, t.a, t.c].forEach((col, i) => chrome.circle(36 + i * 30, 35, 9).fill({ color: hex(col) }));
  // address field
  const field = new Graphics();
  field.roundRect(150, 16, winW - 200, 38, 10).fill({ color: hex(NEUTRAL.paper) }).stroke({ color: hex(t.a), width: 2, alpha: 0.5 });
  win.addChild(field);
  const url = "http://sobrevive-a-couso.net";
  const urlTx = mono("", { font: "Space Mono", size: 26, fill: NEUTRAL.ink });
  urlTx.x = 168; urlTx.y = 22; win.addChild(urlTx);
  // loading bar across the top of the chrome
  const bar = new Graphics();
  bar.rect(0, 68, 4, 5).fill({ color: hex(t.a) });
  win.addChild(bar);
  // glitch flash overlay
  const glitch = new Graphics();
  glitch.rect(0, 0, winW, winH).fill({ color: hex(t.b), alpha: 1 });
  glitch.alpha = 0; win.addChild(glitch);

  // feed rows that paint in
  const rows = [];
  for (let i = 0; i < 4; i++) {
    const row = new Graphics();
    row.roundRect(30, 90 + i * 110, winW - 60, 92, 12).fill({ color: hex(NEUTRAL.paper) }).stroke({ color: hex(t.c), width: 3, alpha: 0.4 });
    row.alpha = 0; row.y = 12;
    row._baseY = 0;
    win.addChild(row); rows.push(row);
  }

  // chrome slam
  win.y -= 40; win.alpha = 0;
  Tweens.to(win, { y: win.y + 40, alpha: 1 }, { duration: 0.3, ease: "back.out" });
  // URL typing + key clicks
  Tweens.to({ n: 0 }, { n: url.length }, {
    duration: 0.5, delay: 0.15, ease: "linear",
    onUpdate: (e) => { urlTx.text = url.slice(0, Math.round(e * url.length)); },
    onComplete: () => AudioManager.cue(CUE.SUBMIT_BLIP),
  });
  // loading bar fills
  Tweens.to(bar, { width: winW }, { duration: 0.55, delay: 0.2, ease: "power2.inOut" })
    .then(() => {
      AudioManager.cue(CUE.GLITCH_STAB);
      glitch.alpha = 0.5; Shake.add(0.1);
      Tweens.to(glitch, { alpha: 0 }, { duration: 0.12, ease: "power2.out" });
    });
  // page paints row by row
  rows.forEach((row, i) => Tweens.to(row, { alpha: 1, y: 0 }, { duration: 0.25, delay: 0.65 + i * 0.06, ease: "power2.out" }));

  AudioManager.cue(CUE.EVERYONE_IN);
  return Tweens.delay(1.0).then(() => Tweens.to(win, { alpha: 0 }, { duration: 0.22, ease: "power2.out", onComplete: o._done }));
}

// BRACKETEERING — tournament bracket lines draw outward, seed slots pop in.
function bracketeeringEnter({ root, ctx }) {
  const t = gt("bracketeering");
  const o = overlay(root);

  // bracket scaffold drawn via a redrawn Graphics (arms grow from center)
  const g = new Graphics();
  o.addChild(g);
  const armY = [CY - 160, CY - 60, CY + 60, CY + 160];
  function redraw(p) {
    g.clear();
    const len = 360 * p;
    armY.forEach((y) => {
      g.moveTo(CX - 20, y).lineTo(CX - 20 - len, y).stroke({ color: hex(t.c), width: 6 });
      g.moveTo(CX + 20, y).lineTo(CX + 20 + len, y).stroke({ color: hex(t.c), width: 6 });
    });
    // central connectors once arms are mostly drawn
    if (p > 0.6) {
      g.moveTo(CX - 20, armY[0]).lineTo(CX - 20, armY[1]).stroke({ color: hex(t.c), width: 6 });
      g.moveTo(CX - 20, armY[2]).lineTo(CX - 20, armY[3]).stroke({ color: hex(t.c), width: 6 });
      g.moveTo(CX + 20, armY[0]).lineTo(CX + 20, armY[1]).stroke({ color: hex(t.c), width: 6 });
      g.moveTo(CX + 20, armY[2]).lineTo(CX + 20, armY[3]).stroke({ color: hex(t.c), width: 6 });
    }
  }
  AudioManager.cue(CUE.WHOOSH);
  Tweens.to({ p: 0 }, { p: 1 }, { duration: 0.5, ease: "power2.inOut", onUpdate: (e) => redraw(e) });

  // seed slots (pills) pop in along the arm ends
  const slots = [];
  armY.forEach((y) => {
    [-1, 1].forEach((side) => {
      const s = new Graphics();
      s.roundRect(-90, -28, 180, 56, 14).fill({ color: hex(t.surface) }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
      s.x = CX + side * 380; s.y = y; s.scale.set(0);
      o.addChild(s); slots.push(s);
    });
  });
  slots.forEach((s, i) => Tweens.to(s.scale, { x: 1, y: 1 }, {
    duration: 0.3, delay: 0.45 + i * 0.05, ease: "back.out(2)",
    onComplete: () => AudioManager.cue(CUE.VOTE_TICK),
  }));

  return Tweens.delay(0.45 + slots.length * 0.05 + 0.3).then(() => {
    AudioManager.cue(CUE.REVEAL_STING);
    Shake.add(0.14);
    ctx?.particles?.burst?.(CX, CY, 60, t.a);
    Tweens.to(g, { alpha: 0 }, { duration: 0.25, ease: "power2.out" });
    slots.forEach((s) => Tweens.to(s, { alpha: 0 }, { duration: 0.25, ease: "power2.out" }));
    return Tweens.delay(0.26).then(o._done);
  });
}

// TEE K.O. — big ink blot blooms from center, 2-color print, halftone ripple.
function teeKoEnter({ root, ctx }) {
  const t = gt("tee_ko");
  const o = overlay(root);

  // an irregular blob path (ragged comic edges) drawn once, scaled from center
  function blobPath(g, color, R) {
    const pts = 14;
    g.moveTo(R, 0);
    for (let i = 1; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const rr = R * (0.78 + ((i * 7) % 5) * 0.06); // deterministic raggedness
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.closePath().fill({ color: hex(color) });
  }
  // secondary 2-color splat behind, offset
  const back = new Graphics(); blobPath(back, t.b, 360);
  back.x = CX + 12; back.y = CY + 10; back.scale.set(0.1);
  o.addChild(back);
  // primary ink blot
  const blot = new Graphics(); blobPath(blot, NEUTRAL.ink, 360);
  blot.x = CX; blot.y = CY; blot.scale.set(0.1);
  o.addChild(blot);
  // halftone ripple ring
  const ring = new Graphics();
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    ring.circle(Math.cos(a) * 200, Math.sin(a) * 200, 8).fill({ color: hex(t.a), alpha: 0.5 });
  }
  ring.x = CX; ring.y = CY; ring.scale.set(0.2); ring.alpha = 0.5;
  o.addChild(ring);

  AudioManager.cue(CUE.REVEAL_STING);
  Shake.add(0.18);
  Tweens.to(back.scale, { x: 1, y: 1 }, { duration: 0.45, delay: 0.06, ease: "back.out(2)" });
  Tweens.to(blot.scale, { x: 1, y: 1 }, { duration: 0.45, ease: "back.out(2)" });
  Tweens.to(ring.scale, { x: 2, y: 2 }, { duration: 0.5, ease: "power2.out" });
  Tweens.to(ring, { alpha: 0 }, { duration: 0.5, ease: "power2.out" });
  ctx?.particles?.burst?.(CX, CY, 40, t.a);

  return Tweens.delay(0.55).then(() => {
    AudioManager.cue(CUE.CROWD_OOH);
    // dissolve the ink frame to hand off to the scene
    Tweens.to(back, { alpha: 0 }, { duration: 0.3, ease: "power2.out" });
    return Tweens.to(blot, { alpha: 0 }, { duration: 0.3, ease: "power2.out", onComplete: o._done });
  });
}

const REVEALS = {
  fibbage: fibbageEnter,
  split_the_room: splitEnter,
  quixort: quixortEnter,
  survive_the_internet: surviveEnter,
  bracketeering: bracketeeringEnter,
  tee_ko: teeKoEnter,
};

// ─────────────────────────────────────────────────────────────────────────────
// PUBLIC API
// ─────────────────────────────────────────────────────────────────────────────

/** Dispatch to the per-game themed entrance. Returns a promise/tween. */
export function enterReveal(gid, opts) {
  const fn = REVEALS[gid];
  if (!fn) return Tweens.delay(0.01);
  return fn(opts);
}

/** boxMorph → per-game enterReveal, in sequence. Convenience helper. */
export function enterSequence(gid, opts) {
  return boxMorphReveal({ ...opts, gid }).then(() => enterReveal(gid, opts));
}
