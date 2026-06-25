// The lobby's JUGAR button, with a PER-GAME special effect on press. Each game's
// press detonates a themed micro-animation (Split = the button SHATTERS into shards,
// Fibbage = flashbulb, Quixort = compile-to-blocks, etc.) — all Tween-driven, no rAF —
// then fires pick_game so the engine morphs into the chosen game. Kept out of
// LobbyScene so the scene stays about layout. (LOBBY rework §6)
import { Container, Graphics } from "pixi.js";
import { hex, NEUTRAL } from "../../shared/theme.js";
import { centeredLabel } from "./ui.js";
import { Tweens } from "./tween.js";
import { AudioManager } from "../audio/AudioManager.js";
import { CUE } from "../../shared/protocol.js";
import { Shake } from "./Shake.js";

const W = 320, H = 96;
const rand = () => Math.random();
const srand = () => Math.random() * 2 - 1; // signed [-1,1]

// Build the gold-sticker JUGAR button for game theme `gt`. `opts`:
//   track(tween)  — register a tween so the scene kills it on exit (scene.track)
//   particles     — ctx.particles (burst FX)
//   onFire(gid)   — called to actually issue pick_game (fired right as fx starts)
//   gid           — game id (selects which effect plays)
export function makeJugarButton(gt, { track = (t) => t, particles = null, onFire = () => {}, gid = "" } = {}) {
  const c = new Container();
  const sh = new Graphics(); sh.roundRect(0, 8, W, H, 18).fill({ color: hex(NEUTRAL.ink) });
  const body = new Graphics(); body.roundRect(0, 0, W, H, 18).fill({ color: hex(gt.a) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
  c.addChild(sh, body);
  // a single Text, anchored at its true center → perfectly centered both axes
  const txt = centeredLabel("JUGAR", { font: gt.display, size: 56, fill: NEUTRAL.ink });
  txt.x = W / 2; txt.y = H / 2;
  c.addChild(txt);
  c._body = body; c._txt = txt; c._sh = sh;

  c.eventMode = "static"; c.cursor = "pointer";
  // press-in nudge (visual feedback only; the real effect runs on tap)
  c.on("pointerdown", () => { if (!c._fired) { body.y = 6; txt.y = H / 2 + 6; } });
  c.on("pointerup", () => { if (!c._fired) { body.y = 0; txt.y = H / 2; } });
  c.on("pointertap", () => {
    if (c._fired) return; c._fired = true;
    c.cursor = "default";
    body.y = 0; txt.y = H / 2;
    onFire(gid);                       // fire pick_game right as the effect starts
    playJugarFx(c, gt, gid, { track, particles });
  });
  return c;
}

// world-space center of the button (for particles, which live on a sibling fx layer)
function worldCenter(c) {
  const p = c.toGlobal({ x: W / 2, y: H / 2 });
  // particles layer shares the world's transform, so global == design-space here
  return p;
}

// Dispatch to the per-game effect. Each leaves the button (or its remains) on screen
// while the box-morph transition (other lane) swaps the scene.
function playJugarFx(c, gt, gid, env) {
  switch (gid) {
    case "split_the_room": return fxShatter(c, gt, env);
    case "fibbage":        return fxFlashbulb(c, gt, env);
    case "quixort":        return fxCompile(c, gt, env);
    case "survive_the_internet": return fxPageLoad(c, gt, env);
    case "bracketeering":  return fxBracketSplit(c, gt, env);
    case "tee_ko":         return fxInkStamp(c, gt, env);
    default:               return fxFlashbulb(c, gt, env);
  }
}

// ── split_the_room: BUTTON SHATTERS into angular shards that fall + spin + fade ──
function fxShatter(c, gt, { track, particles }) {
  const { _body: body, _txt: txt } = c;
  // hard freeze + 1px judder, then the crack rips down center, then shards fly apart.
  track(Tweens.to(c, { x: c.x + 1 }, { duration: 0.04, ease: "linear" }))
    .then(() => { c.x -= 1; });

  // a thin white crack down the vertical center, scaleY 0→1 from middle
  const crack = new Graphics();
  crack.rect(-2, -H / 2, 4, H).fill({ color: hex(NEUTRAL.cream) });
  crack.x = W / 2; crack.y = H / 2; crack.scale.set(1, 0);
  c.addChild(crack);

  track(Tweens.to(crack.scale, { y: 1 }, { duration: 0.08, ease: "power2.out" })).then(() => {
    // swap the solid button out for shards
    body.visible = false; txt.visible = false; crack.visible = false;
    AudioManager.cue(CUE.GLITCH_STAB);
    Shake.add(0.32); // sharp crack jolt
    if (particles) { const p = worldCenter(c); particles.burst(p.x, p.y, 22, gt.a); }

    // ~12 angular shards tiling the button rect (2 rows × 6 cols, jagged via offset)
    const COLS = 6, ROWS = 2, cw = W / COLS, ch = H / ROWS;
    for (let r = 0; r < ROWS; r++) {
      for (let cc = 0; cc < COLS; cc++) {
        const side = cc < COLS / 2 ? -1 : 1; // which half it belongs to
        const fill = (r + cc) % 2 === 0 ? gt.surface : gt.a;
        const sx = cc * cw, sy = r * ch;
        const jx = srand() * 10, jy = srand() * 6; // jagged inner edges
        const shard = new Graphics();
        shard.poly([
          sx, sy,
          sx + cw + jx, sy + jy,
          sx + cw, sy + ch,
          sx + jx * 0.5, sy + ch + jy * 0.5,
        ]).fill({ color: hex(fill) }).stroke({ color: hex(NEUTRAL.ink), width: 3 });
        // pivot each shard around its own centroid so rotation looks natural
        const px = sx + cw / 2, py = sy + ch / 2;
        shard.pivot.set(px, py); shard.x = px; shard.y = py;
        c.addChild(shard);
        // fly apart: half drifts left+down, half right+down, tumbling under "gravity"
        const dx = side * (200 + rand() * 120) + srand() * 40;
        const dy = 180 + rand() * 170;
        track(Tweens.to(shard, {
          x: shard.x + dx, y: shard.y + dy, rotation: srand() * 2.4,
        }, { duration: 0.5, ease: "power2.in" }));
        track(Tweens.to(shard.scale, { x: 0.7, y: 0.7 }, { duration: 0.5, ease: "power2.in" }));
        track(Tweens.to(shard, { alpha: 0 }, { duration: 0.5, delay: 0.1, ease: "power2.in" }));
      }
    }
  });
}

// ── fibbage: game-show flashbulb FLASH + spotlight cone + marquee bulb chase ──
function fxFlashbulb(c, gt, { track, particles }) {
  const { _body: body, _txt: txt } = c;
  // spotlight cone behind the button (tall thin triangle of gt.a, low alpha)
  const cone = new Graphics();
  cone.poly([W / 2, H / 2, W / 2 - 140, -640, W / 2 + 140, -640]).fill({ color: hex(gt.a) });
  cone.alpha = 0; c.addChildAt(cone, 0);
  track(Tweens.to(cone, { alpha: 0.28 }, { duration: 0.1, ease: "power2.out" }))
    .then(() => track(Tweens.to(cone, { alpha: 0 }, { duration: 0.3, ease: "power2.in" })));

  // seven marquee bulbs along the top edge, blink on left→right in a fast chase
  const bulbs = [];
  for (let i = 0; i < 7; i++) {
    const b = new Graphics(); b.circle(0, 0, 7).fill({ color: hex(gt.a) }).stroke({ color: hex(NEUTRAL.ink), width: 2 });
    b.x = 28 + i * ((W - 56) / 6); b.y = -10; b.alpha = 0.3; c.addChild(b); bulbs.push(b);
  }
  bulbs.forEach((b, i) => track(Tweens.to(b, { alpha: 1 }, { duration: 0.06, delay: i * 0.035, ease: "power2.out" })));

  // squash-then-pop as if a flashbulb fired under it
  track(Tweens.to(body.scale, { x: 1.12, y: 0.9 }, { duration: 0.07, ease: "power2.out" }))
    .then(() => track(Tweens.to(body.scale, { x: 1, y: 1 }, { duration: 0.22, ease: "back.out(2)" })));
  track(Tweens.to(txt.scale, { x: 1.12, y: 0.9 }, { duration: 0.07, ease: "power2.out" }))
    .then(() => track(Tweens.to(txt.scale, { x: 1, y: 1 }, { duration: 0.22, ease: "back.out(2)" })));

  // warm bulb-white flash disc blooming from the button center
  const flash = new Graphics(); flash.circle(0, 0, 90).fill({ color: hex("#fff7e6") });
  flash.x = W / 2; flash.y = H / 2; flash.scale.set(0); flash.alpha = 1; c.addChild(flash);
  track(Tweens.to(flash.scale, { x: 3.2, y: 3.2 }, { duration: 0.3, ease: "expo.out" }));
  track(Tweens.to(flash, { alpha: 0 }, { duration: 0.34, ease: "power2.out" }));
  Shake.add(0.18); // single soft flashbulb thump
  if (particles) { const p = worldCenter(c); particles.burst(p.x, p.y, 16, gt.a); }
}

// ── quixort: button COMPILES (green scanline) then dissolves into sort-blocks ──
function fxCompile(c, gt, { track, particles }) {
  const { _body: body, _txt: txt } = c;
  // label flickers like a terminal cursor (square-wave over ~0.12s)
  let flick = 0;
  track(Tweens.to({ k: 0 }, { k: 1 }, {
    duration: 0.12, ease: "linear",
    onUpdate: (e) => { const on = Math.floor(e * 4) % 2 === 0; if (on !== flick) { flick = on; txt.alpha = on ? 1 : 0.2; } },
    onComplete: () => { txt.alpha = 1; },
  }));
  AudioManager.cue(CUE.GLITCH_STAB);

  // green compile sweep top→bottom over the button
  const bar = new Graphics(); bar.rect(0, 0, W, 8).fill({ color: hex(gt.a) });
  bar.alpha = 0.8; bar.y = 0; c.addChild(bar);
  track(Tweens.to(bar, { y: H - 8 }, { duration: 0.22, ease: "linear" })).then(() => {
    bar.visible = false; body.visible = false; txt.visible = false;
    Shake.add(0.12); // small digital stutter on compile-complete
    if (particles) { const p = worldCenter(c); particles.burst(p.x, p.y, 14, gt.a); }

    // dissolve into 4 stacked sort-blocks (rounded bars in gt.a/gt.b/gt.c) that
    // glitch-offset then snap into order
    const cols = [gt.a, gt.b, gt.c, gt.a];
    const stack = new Container(); c.addChild(stack);
    for (let i = 0; i < 4; i++) {
      const bw = W - 40 - i * 8, bh = 16;
      const baseX = (W - bw) / 2, baseY = 8 + i * 22;
      const blk = new Graphics();
      blk.roundRect(0, 0, bw, bh, 6).fill({ color: hex(cols[i]) }).stroke({ color: hex(NEUTRAL.ink), width: 2 });
      blk.y = baseY; blk.x = baseX + (srand() * 8 + (i % 2 ? 8 : -8)); // glitch-offset
      stack.addChild(blk);
      track(Tweens.to(blk, { x: baseX }, { duration: 0.14, delay: i * 0.05, ease: "back.out" }));
    }
    stack.pivot.set(W / 2, H / 2); stack.x = W / 2; stack.y = H / 2; stack.scale.set(1.2);
    track(Tweens.to(stack.scale, { x: 1, y: 1 }, { duration: 0.18, ease: "back.out(2)" }));
  });
}

// ── survive_the_internet: page-load glitch (loading bar + RGB-split scanline tear) ──
function fxPageLoad(c, gt, { track, particles }) {
  const { _body: body, _txt: txt } = c;
  // skeuomorphic click-in depress
  track(Tweens.to(body.scale, { x: 0.97, y: 0.94 }, { duration: 0.06, ease: "power2.out" }))
    .then(() => track(Tweens.to(body.scale, { x: 1, y: 1 }, { duration: 0.18, ease: "back.out" })));

  // thin blue loading bar zipping across the top edge
  const bar = new Graphics(); bar.rect(0, 0, 1, 6).fill({ color: hex(gt.a) });
  bar.x = 0; bar.y = 0; c.addChild(bar);
  track(Tweens.to({ w: 0 }, { w: W }, {
    duration: 0.28, ease: "power2.out",
    onUpdate: (e, k) => { bar.width = Math.max(1, W * k); },
  }));

  // 2-3 horizontal RGB-split scanline tears: slice copies of the label shift ±px
  const tears = [];
  for (let i = 0; i < 3; i++) {
    const slice = new Graphics();
    const sy = 18 + i * 24;
    slice.rect(0, sy, W, 14).fill({ color: hex(gt.b), alpha: 0.5 });
    slice._baseX = 0; c.addChild(slice); tears.push(slice);
  }
  tears.forEach((slice, i) => {
    track(Tweens.to(slice, { x: slice._baseX + srand() * 14 }, {
      duration: 0.06, delay: i * 0.05, ease: "linear",
      onComplete: () => track(Tweens.to(slice, { x: slice._baseX }, { duration: 0.08, ease: "power2.out", onComplete: () => slice.destroy() })),
    }));
  });
  AudioManager.cue(CUE.GLITCH_STAB);
  Shake.add(0.1); // tiny glitch jitter (light retro-web vibe — keep gentle)
  if (particles) { const p = worldCenter(c); particles.burst(p.x, p.y, 10, gt.a); }
}

// ── bracketeering: button splits down a bracket line, halves slide apart, clack back ──
function fxBracketSplit(c, gt, { track, particles }) {
  const { _body: body, _txt: txt } = c;
  // vertical bracket line snaps down the center
  const line = new Graphics(); line.rect(-2, 0, 4, H).fill({ color: hex(gt.b) });
  line.x = W / 2; line.y = 0; line.scale.set(1, 0); c.addChild(line);
  track(Tweens.to(line.scale, { y: 1 }, { duration: 0.1, ease: "power2.out" }));

  // clone the button into two halves (left/right) by masking; simpler: split body+txt
  // into two Graphics rects + the centered label moves with its half. We fake the
  // cleave by sliding two solid half-rects out and back, with the real body underneath.
  const mkHalf = (sideLeft) => {
    const g = new Graphics();
    const hw = W / 2;
    g.roundRect(0, 0, hw, H, sideLeft ? 18 : 0)
      .fill({ color: hex(gt.a) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    g.x = sideLeft ? 0 : hw; g._baseX = g.x; c.addChild(g); return g;
  };
  const left = mkHalf(true), right = mkHalf(false);
  body.visible = false; txt.visible = false;

  track(Tweens.to(left, { x: left._baseX - 46, rotation: -0.06 }, { duration: 0.16, ease: "power2.out" }))
    .then(() => track(Tweens.to(left, { x: left._baseX, rotation: 0 }, { duration: 0.22, ease: "back.out(2)" })));
  track(Tweens.to(right, { x: right._baseX + 46, rotation: 0.06 }, { duration: 0.16, ease: "power2.out" }))
    .then(() => track(Tweens.to(right, { x: right._baseX, rotation: 0 }, { duration: 0.22, ease: "back.out(2)" }))
      .then(() => {
        // clack squash on reunion
        AudioManager.cue(CUE.REVEAL_STING);
        Shake.add(0.22);
        if (particles) { const p = worldCenter(c); particles.burst(p.x, p.y, 16, gt.a); }
        track(Tweens.to(c.scale, { x: 1.06, y: 0.94 }, { duration: 0.06, ease: "power2.out" }))
          .then(() => track(Tweens.to(c.scale, { x: 1, y: 1 }, { duration: 0.18, ease: "back.out(2)" })));
      }));
}

// ── tee_ko: ink-splat STAMP — squash + blooming ink blob + flung droplets ──
function fxInkStamp(c, gt, { track, particles }) {
  const { _body: body, _txt: txt } = c;
  // stamp squash then elastic settle
  track(Tweens.to(body.scale, { x: 1.14, y: 0.82 }, { duration: 0.07, ease: "power2.in" }))
    .then(() => track(Tweens.to(body.scale, { x: 1, y: 1 }, { duration: 0.26, ease: "elastic.out" })));
  track(Tweens.to(txt.scale, { x: 1.14, y: 0.82 }, { duration: 0.07, ease: "power2.in" }))
    .then(() => track(Tweens.to(txt.scale, { x: 1, y: 1 }, { duration: 0.26, ease: "elastic.out" })));

  // ink splat blooming from under the button (irregular blob, ink + accent under-spray)
  const splat = new Graphics();
  const spray = new Graphics();
  // build a ragged blob path
  const blob = (g, R, col, alpha) => {
    const pts = [];
    const N = 11;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const r = R * (0.78 + Math.random() * 0.44);
      pts.push(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.poly(pts).fill({ color: hex(col), alpha });
  };
  blob(spray, 120, gt.a, 0.9);
  blob(splat, 100, NEUTRAL.ink, 1);
  for (const s of [spray, splat]) { s.x = W / 2; s.y = H / 2 + 12; s.scale.set(0.2); }
  spray.alpha = 0; splat.alpha = 0;
  c.addChildAt(spray, 0); c.addChildAt(splat, 1);
  track(Tweens.to(spray.scale, { x: 1.25, y: 1.25 }, { duration: 0.22, ease: "back.out(2)" }));
  track(Tweens.to(spray, { alpha: 0.7 }, { duration: 0.3 }));
  track(Tweens.to(splat.scale, { x: 1.2, y: 1.2 }, { duration: 0.22, ease: "back.out(2)" }));
  track(Tweens.to(splat, { alpha: 0.85 }, { duration: 0.3 }));

  // flung droplets
  for (let i = 0; i < 6; i++) {
    const d = new Graphics(); d.circle(0, 0, 5 + rand() * 6).fill({ color: hex(NEUTRAL.ink) });
    d.x = W / 2; d.y = H / 2 + 12; c.addChild(d);
    track(Tweens.to(d, { x: d.x + srand() * 200, y: d.y + srand() * 150 }, { duration: 0.3, ease: "power2.out" }));
    track(Tweens.to(d, { alpha: 0 }, { duration: 0.3, ease: "power2.out", onComplete: () => d.destroy() }));
  }
  // label "pow" jitter — 3 quick rotation flips then reset
  let jt = 0;
  track(Tweens.to({ k: 0 }, { k: 1 }, {
    duration: 0.12, ease: "linear",
    onUpdate: (e) => { const phase = Math.floor(e * 3); if (phase !== jt) { jt = phase; txt.rotation = (phase % 2 ? 1 : -1) * 0.05; } },
    onComplete: () => { txt.rotation = 0; },
  }));
  AudioManager.cue(CUE.REVEAL_STING);
  Shake.add(0.26); // solid ink-thump
  if (particles) { const p = worldCenter(c); particles.burst(p.x, p.y, 18, gt.a); }
}
