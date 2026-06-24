# PixiJS TV-Engine Spec — Pablo Couso Roast Pack

> **What this is:** the architecture the main agent implements in `src/tv/`. It ports the *feel* of [JUICE_AND_ANIMATION_SPEC.md](../JUICE_AND_ANIMATION_SPEC.md) from Godot 4.7 to **PixiJS 8.6 (WebGL) + GSAP 3.12** in a fullscreen browser, driven by the authoritative server over `ws`. The TV is the **stage**; phones are buzzers (see protocol). The server tells the TV what phase/scene/cue to show; the TV owns 100% of render + juice.
>
> **Stack (locked, from `package.json`):** `pixi.js@^8.6`, `@pixi/sound@^6`, `gsap@^3.12`, `qrcode@^1.5`, ESM modules, Vite 6 bundler. **`@pixi/particle-emitter` is NOT a dependency** — we ship a lightweight pooled emitter instead (§5.3, with rationale).
>
> **Normative rule:** every constant, timing, and beat in [JUICE_AND_ANIMATION_SPEC.md](../JUICE_AND_ANIMATION_SPEC.md) is preserved verbatim here. Where Godot and Pixi disagree on *how*, this doc is the single source of truth for the Pixi *how*; the constants never change. Implement them, don't redesign them.

---

## 0. THE FEEL THESIS (unchanged from the juice spec)

The room is drunk, loud, and 3 meters from the TV. Every screen must:

1. **Read at TV distance** — legible to a tipsy 27-year-old across a living room (§13).
2. **Never flatline** — no static frame > `MAX_STATIC_SEC = 3.0`; every phase carries a low-amplitude idle (§11).
3. **Earn every reveal** — anticipation → payoff, always. No instant reveals: every reveal preceded by a **non-skippable `DRUMROLL_MIN_SEC = 2.0`–2.5s drumroll** and **held ≥ `REVEAL_HOLD_SEC = 1.5`s** (§4 Beats B/C).

North Star: *Pablo gets lovingly destroyed and the room never flatlines.* The juice **escalates through game 4 (Survive the Internet, laugh-peak), then deliberately softens** into the Australia heart-beat. Don't out-loud game 4 at the finale.

### Godot → Pixi translation table (the core porting decisions)

| Godot 4.7 concept | PixiJS 8 + GSAP equivalent |
|---|---|
| `create_tween()` / `tween_property` | `gsap.timeline()` / `gsap.to(displayObject, {...})` (GSAP mutates `.x`, `.scale.x`, `.alpha`, `.rotation`, filter uniforms) |
| `set_trans(TRANS_BACK).set_ease(EASE_OUT)` | `ease: "back.out(1.7)"` |
| `TRANS_EXPO` | `ease: "expo.out"` / `"expo.in"` |
| `TRANS_ELASTIC` (needle swing) | `ease: "elastic.out(1, 0.3)"` |
| `TRANS_BOUNCE` (crown drop) | `ease: "bounce.out"` |
| `TRANS_QUAD` `EASE_IN_OUT` (count-up, reorder) | `ease: "power2.inOut"` |
| `tween_method` (count-up) | `gsap.to(proxy, {val, onUpdate})` with a `{val}` proxy object |
| `tween_interval(1.5)` (the hold) | `tl.to({}, {duration: 1.5})` or `tl.addLabel(..., "+=1.5")` |
| `tween_callback` (frame-locked SFX) | `tl.call(fn, null, atTime)` — **the audio-sync contract (§9)** |
| `AnimationPlayer.speed_scale` ramp | `gsap.to(spinSprite, {/* drive a `rotationSpeed` via onUpdate */})` or `timeScale` on a looping tl |
| `GPUParticles2D` `one_shot` `explosiveness 0.98` | pooled `Emitter` burst (§5.3), all particles spawned same frame |
| `Camera2D.offset` trauma shake | shake the **`stage` (root `Container`) `.position`** each ticker frame (§5.2) |
| `material:shader_parameter/x` Value track | GSAP tween of `filter.resources.uniforms.uniforms.x` (Pixi 8 `Filter` uniform) |
| `CanvasLayer` shader at layer 10 | a `Filter[]` array on the active scene's root container (`scene.root.filters`) |
| `AudioStreamPlayer` + buses + sidechain | `@pixi/sound` + a 3-bus volume model + manual duck (§8) |
| `AudioStreamRandomizer` NO_REPEATS | `pickNoRepeat(variants)` helper (§8.4) |
| `get_tree().create_timer(7.0)` | `gsap.delayedCall(7.0, fn)` (respects global `timeScale`, pausable) |

> **GSAP over `PIXI.Ticker`-hand-rolled tweens, everywhere except the per-frame shake.** GSAP gives us labels, `timeScale`, `.kill()`, `onComplete`, and exact `tl.call(fn, null, t)` callbacks — which is how we honor the "fire SFX from the animation, never from playback-finished" contract (§9). The **only** per-frame hand-written motion is the trauma shake (§5.2), because it's stochastic noise, not an interpolation.

---

## 1. APP BOOTSTRAP — `src/tv/main.js` + `src/tv/core/App.js`

### 1.1 PIXI.Application init (Pixi 8 async API)

Pixi 8 changed init: `new Application()` then `await app.init(opts)` (NOT the v7 constructor-args form).

```js
// src/tv/core/App.js
import { Application } from "pixi.js";

export async function createApp() {
  const app = new Application();
  await app.init({
    preference: "webgl",          // WebGL (the brief's "Unity equivalent"); WebGPU later if stable
    background: "#0a0a0f",
    antialias: true,
    autoDensity: true,            // CSS size vs. buffer size handled for HiDPI
    resolution: Math.min(window.devicePixelRatio || 1, 2), // cap at 2 — 4K TV at dpr 1
    powerPreference: "high-performance",
    resizeTo: window,             // Pixi auto-resizes the renderer to the window
  });
  document.getElementById("stage").appendChild(app.canvas);
  return app;
}
```

### 1.2 Design-space + resize → 1080p / 4K

Author **everything in a fixed `1920×1080` design space** (matches every font/asset constant: `28/48/56px @1080p`). A single `world` container is scaled to fit the real viewport with letterboxing, so 1080p and 4K are byte-identical layouts and **fonts auto-double at 4K for free** (the scale does it — no separate 4K asset path).

```js
export const DESIGN = { w: 1920, h: 1080 };

export function layoutWorld(app, world) {
  const s = Math.min(app.renderer.width / DESIGN.w, app.renderer.height / DESIGN.h);
  world.scale.set(s);                                   // 1.0 @1080p, 2.0 @2160p
  world.x = (app.renderer.width  - DESIGN.w * s) / 2;   // center / letterbox
  world.y = (app.renderer.height - DESIGN.h * s) / 2;
}
// call on app.renderer.on("resize", ...) AND once at startup
```

All scenes, the shake container, the filter-fullscreen quad, and the particle layer live **under `world`**, so `world.scale` is the global "@1080p → @4K" multiplier. Filters that need pixel-space sizing (CRT scanline density, halftone dot pitch) read `world.scale.x` and multiply their `screenSize`/`pitch` uniform so the effect holds at any resolution (§3.7).

### 1.3 Fullscreen

```js
// host keypress (F or click) → requestFullscreen on the canvas's parent.
function goFullscreen() {
  const el = document.documentElement;
  (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
}
// listen for fullscreenchange → re-run layoutWorld (resizeTo handles the buffer).
```

The host launch flow: open the TV URL, press **F** for fullscreen, the lobby QR shows. (Phones never fullscreen — that's the controller, §protocol.)

### 1.4 The ticker (the single per-frame heartbeat)

One `app.ticker` callback drives the three things GSAP does *not*: the **trauma shake**, the **particle emitter pool update**, and **filter time uniforms** (scanline scroll, grain seed, neon pulse — anything driven by elapsed time rather than a tween).

```js
// in App.js, after createApp()
app.ticker.add((ticker) => {
  const dt = ticker.deltaMS / 1000;        // seconds, frame-rate independent
  Shake.update(dt, world);                 // §5.2 — writes world.position offset
  Particles.update(dt);                    // §5.3 — pooled emitter integration
  FilterClock.update(ticker.elapsedMS);    // §3.7 — feeds uTime to active filters
  SceneManager.current?.update?.(dt);      // §2 — per-scene idle motion
});
```

> GSAP runs on its own RAF internally; that's fine — Pixi renders on its ticker, GSAP mutates Pixi objects between renders. Do **not** gate GSAP on the Pixi ticker. One exception: when we want a *global* slow-mo on a peak beat we set both `gsap.globalTimeline.timeScale(x)` and leave Pixi at real-time (the shake/particles read `dt` so they self-scale if we ever also scale the ticker — we don't, by default).

---

## 2. SCENE BASE CLASS + SCENE MANAGER — `src/tv/core/Scene.js`, `SceneManager.js`

A **Scene** owns one `root` container, its own filter stack (the theme shader), its async asset load, and its lifecycle. The **SceneManager** holds the stack, runs the transition pipeline (§7), and routes incoming server messages to the current scene (§10).

### 2.1 `Scene` base class

```js
// src/tv/core/Scene.js
import { Container } from "pixi.js";

export class Scene {
  constructor(app, ctx) {
    this.app = app;
    this.ctx = ctx;                 // { world, audio, bus, theme, send } injected by manager
    this.root = new Container();
    this.root.sortableChildren = true;
    this._loaded = false;
    this._tweens = [];              // track GSAP tls so exit() can kill them
  }

  // Declare assets this scene needs; manager preloads via Assets.load (§6).
  static assetBundle() { return []; }      // ["split__dial","split__bg", ...]

  async load() {}                          // build display tree from loaded assets
  async enter(data) {}                     // Beat A title sting, start idle motion, BGM
  update(dt) {}                            // per-frame idle motion (NEVER-STATIC rule §11)
  onPhase(data) {}                         // S2C.PHASE for this scene's sub-state
  onTV(data) {}                            // S2C.TV render payload (the rich data)
  onCue(cue, args) {}                      // S2C.CUE fire-and-forget beat/sfx
  async exit() {                           // kill tweens, stop scene BGM, tear down
    this._tweens.forEach(t => t.kill());
    this._tweens.length = 0;
  }

  track(tl) { this._tweens.push(tl); return tl; }   // wrap every gsap.timeline()
}
```

### 2.2 `SceneManager`

```js
// src/tv/core/SceneManager.js
export class SceneManager {
  constructor(app, ctx) { this.app = app; this.ctx = ctx; this.current = null; }

  // The phase→scene map keyed off S2C.PHASE (§10).
  registry = {
    lobby:       () => new LobbyScene(this.app, this.ctx),
    game_select: () => new GameSelectScene(this.app, this.ctx),
    portal:      () => new PortalScene(this.app, this.ctx),
    scoreboard:  () => new ScoreboardScene(this.app, this.ctx),
    ceremony:    () => new CeremonyScene(this.app, this.ctx),
    // PHASE.GAME / PHASE.INTRO resolve to a per-game scene by `game` id:
    split_the_room: () => new SplitScene(this.app, this.ctx),
    fibbage:        () => new FibbageScene(this.app, this.ctx),
    quixort:        () => new QuixortScene(this.app, this.ctx),
    survive_the_internet: () => new SurviveScene(this.app, this.ctx),
    bracketeering:  () => new BracketScene(this.app, this.ctx),
    tee_ko:         () => new TeeKoScene(this.app, this.ctx),
  };

  async goTo(key, data, { transition = true, theme = null } = {}) {
    const next = this.registry[key]();
    next.themeKey = theme ?? key;                  // §3 theme lookup
    await Transition.run(this, this.current, next, data, transition); // §7 pipeline
  }
}
```

`Transition.run` does the black-wipe → swap-at-full-black → portal/theme apply → wipe-out → Beat A sequence (§7). The manager never swaps a scene *visibly*; the wipe always covers it (juice spec §10.3: "theme switches go through a black wipe ≥ 0.5s so the room's eyes reset").

### 2.3 Async asset load per scene

Each scene declares `static assetBundle()`; the manager registers all bundles once at startup (`Assets.addBundle`), and `goTo` `await Assets.loadBundle(key)` **while the wipe is black** so nothing pops in unloaded (§6). The Portal's 7.0s hold is the cover for any heavier next-game load.

---

## 3. THE 7 PER-GAME THEMES — `src/tv/themes/`

A **Theme** is a plain object: palette (keyed to the ASSET_MANIFEST), heading font, body font, and a **filter stack factory** (the Pixi port of each Godot shader). One theme per game + Portal = 7. The active theme's `makeFilters()` returns the `Filter[]` applied to the current scene's `root` (and/or a fullscreen post quad, §3.7).

### 3.1 Theme registry (palettes verbatim from ASSET_MANIFEST)

```js
// src/tv/themes/index.js
export const THEMES = {
  portal: {
    name: "Farewell Neon Party",
    palette: { a: 0xFF0055, b: 0x00FFCC, bg: 0x111111, ink: 0xF1F1F1 }, // pink/cyan/charcoal
    headingFont: "Lilita One", bodyFont: "Montserrat",
    makeFilters: () => [Filters.scanlineLite()],            // baseline (home base)
    music: "portal__music_lobby",
  },
  fibbage: {
    name: "70s Lounge",
    palette: { a: 0xD4AF37, b: 0x8B4513, bg: 0xFDF5E6, ink: 0x2b1d10 }, // mustard/brown/old-lace
    headingFont: "Shrikhand", bodyFont: "Montserrat",
    makeFilters: () => [Filters.filmGrain({ sepia: 0.55, grain: 0.18 })],
    music: "fibbage__music",
  },
  split_the_room: {
    name: "Twilight-Zone Sci-fi",
    palette: { a: 0x9370DB, b: 0x20B2AA, bg: 0x2F4F4F, ink: 0xF1F1F1 }, // purple/sea-green/slate
    headingFont: "Courier Prime", bodyFont: "Montserrat",
    makeFilters: () => [Filters.crt({ scanIntensity: 0.5, curvature: 0.12, aberration: 0.0 })], // medium
    music: "split__music",
  },
  quixort: {
    name: "Hacker Terminal",
    palette: { a: 0x39FF14, b: 0xC0C0C0, bg: 0x000000, ink: 0x39FF14 }, // neon-green/silver/black
    headingFont: "VT323", bodyFont: "Montserrat",
    makeFilters: () => [Filters.crt({ scanIntensity: 0.85, curvature: 0.18, aberration: 0.6 })], // heaviest + chroma
    music: "quixort__music",
  },
  survive_the_internet: {
    name: "Y2K / Vaporwave",
    palette: { a: 0xFF6AD5, b: 0x42D9C8, bg: 0x2a0d3a, ink: 0xF1F1F1 }, // hot-pink/aqua/purple
    headingFont: "Comic Neue", bodyFont: "Montserrat",
    makeFilters: () => [Filters.y2k({ scanIntensity: 0.2, chroma: 0.15 })], // light
    music: "survive__music",
  },
  bracketeering: {
    name: "Sports Arena",
    palette: { a: 0xFF4500, b: 0x1E90FF, bg: 0x05060a, ink: 0xF1F1F1 }, // orange-red/dodger-blue/black
    headingFont: "Anton", bodyFont: "Montserrat",
    makeFilters: () => [Filters.neonGridPulse({ color: 0x1E90FF })],
    music: "bracket__music",
  },
  tee_ko: {
    name: "Anime / Comic",
    palette: { a: 0xFFFF00, b: 0xFF0000, bg: 0xFFFFFF, ink: 0x101010 }, // yellow/red/white halftone
    headingFont: "Bangers", bodyFont: "Montserrat",
    makeFilters: () => [Filters.halftone({ pitch: 6.0, angle: 0.3 })],   // CC0 GLSL port
    music: "teeko__music",
  },
};
```

> **`ink` = `0xF1F1F1`, never pure white** (juice spec §13.2: pure `#FFFFFF` vibrates on TV overscan). Fibbage/Tee K.O. use dark ink on their light backgrounds.

### 3.2 Map every Godot effect → a Pixi `Filter`

Pixi 8 filters: extend `Filter` with a GLSL/WGSL `gpuProgram`/`glProgram` and a `resources.uniforms` group. Time-driven uniforms (`uTime`) are fed by `FilterClock` on the ticker (§3.7); tween-driven uniforms (intensity ramps, aberration spikes) are mutated by GSAP. **Which need a custom fragment shader is called out per row.**

| Godot effect | Pixi port | Custom GLSL fragment shader? | Source |
|---|---|---|---|
| `shaders/crt` (scanline + curvature) | `Filters.crt()` — custom `Filter` | **YES** — custom GLSL (port the godotshaders.com CRT MIT/CC0 shader to WebGL2 `#version 300 es`) | ASSET_MANIFEST §0 `shaders/crt` |
| chromatic aberration (Quixort heaviest, Survive light) | a `chroma` uniform **inside the same CRT/Y2K shader** (sample R/G/B at offset UVs) — cheaper than a 2nd pass | **YES** (same shader; one extra uniform) | juice spec §6 Quixort |
| scanline scroll | `uTime`-driven `fract()` band offset in the CRT shader | **YES** (same shader) | — |
| `shaders/scanline_lite` (portal baseline) | `Filters.scanlineLite()` — CRT shader at low `scanIntensity`, no curvature/chroma | reuse CRT shader w/ light uniforms | ASSET_MANIFEST §0 |
| film grain (Fibbage sepia) | `Filters.filmGrain()` — custom `Filter`: hash-noise * `grain` + sepia matrix; `uTime` reseeds | **YES** — custom GLSL (small) | ASSET_MANIFEST §2 |
| halftone (Tee K.O.) | `Filters.halftone()` — port the **CC0 godotshaders halftone** to GLSL: luminance → dot size on a rotated grid | **YES** — custom GLSL (port the CC0 shader) | ASSET_MANIFEST §7, juice spec §10 |
| neon-grid pulse (Bracketeering) | `Filters.neonGridPulse()` — custom `Filter`: perspective grid lines, brightness pulses on `uTime`; OR draw the grid as `Graphics` + a cheap glow filter | **YES (custom)** *or* `Graphics` grid + bloom — implementer's call; default to the custom shader for the moving sweep | ASSET_MANIFEST §6 |
| Y2K (Survive) | `Filters.y2k()` — light scanline + slight chroma + subtle barrel; reuse CRT shader at low intensity + a pink/aqua tint uniform | reuse CRT shader (light preset) | ASSET_MANIFEST §5 |
| glow / bloom (neon accents, crown) | **`AdvancedBloomFilter` from `pixi-filters`** if added, else a 2-pass blur+additive in our own `Filters.bloom()` | optional dep | juice accent |

> **Decision: ONE custom CRT shader, parameterized.** Split (medium), Quixort (heaviest + chroma), Survive (Y2K light), Portal (scanline_lite) are all the *same* GLSL `Filters.crt()` with different `scanIntensity` / `curvature` / `aberration` / `tint` uniforms. Film grain, halftone, and neon-grid-pulse are **3 separate custom shaders** (different math). Total custom fragment shaders to author: **4** (CRT-family, film-grain, halftone, neon-grid). All `#version 300 es` GLSL (WebGL2), with a WGSL twin only if/when we flip `preference` to WebGPU.

### 3.3 Custom CRT `Filter` skeleton (Pixi 8 uniform model)

```js
// src/tv/themes/filters/crt.js
import { Filter, GlProgram } from "pixi.js";
import vertex from "./_fullscreen.vert?raw";
import fragment from "./crt.frag?raw";          // the custom GLSL (CRT + scanline + chroma)

export function crt({ scanIntensity = 0.5, curvature = 0.12, aberration = 0.0, tint = [1,1,1] } = {}) {
  const f = new Filter({
    glProgram: GlProgram.from({ vertex, fragment }),
    resources: {
      crtUniforms: {
        uScan:       { value: scanIntensity, type: "f32" },
        uCurvature:  { value: curvature,     type: "f32" },
        uAberration: { value: aberration,    type: "f32" },
        uTime:       { value: 0,             type: "f32" },   // fed by FilterClock §3.7
        uTint:       { value: tint,          type: "vec3<f32>" },
        uRes:        { value: [1920, 1080],  type: "vec2<f32>" },
      },
    },
  });
  return f;
}
// GSAP target for ramps: f.resources.crtUniforms.uniforms.uScan / .uAberration
```

The Godot "ramp shader uniform in" (juice §10.3 `_ramp_shader_in`) becomes:

```js
// transition: ramp the incoming CRT in instead of snapping (juice §10.3)
gsap.fromTo(filter.resources.crtUniforms.uniforms,
  { uScan: 0 }, { uScan: 0.5, duration: 0.6, ease: "power2.out" });
```

The Quixort wrong-placement **chromatic-aberration spike then decay** (juice §6) is a GSAP keyframe on `uAberration`: `0.6 → 1.4 → 0.6` over 0.4s + `glitch_stab` cue (§9).

### 3.4 Fonts

Load all 7 heading fonts + Montserrat body via `@font-face` in `index.html` AND register with Pixi's `Assets` so `Text`/`BitmapText` can resolve them. For the **hero numbers and scoreboard** (`56px`, animated count-ups) prefer **`BitmapText`** (a `BitmapFont` baked per heading font) — far cheaper than re-rasterizing a `Text` every count-up frame. Body/prompt copy that doesn't animate per-frame can stay as `Text`.

### 3.5 Type scale (constants preserved, @1080p design space)

```js
export const TYPE = {
  body:  28,   // FONT_BODY_MIN_PX
  hero:  48,   // FONT_HERO_MIN_PX
  score: 56,   // FONT_SCORE_MIN_PX
};
// these are px in the 1920×1080 design space; world.scale doubles them at 4K automatically (§1.2)
```

### 3.6 TV-distance guards baked into the theme layer (juice §13)

- No stroke thinner than **2px** (design space) on any themed element.
- Test every filter at intensity **ON** (the CRT/halftone must never drop body text below 28px legibility) — a `?debugFilters=off` query flag toggles filters for A/B, but the ship default is ON.
- Contrast: themed text uses `ink` (`0xF1F1F1` / dark), never raw white.

### 3.7 `FilterClock` — the time-uniform pump

```js
// src/tv/core/FilterClock.js — one place feeds uTime to every active filter
export const FilterClock = {
  filters: new Set(),
  register(f, key = "uTime") { this.filters.add([f, key]); },
  clear() { this.filters.clear(); },
  update(elapsedMS) {
    const t = elapsedMS / 1000;
    for (const [f, key] of this.filters) {
      const u = Object.values(f.resources)[0]?.uniforms;
      if (u && key in u) u[key] = t;
    }
  },
};
```

`FilterClock` is the **never-static guarantee for "Read/prompt" phases** (juice §11): even a still prompt screen has a live scanline scroll / grain reseed / grid pulse running off `uTime`, so the shader-at-rest *is* motion.

---

## 4. SHOWRUNNER BEAT LIBRARY (A–F) — `src/tv/beats/`

Each beat is a **factory returning a GSAP timeline** (so callers can `await tl` via `tl.then()`, chain, or sequence), reusable by every scene. All constants from the juice APPENDIX (§14). Every beat that fires SFX does so via `tl.call(...)` at the exact frame (§9), never on audio "finished."

### Beat A — Title sting (`beats/titleSting.js`)

Slam the theme logo with overshoot + ~60-particle burst + small trauma + theme sting. 1.0–2.0s. Fired after the Portal interstitial and on GameSelect tile confirm.

```js
export function titleSting({ logo, particles, shake, audio, theme }) {
  logo.scale.set(1.4); logo.alpha = 0;
  const tl = gsap.timeline();
  tl.to(logo.scale, { x: 1, y: 1, duration: 0.5, ease: "back.out(2)" }, 0)
    .to(logo,       { alpha: 1, duration: 0.25 }, 0)
    .call(() => {
      particles.burst(logo.x, logo.y, 60, theme.palette.a);   // §5.3
      shake.add(SHAKE_TRAUMA_SMALL);                           // §5.2
      audio.cue("reveal_sting");                               // theme sting
    }, null, 0.5);                                             // exactly at the overshoot landing
  return tl;
}
```

### Beat B — Drumroll (`beats/drumroll.js`) — **NON-SKIPPABLE, ≥ 2.0s**

Looping spin/vibrate that ramps in intensity; the `drumroll` bed ramps with it; precedes every Beat C / crown / scoreboard rank-change.

```js
export function drumroll({ target, audio }, duration = 2.2) {
  duration = Math.max(duration, DRUMROLL_MIN_SEC);             // 2.0 floor — non-skippable
  audio.cue("drumroll");
  const tl = gsap.timeline();
  // visual "speed_scale 1→3": ramp a vibration amplitude + a tightening (spotlight iris / card jitter)
  const proxy = { amp: 1 };
  tl.to(proxy, {
    amp: 3, duration, ease: "power2.in",
    onUpdate: () => {                                          // jitter the reveal target, rising
      target.x = target._baseX + (Math.random()*2-1) * proxy.amp;
      target.y = target._baseY + (Math.random()*2-1) * proxy.amp;
    },
  });
  tl.call(() => { target.x = target._baseX; target.y = target._baseY; });
  return tl;   // caller awaits before Beat C — the state machine cannot skip this
}
```

> **Non-skippability is enforced in the scene state machine, not the UI:** the reveal sub-state holds for `drumroll(...).duration()` before accepting the server's reveal-advance; an early `S2C.PHASE` for the next sub-state is queued, not applied, until the drumroll tl completes (§10.4).

### Beat C — Answer reveal (`beats/answerReveal.js`) — **hold ≥ 1.5s**

Drumroll → text SLAM (scale 1.3→1.0 `back.out`) + small trauma + optional `crowd_ooh` → **`REVEAL_HOLD_SEC` hold where nothing else moves** → attribution slides up.

```js
export async function answerReveal({ label, attribution, particles, shake, audio, roastHit }) {
  await drumroll({ target: label, audio }).then();            // Beat B (non-skippable)
  label.text = /* payload */; label.scale.set(1.3);
  audio.cue("reveal_sting");                                  // "ba-dum"
  const tl = gsap.timeline();
  tl.to(label.scale, { x: 1, y: 1, duration: 0.35, ease: "back.out(2)" }, 0)
    .call(() => { shake.add(SHAKE_TRAUMA_SMALL); if (roastHit) audio.cue("crowd_ooh"); }, null, 0)
    .to({}, { duration: REVEAL_HOLD_SEC })                    // 1.5s HOLD — nothing else animates
    .fromTo(attribution, { y: attribution.y + 30, alpha: 0 },
                          { y: attribution.y, alpha: 1, duration: 0.4, ease: "back.out(1.7)" });
  return tl.then();                                           // resolves after the attribution payoff
}
```

### Beat D — Scoreboard drama (`beats/scoreboard.js`)

Count-ups (the drama), rows slide to new rank with a **leader-lands-last stagger**, green ▲ / red ▼ delta arrows, **Pablo's row tagged 💀/🇦🇺** keyed off `roster.find(p => p.isPablo)` (the protocol `isPablo` flag — never name-match). Designed for ≤ 8 rows (`LIMITS.MAX_PLAYERS`); >8 → 2-column.

```js
export function countUp(bmText, from, to) {                   // tween_method port
  const p = { v: from };
  return gsap.to(p, { v: to, duration: 0.8, ease: "power2.out",
    onUpdate: () => bmText.text = String(Math.round(p.v)) });
}
export function reorderRows(cards, ROW_H) {                   // leader lands last
  const tl = gsap.timeline();
  cards.forEach((c, i) => {
    tl.to(c, { y: i * ROW_H, duration: 0.5, ease: "power2.inOut" }, i * 0.25); // stagger
  });
  return tl;
}
```

### Beat E — Crown / winner (`beats/crown.js`) — the biggest moment

**200-particle** confetti burst, crown drops with `bounce.out`, `SHAKE_TRAUMA_BIG` (the only routine big-trauma use), `win_fanfare` on the **first** crown frame.

```js
export function crown({ winnerCard, crownSprite, particles, shake, audio, theme }) {
  particles.burst(winnerCard.x, winnerCard.y - 60, CONFETTI_COUNT, theme.palette.a); // 200
  audio.cue("win_fanfare");
  shake.add(SHAKE_TRAUMA_BIG);                                // 0.8
  crownSprite.y = winnerCard.y - 200; crownSprite.visible = true;
  return gsap.to(crownSprite, { y: winnerCard.y - 90, duration: 0.6, ease: "bounce.out" });
}
```

### Beat F — Pablo roast beat (`beats/pabloRoast.js`) — the signature beat

Dim everyone else to `alpha 0.3`, pulse Pablo's card border in the theme accent (looping for the 2–3s hold), animate the 🇦🇺 flag, optionally pop the mascot's `roast_beat` (§6), `crowd_ooh`. Keyed off the `isPablo` roster flag.

```js
export function pabloRoast({ cards, pabloCard, border, mascot, audio, theme }) {
  audio.cue("crowd_ooh");
  const tl = gsap.timeline();
  cards.filter(c => c !== pabloCard).forEach(c => tl.to(c, { alpha: 0.3, duration: 0.3 }, 0));
  tl.to(pabloCard.scale, { x: 1.08, y: 1.08, duration: 0.3, ease: "back.out(1.7)" }, 0);
  tl.to(border, { /* tint */ alpha: 1, duration: 0.4, yoyo: true, repeat: 5,
                  ease: "sine.inOut" }, 0);                   // border pulse for the hold
  mascot?.play("roast_beat");                                 // §6 one-shot
  return tl;
}
```

> **Pablo detection (decided):** the TV identifies Pablo via the `isPablo` flag on the `S2C.ROSTER` player record (the host sets it at lobby). Every Beat F and every 💀/🇦🇺 tag reads that flag. Never a name-match.

---

## 5. SHARED JUICE PRIMITIVES — `src/tv/core/`

### 5.1 Where they live

`Shake.js` (trauma), `Particles.js` (pooled emitter), `TimerBar.js`, plus the beat factories above. Built first; every scene calls them.

### 5.2 Trauma shake — `core/Shake.js` (port of the Godot trauma model)

Godot wrote `Camera2D.offset` each frame. Pixi has no camera → **offset the `world`/`stage` `.position` each ticker frame**, squared falloff, capped at `SHAKE_MAX_OFFSET = 40px` (design space, so it's a real 40px @1080p and scales with `world.scale` at 4K — consistent *perceived* impact). Self-zeros at trauma 0 (no idle jitter).

```js
// src/tv/core/Shake.js
const TRAUMA_DECAY = 1.8;          // units/sec  (juice APPENDIX)
const SHAKE_MAX_OFFSET = 40.0;     // px ceiling  (juice APPENDIX)
let trauma = 0, baseX = 0, baseY = 0;

export const Shake = {
  add(amount) { trauma = Math.min(trauma + amount, 1); },        // SHAKE_TRAUMA_BIG 0.8 / SMALL 0.3
  bindBase(x, y) { baseX = x; baseY = y; },                      // world's letterbox origin (§1.2)
  update(dt, world) {
    if (trauma > 0) {
      trauma = Math.max(trauma - TRAUMA_DECAY * dt, 0);
      const s = trauma * trauma;                                  // squared falloff
      world.x = baseX + (Math.random()*2-1) * SHAKE_MAX_OFFSET * s * world.scale.x;
      world.y = baseY + (Math.random()*2-1) * SHAKE_MAX_OFFSET * s * world.scale.x;
    } else { world.x = baseX; world.y = baseY; }
  },
};
// presets: SHAKE_TRAUMA_BIG = 0.8 (crown/super-split/peak), SHAKE_TRAUMA_SMALL = 0.3 (answer slam, close-race tick)
```

> `bindBase` must be re-called from `layoutWorld` on every resize (the letterbox origin moves). The shake reads `world.scale.x` so 40px stays 40 *design* px at any res. Never exceed 40px — it nauseates a drunk room (juice §13.3).

### 5.3 Particle bursts — `core/Particles.js` (POOLED, lightweight)

**Decision: ship a lightweight pooled emitter, NOT `@pixi/particle-emitter`.**
- **Why not the lib:** `@pixi/particle-emitter` is **not in `package.json`** and adds a config-heavy API for what we need — exactly two presets: a **200-particle one-shot confetti** (`CONFETTI_COUNT`) and a **24-particle accent puff** (`ACCENT_PUFF_COUNT`). Both are `one_shot, explosiveness 0.98` (all spawned the same frame), which is the *simplest* emitter case. Pulling the dep buys complexity (gravity graphs, spawn shapes) we won't use.
- **Why pooled + custom:** one pre-allocated pool of `Sprite`s (or a single `ParticleContainer` for batched draw), reused via `restart()`-style reset — the direct analog of the juice spec's "one pooled `GPUParticles2D` per effect type, `restart()` to re-fire, don't instance per burst" (§8 perf guard). Integrated on the **app ticker** (§1.4), not GSAP — particle physics is per-frame, not an interpolation.

```js
// src/tv/core/Particles.js
import { ParticleContainer, Sprite, Texture } from "pixi.js";

const POOL = 256;                       // ≥ CONFETTI_COUNT (200) headroom
export class Particles {
  constructor(parent, tex = Texture.WHITE) {
    this.box = new ParticleContainer({ dynamicProperties: { position: true, rotation: true, color: true } });
    parent.addChild(this.box);
    this.pool = Array.from({ length: POOL }, () => {
      const s = new Sprite(tex); s.anchor.set(0.5); s.visible = false; this.box.addChild(s); return s;
    });
    this.live = [];                     // {sprite, vx, vy, life, spin}
  }
  burst(x, y, count, colorHex) {        // confetti(200) / accentPuff(24); explosiveness=0.98 => same frame
    let spawned = 0;
    for (const s of this.pool) {
      if (s.visible || spawned >= count) continue;
      const a = Math.random() * Math.PI * 2, sp = 220 + Math.random()*520;   // spread ~45° feel via velocity fan
      s.visible = true; s.x = x; s.y = y; s.tint = colorHex; s.alpha = 1;
      s.scale.set(0.4 + Math.random()*0.8);
      this.live.push({ s, vx: Math.cos(a)*sp, vy: Math.sin(a)*sp - 300, life: 1.6, spin: (Math.random()-0.5)*12 });
      spawned++;
    }
  }
  update(dt) {                          // ticker-driven integration (gravity + fade)
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i]; p.vy += 1400 * dt; p.life -= dt;
      p.s.x += p.vx*dt; p.s.y += p.vy*dt; p.s.rotation += p.spin*dt;
      p.s.alpha = Math.max(p.life / 1.6, 0);
      if (p.life <= 0) { p.s.visible = false; this.live.splice(i, 1); }
    }
  }
}
export const ACCENT_PUFF_COUNT = 24, CONFETTI_COUNT = 200;
```

> Presets: **crown / super-split confetti = 200** (Beat E); **vote-land / answer-lock accent puff = 24**. If a future perf pass shows `Sprite`-per-particle is heavy at 4K, swap the inner draw to a single `Mesh` with instanced quads — the `burst/update` API stays identical (callers don't change).

### 5.4 Timer bar — `core/TimerBar.js`

Smooth, frame-rate-independent countdown via **a single GSAP tween of a fill value** (not per-frame decrement), drives the `countdown_30` bed, color-shifts to alarm `#FF4500` at 10s left, and **pulses + adds `SHAKE_TRAUMA_SMALL` on the final 3 ticks**. The draining bar *is* the never-static carrier for timed phases (§11).

```js
export class TimerBar {
  start(seconds) {                      // bar is a Graphics rect or a Sprite mask
    const p = { v: seconds };
    audio.cue("countdown_30");          // 136 BPM Jeopardy loop
    const tl = gsap.timeline();
    tl.to(p, { v: 0, duration: seconds, ease: "none", onUpdate: () => this.setFill(p.v / seconds) });
    tl.to(this.fillSprite, { tint: 0xFF4500, duration: 0.3 }, seconds - 10);   // alarm shift
    for (let t = 3; t >= 1; t--)        // last-3s urgency
      tl.call(() => { this.pulse(); Shake.add(SHAKE_TRAUMA_SMALL); }, null, seconds - t);
    return tl;
  }
}
```

### 5.5 The split-needle elastic swing — `games/split/Needle.js`

The pack's signature moment, ported exactly. Needle vibrates ±3° during the drumroll, then **swings with `elastic.out` overshoot + settle** to `target = lerp(-60°, +60°, no_pct/100)` while SÍ/NO % **count up in parallel**, hold ≥1.5s, then the **Super Split branch** (dead-even) fires the full Beat E (200 particles, `SHAKE_TRAUMA_BIG`, `win_fanfare`, "¡SUPER SPLIT!" slam) — the 1000-pt money moment, as big as a crown.

```js
export async function revealSplit({ needle, siLbl, noLbl, fx, audio, shake, theme }, siPct, noPct, superSplit) {
  await drumroll({ target: needle, audio }, 2.2).then();          // Beat B; needle jitters ±3° via the proxy
  const targetRad = lerp(-Math.PI/3, Math.PI/3, noPct / 100);     // -60°..+60°, 0 = perfect 50/50
  const p = { v: 0 };
  const tl = gsap.timeline();
  tl.to(needle, { rotation: targetRad, duration: 1.1, ease: "elastic.out(1, 0.3)" }, 0)  // the swing
    .to(p, { v: noPct, duration: 1.1, ease: "power2.out",
             onUpdate: () => { noLbl.text = `${Math.round(p.v)}%`; siLbl.text = `${100-Math.round(p.v)}%`; } }, 0)
    .to({}, { duration: REVEAL_HOLD_SEC });                        // hold
  if (superSplit) tl.call(() => {
    fx.burst(needle.x, needle.y, CONFETTI_COUNT, theme.palette.a); // 200
    shake.add(SHAKE_TRAUMA_BIG); audio.cue("win_fanfare");
    slamBanner("¡SUPER SPLIT!");                                   // Beat C slam, SUPER_SPLIT_PTS = 1000
  });
  return tl.then();
}
```

During the whole reveal the CRT scanline stays on; **ramp `uScan` up ~15% during the drumroll** (a GSAP tween of `filter.resources.crtUniforms.uniforms.uScan`) for extra lean-in (juice §5.3).

### 5.6 The never-static (< 3.0s) rule — `MAX_STATIC_SEC = 3.0`

Every scene's `update(dt)` MUST keep something moving. The carriers, per phase (juice §11):

| Phase | Carrier in Pixi |
|---|---|
| Lobby / waiting | mascot `idle` loop + roster-card breathing tween + QR shimmer |
| Read / prompt | the active theme filter's `uTime` scroll (FilterClock §3.7) + MC voice + bg drift tween |
| Write / vote (timed) | `TimerBar` draining (a continuous GSAP tween) + bg bed |
| Reveal hold (1.5s) | the held frame is < 3.0s by design — the only intentional near-still, bounded |
| Scoreboard | count-ups + delta arrows + between-reveal row breathing |
| Portal | hue-drift bg + breathing wordmark + mascot idle |

If a scene has nothing else, it runs a 1.0↔1.02 breathing scale `yoyo: true, repeat: -1` tween on its hero element. **There is no frozen frame in this pack** — assert it in dev with a `?staticGuard` overlay that flashes red if no display-object transform changed for > 3.0s.

---

## 6. ASSET LOADING — `src/tv/core/Assets.js`

Pixi 8 `Assets`: register bundles once, load per-scene during the black wipe.

```js
import { Assets } from "pixi.js";

export async function registerBundles() {
  Assets.addBundle("global", { /* sfx OGGs (§8), shared ui, fonts, qr */ });
  Assets.addBundle("split_the_room", { split__bg:"...", split__dial:"...", split__music:"..." });
  // ...one bundle per scene, keyed to ASSET_MANIFEST slot names (<game>__<slot>)
  await Assets.loadBundle("global");                 // SFX pre-warm + fonts up front
}
// SceneManager.goTo awaits Assets.loadBundle(key) AT FULL BLACK during the wipe (§7)
```

Placeholders ship in `content/assets/placeholders/` under the same slot names, so every scene loads today with stand-ins; real Pablo media / CC0 drops swap by replacing the file behind the slot key (ASSET_MANIFEST §"Build order note").

---

## 7. TRANSITION PIPELINE — `src/tv/core/Transition.js`

The Godot pipeline ported 1:1: **black wipe in (≥0.5s) → swap theme/filters + load assets at FULL BLACK → Portal interstitial 7.0s → wipe out → Beat A title sting.** The wipe is a fullscreen black `Graphics`/`Sprite` on the **top-most layer (above `world`)** so the shake never moves it.

```
PHASE.GAME ends
  └─▶ wipeIn()  0.5s (WIPE_DURATION, expo)  + whoosh_transition cue (§9)   [OUTRO]
        └─▶ at full black: oldScene.exit(); Assets.loadBundle(next);
              apply next.theme filters to next.root; FilterClock.register(...)
              └─▶ Portal interstitial plays 7.0s (PORTAL_DURATION)  [mascot idle + synthwave]
                    └─▶ wipeOut() 0.5s (expo) + theme INTRO sting cue   [INTRO]
                          └─▶ next scene Beat A (titleSting §4)
```

```js
// src/tv/core/Transition.js
export const Transition = {
  async run(mgr, oldScene, nextScene, data, useWipe = true) {
    if (useWipe) await wipeIn();                       // 0.5s black, ease expo; audio.cue("whoosh_transition")
    await oldScene?.exit();
    FilterClock.clear();
    await Assets.loadBundle(nextScene.themeKey);       // load AT FULL BLACK — nothing pops in
    nextScene.themeRef = THEMES[nextScene.themeKey];
    await nextScene.load();
    nextScene.root.filters = nextScene.themeRef.makeFilters();       // §3 — swap shader stack here
    nextScene.root.filters.forEach(f => FilterClock.register(f));
    mgr.ctx.world.addChild(nextScene.root); mgr.current = nextScene;
    // (Portal interstitial: only between GAMES — handled by routing PHASE.PORTAL as its own scene, §10)
    if (useWipe) await wipeOut();                      // 0.5s reveal; cue theme INTRO sting
    rampShadersIn(nextScene.root.filters);             // §3.3 — uScan 0→rest, no snap
    await nextScene.enter(data);                       // Beat A title sting
  },
};
```

### 7.1 `wipeIn` / `wipeOut`

```js
async function wipeIn() {
  black.alpha = 0; audio.cue("whoosh_transition");
  return gsap.to(black, { alpha: 1, duration: WIPE_DURATION, ease: "expo.in" }).then(); // 0.5s
}
async function wipeOut() { return gsap.to(black, { alpha: 0, duration: WIPE_DURATION, ease: "expo.out" }).then(); }
```

The swap **must** happen while `black.alpha === 1` (full cover) — `await wipeIn()` resolves only at full black, then we swap. Never visible.

### 7.2 Per-theme transition flavors (juice §4.5)

Baseline = the plain black expo wipe (required). Each theme may override `wipeStyle` for character — implemented as a different wipe *mask shape* or a filter-driven collapse on the **outgoing** scene before black:

| Game | Transition flavor (Pixi) |
|---|---|
| Portal | (home base) — no flavor, it *is* the interstitial |
| Fibbage | flip-card / film-burn: ramp `filmGrain` `grain` up + a card-flip `scale.x → 0` on the hero before black |
| Split the Room | **CRT collapse:** GSAP the CRT `uScan → 2.0` + vertical `scale.y → 0` (old tube power-off) into black |
| Quixort | **glitch / datamosh:** spike `uAberration` + random block-offset mask, `glitch_stab` cue |
| Survive the Internet | **Y2K dial-up gag (§7.3)** |
| Bracketeering | sports-ticker sweep: a horizontal wipe mask moving like a scoreboard wipe |
| Tee K.O. | **halftone-dot dissolve:** ramp `halftone` `pitch` up so the whole screen dissolves into dots, then black |

### 7.3 Survive — Y2K dial-up gag (`games/survive/DialUp.js`)

A special transition *into* each fake-website reveal: a fake "connecting…" progress bar + dial-up SFX, with the Y2K filter `uScan` ramping via GSAP, that covers the fake-page render (the page "loads" instead of popping). Comedic, on-theme. Drives the BGM duck for the killer gag (Pablo's cloned voice reads the out-of-context quote, §8).

### 7.4 Portal interstitial — `games/portal/PortalScene.js`

Its own scene (routed on `PHASE.PORTAL`, §10), the "home base." Carriers (juice §4.4): neon bg `ColorRect`-equivalent with a slow **hue-drift** tween, "DESPEDIDA DE PABLO" wordmark (Lilita One) breathing `1.0↔1.02`, the `pablo_anim/idle` mascot loop (§9), `portal__music_lobby` on BGM. **Auto-advances after `PORTAL_DURATION = 7.0`** via `gsap.delayedCall(7.0, ...)` — but defers to the server: the TV signals "portal done" and waits for the next `S2C.PHASE` (the server owns sequence, §10). The Portal alone satisfies the never-static rule during any theme swap.

---

## 8. AUDIO SYSTEM — `src/tv/audio/AudioManager.js` (`@pixi/sound`)

Port the Godot `Master ← BGM ← SFX ← Voice` bus tree + sidechain duck to `@pixi/sound`. `@pixi/sound` has no real bus graph, so we model **3 logical buses as gain groups** and **duck BGM manually under Voice** (no sidechain compressor in the lib).

### 8.1 Bus model

```js
// src/tv/audio/AudioManager.js
import { sound } from "@pixi/sound";

const BUS = { bgm: 0.7, sfx: 0.9, voice: 1.0 };   // logical bus gains
const ducked = { bgm: 0.18 };                     // BGM duck level under a Voice line

export const AudioManager = {
  _bgm: null,
  setBus(name, v) { BUS[name] = v; this._apply(); },

  play(alias, { bus = "sfx", loop = false } = {}) {
    return sound.play(alias, { volume: BUS[bus], loop });
  },

  cue(name, { bus = "sfx" } = {}) {               // discrete named cue (juice §1.5)
    return sound.play(name, { volume: BUS[bus] });
  },

  music(alias) {                                  // per-game BGM, crossfade
    if (this._bgm) gsap.to(this._bgm, { volume: 0, duration: 0.6, onComplete: () => this._bgm.stop() });
    this._bgm = sound.play(alias, { loop: true, volume: 0 });
    gsap.to(this._bgm, { volume: BUS.bgm, duration: 0.6 });
  },

  voice(alias) {                                  // cloned-voice MC line on the Voice bus → DUCK bgm
    this._duck(true);
    const inst = sound.play(alias, { volume: BUS.voice, complete: () => this._duck(false) });
    return inst;
  },

  _duck(on) {                                     // manual sidechain replacement
    if (!this._bgm) return;
    gsap.to(this._bgm, { volume: on ? ducked.bgm : BUS.bgm, duration: on ? 0.15 : 0.4, ease: "power1.out" });
  },
};
```

> **Duck contract:** scenes NEVER hand-fade BGM for a voice line — they call `AudioManager.voice(alias)` and the manager ducks/unducks automatically (the juice spec's "the Juice Engineer does not manually fade BGM," §7).

### 8.2 The SFX cue set (verbatim from juice §1.5 / ASSET_MANIFEST §0)

`submit_blip`, `everyone_in`, `drumroll` (2.0–2.5s), `reveal_sting`, `correct_ding`, `wrong_buzz` (distinct sample from `correct_ding`), `vote_tick`, `countdown_30` (136 BPM loop), `win_fanfare`, `whoosh_transition`, `crowd_ooh`, `glitch_stab`. **OGG Vorbis only** (MP3 has an inherent click). All registered in the `global` bundle and **pre-warmed at startup** (§8.5).

### 8.3 Music per game

Each theme names its bed alias (`THEMES[x].music`); `AudioManager.music(alias)` crossfades on scene enter. Audio energy arc (juice §7): warm-up low → build → **laugh-peak games 4–5 (biggest beds, crowd_ooh, drumrolls)** → heart-finale (one ascending bed, music killed under a long drumroll, voice whisper-to-explode). The Ceremony calls `AudioManager.duckToSingleBed()` (strip to one ascending bed) for the finale.

### 8.4 ≥ 2 variants per timed bed (loop-fatigue)

Port `AudioStreamRandomizer` `NO_REPEATS`:

```js
function pickNoRepeat(variants, state = {}) {           // never replay the same variant twice in a row
  let i; do { i = (Math.random() * variants.length) | 0; } while (variants.length > 1 && i === state.last);
  state.last = i; return variants[i];
}
// every timed phase bed (write/vote countdown, scoreboard suspense) supplies ≥2 OGG variants
```

### 8.5 Preload / pre-warm

`await sound.add(...)` all SFX + at least the opening theme's BGM during the loading screen, then play each SFX once at `volume: 0` to JIT the WebAudio decode path — no first-fire latency on the opening sting (juice §8). Unlock WebAudio on the host's first click/keypress (browser autoplay policy): `sound.context.resume()` in a one-time gesture handler before the lobby.

---

## 9. AUDIO–ANIMATION SYNC CONTRACT (§7 of the juice spec, ported)

**The single rule:** fire SFX from the animation, never the reverse, and **never from an audio "finished" callback** for gameplay-critical logic.

- In Pixi+GSAP this means **`tl.call(fn, null, atTime)`** at the exact frame (the analog of `tween_callback` / `AnimationPlayer` Method-Call track). Every beat above does this (`titleSting` fires `reveal_sting` at `0.5`; `answerReveal` fires `reveal_sting` on the slam frame; `crown` fires `win_fanfare` on the first crown frame).
- BGM ducks under Voice automatically in `AudioManager.voice()` (§8.1) — scenes don't fade.
- The drumroll bed and the visual drumroll **start the same frame** and run the same 2.0–2.5s (§4 Beat B starts `audio.cue("drumroll")` and the proxy ramp together).
- Timed beds use `pickNoRepeat` (§8.4).
- Gameplay state advances off **GSAP `tl.then()` / `onComplete`**, never off a `sound` instance's `complete` — the same discipline as "never key gameplay off `AudioStreamPlayer.finished`."

---

## 10. HOW THE TV CONSUMES `S2C.PHASE` / `S2C.TV` / `S2C.CUE`

The TV is a thin client over `ws`: the server is authoritative; the TV renders what it's told and runs the juice locally. `src/tv/net/Socket.js` parses with the shared `parse()` and dispatches.

### 10.1 Connect + role

```js
// src/tv/net/Socket.js  — uses src/shared/protocol.js
import { ROLE, C2S, S2C, msg, parse } from "../../shared/protocol.js";
ws.onopen = () => ws.send(msg(C2S.HELLO, { role: ROLE.TV }));
ws.onmessage = (e) => {
  const m = parse(e.data); if (!m) return;
  switch (m.t) {
    case S2C.WELCOME:  bootFromSnapshot(m.d.snapshot); break;
    case S2C.ROSTER:   Roster.set(m.d.players, m.d.hostId); break;   // isPablo flag lives here (§4 Beat F)
    case S2C.PHASE:    onPhase(m.d); break;                          // {phase, game?, state} — scene swaps
    case S2C.TV:       SceneManager.current?.onTV(m.d.data); break;  // {scene, data} — rich render payload
    case S2C.CUE:      onCue(m.d); break;                            // {cue, args?} — fire-and-forget beat/sfx
    case S2C.PROMPT:   /* ignored on TV (phone-only) */ break;
  }
};
```

### 10.2 `S2C.PHASE` → scene swap (the high-level driver)

`{phase, game?, state}`. Maps to a top-level scene via the `PHASE` enum; `PHASE.INTRO`/`PHASE.GAME` resolve to the per-game scene by `game` id. Phase changes that cross a game boundary go through the full **Transition pipeline** (§7, wipe + portal); same-game sub-state changes (`state`) are routed to `onPhase` without a wipe.

```js
function onPhase({ phase, game, state }) {
  const key = (phase === PHASE.GAME || phase === PHASE.INTRO) ? game : phase;
  if (key !== SceneManager.current?.key) {
    const crossGame = isInterGame(phase);                 // lobby↔game, game↔portal, game↔scoreboard
    SceneManager.goTo(key, state, { transition: crossGame, theme: game ?? phase });
  } else {
    SceneManager.current.onPhase(state);                  // same scene, new sub-state (e.g. read→write→vote→reveal)
  }
}
```

So: `LOBBY → GAME_SELECT → INTRO(split) [wipe+portal] → GAME(split, state=read) → (state=write) → (state=vote) → (state=reveal) → SCOREBOARD → PORTAL → INTRO(next) …` — the server walks the room through phases; the TV swaps scenes and runs Beats A–F locally per `state` and per cue.

### 10.3 `S2C.TV` → the rich render payload

`{scene, data}` carries everything the TV draws that isn't a phase change: the dilemma text + `{{BLANK}}` fill, the vote tallies (`si_pct`/`no_pct`/`super_split`), the answer + attribution for Beat C, the sorted scoreboard rows + deltas, the shirt image data URL for Tee K.O., etc. The active scene's `onTV(data)` consumes it and drives the matching beat. **The TV holds no authoritative state** — `onTV` is the truth for what to draw *now*.

### 10.4 `S2C.CUE` → fire-and-forget beats/SFX

`{cue, args?}` lets the server trigger a juice moment without a phase change: `cue: "drumroll"`, `"reveal"`, `"crown"`, `"pablo_roast"`, `"voice"` (with `args.alias` for a cloned-voice line), `"sfx"` (`args.name`). The TV maps cue → beat factory / `AudioManager` call.

```js
function onCue({ cue, args }) {
  switch (cue) {
    case "drumroll":    SceneManager.current?.startDrumroll?.(); break;       // begins the non-skippable Beat B
    case "reveal":      SceneManager.current?.doReveal?.(args); break;        // Beat C (consumes queued payload)
    case "crown":       SceneManager.current?.doCrown?.(args); break;         // Beat E
    case "pablo_roast": SceneManager.current?.doPabloRoast?.(); break;        // Beat F
    case "voice":       AudioManager.voice(args.alias); break;               // cloned-voice line → BGM ducks
    case "sfx":         AudioManager.cue(args.name); break;
  }
}
```

> **Non-skippability across the wire (§4 Beat B):** when a `reveal` cue arrives, the scene runs `drumroll(...)` first and only consumes the reveal payload after the drumroll tl completes — even if the server sends the reveal-advance early, the TV's reveal state machine holds for the full `DRUMROLL_MIN_SEC`. The server-side timing should *also* honor 2.0–2.5s, but the TV enforces the floor regardless.

---

## 11. THE PABLO MASCOT SYSTEM — `src/tv/mascot/Mascot.js`

The animated photo-cutout placeholder now; real cutout art later, swap by re-pointing the texture. Three slots, ported from the Godot `AnimationPlayer` rig to GSAP-driven Pixi.

### 11.1 Technique in Pixi

The Godot `Skeleton2D`/`Polygon2D` cutout puppet → a **Pixi `Container` of body-part `Sprite`s** (head, body, arm) animated by GSAP (rotation/position), OR a frame-swap `AnimatedSprite` for the choppy South-Park feel. The cutout texture is one `Sprite.texture` swap away from real art.

```js
// src/tv/mascot/Mascot.js
export class Mascot {
  constructor() {
    this.root = new Container();
    this.parts = { head: Sprite.from("pablo_head_ph"), body: Sprite.from("pablo_body_ph"), arm: Sprite.from("pablo_arm_ph") };
    // assemble; pivots set so head can flap/nod, arm can wave
  }
  play(slot) {                                    // "idle" | "roast_beat" | "australia_finale"
    this._anim?.kill();
    this._anim = ({
      idle:   () => gsap.to(this.root.scale, { x: 1.02, y: 1.02, duration: 1.4, yoyo: true, repeat: -1, ease: "sine.inOut" }),
      roast_beat: () => { const tl = gsap.timeline();   // one-shot reaction pop
        tl.to(this.parts.head, { rotation: -0.12, duration: 0.12, yoyo: true, repeat: 1 })
          .to(this.root.scale, { x: 1.12, y: 1.12, duration: 0.15, yoyo: true, repeat: 1 }, 0); return tl; },
      australia_finale: () => this._finale(),     // slide-across plane/surf money-shot (§11.4)
    })[slot]();
  }
  swapArt(textures) { for (const k in textures) this.parts[k].texture = textures[k]; } // real art later
}
```

### 11.2 The three slots (juice §5.2)

| Slot | Where | Animation | Loop |
|---|---|---|---|
| `idle` | Portal + lobbies | breathing 1.0↔1.02, occasional blink/look | yes |
| `roast_beat` | Beat F | reaction pop — wince/shrug "¿en serio?" | one-shot |
| `australia_finale` | Ceremony | the money shot — janky plane / surf / kangaroo abduction | one-shot, then settle |

### 11.3 Placeholder strategy

Ships today: a static Pablo silhouette / stand-in with the minimal GSAP breathing/pop/slide above. Slot, timing, wiring are real; only the art is placeholder. Real cutout swaps via `swapArt()` (the analog of re-pointing `Polygon2D.texture`).

### 11.4 The Australia finale — `games/ceremony/CeremonyScene.js`

The macro *remate*: laugh-peak (game 4) → **heart-peak** here. Run-of-show (experience §8): winning Tee K.O. shirt frozen → each guy one sentence → **Pablo's ≤60s last word** (a `TimerBar` reskinned warm, non-skippable) → host's sincere line → `mascot.play("australia_finale")` → group toast. The finale is the **one place a longer hold is allowed past `MAX_STATIC_SEC`** because it's continuous motion, not a static frame (juice §5.4). Audio strips to one ascending bed (`AudioManager.duckToSingleBed()`), confetti (Beat E, 200) + `win_fanfare` on the toast clink, then screenshot the winning shirt to the group chat (host keypress).

---

## 12. PERFORMANCE & SAFETY GUARDS (ported from juice §8)

- **Pre-warm** all SFX + opening BGM at startup; unlock WebAudio on first gesture (§8.5).
- **One pooled `Particles` per scene**, `burst()` reuses the pool — never instance a new emitter per burst (§5.3).
- **The trauma shake is the only per-frame writer to `world.position`** (§5.2); self-zeros at trauma 0 (no idle jitter).
- **Filter uniform animations via GSAP**; set resting values in the filter factory first (the Pixi-8 equivalent of Godot's #87040 guard — never animate from an unset uniform).
- **Cap `resolution` at 2** (§1.1) so a 4K TV doesn't allocate a 4× buffer for filters; filters that key off pixel size read `world.scale` (§1.2).
- **`world.scale` is the single 1080p→4K multiplier** — author once @1080p, no second 4K layout.
- The **Portal's continuous motion** is the catch-all that satisfies `MAX_STATIC_SEC` during theme swaps (§7.4).
- Kill scene tweens on `exit()` (the `this._tweens` tracker, §2.1) so a backgrounded scene doesn't leak GSAP timelines.

---

## 13. READS-AT-TV-DISTANCE GUIDANCE (juice §10, enforced in Pixi)

- Fonts at minimums **`28 / 48 / 56px`** in the 1920×1080 design space; `world.scale` doubles them at 4K (§1.2, §3.5).
- Avoid pure `#FFFFFF` → use `0xF1F1F1` (`ink`, §3.1).
- No line/stroke thinner than **2px** (design space).
- Screen shake **≤ 40px** (`SHAKE_MAX_OFFSET`); big trauma `0.8` for crown / super-split / peak only (§5.2).
- Reveal text SLAMs then **HOLDs ≥ 1.5s** (§4 Beat C) — a drunk room reads a held frame, not a moving one.
- Count-ups run **0.8s** (snappy but trackable, §4 Beat D).
- Theme switches go through a black wipe **≥ 0.5s** so the room's eyes reset (§7).
- Animate rank changes (Beat D) — never snap a scoreboard.
- **Test every scoreboard/reveal on a real TV at 3m** with filters **ON** before calling a phase done (juice §10.4).

---

## 14. JUICE CONSTANTS — `src/tv/juice.config.js` (the single source, mirrored from the spec APPENDIX)

```js
// src/tv/juice.config.js — DO NOT redesign these; they mirror JUICE_AND_ANIMATION_SPEC.md APPENDIX
// Timing non-negotiables
export const DRUMROLL_MIN_SEC = 2.0;   // drumroll floor, non-skippable
export const REVEAL_HOLD_SEC  = 1.5;   // hold after every reveal slam
export const PORTAL_DURATION   = 7.0;  // home-base interstitial
export const WIPE_DURATION      = 0.5; // black theme-swap wipe floor
export const MAX_STATIC_SEC     = 3.0; // no frame static longer than this

// Camera shake (trauma model — write world.position each frame; no Camera2D)
export const SHAKE_MAX_OFFSET   = 40.0; // px ceiling (design space)
export const SHAKE_TRAUMA_BIG   = 0.8;  // crown / super split / peak reveal
export const SHAKE_TRAUMA_SMALL = 0.3;  // answer slam / close-race vote tick
export const TRAUMA_DECAY       = 1.8;  // trauma units/sec

// Particles
export const CONFETTI_COUNT     = 200;  // crown / super split
export const ACCENT_PUFF_COUNT  = 24;   // vote land / answer lock

// Scoring moments that trigger big juice
export const SPLIT_BASE_PTS     = 500;
export const SUPER_SPLIT_PTS    = 1000; // dead-even 50/50 → full Beat E treatment

// Font minimums @1080p (double at 4K via world.scale)
export const FONT_BODY_MIN_PX   = 28;
export const FONT_HERO_MIN_PX   = 48;
export const FONT_SCORE_MIN_PX  = 56;

// GSAP easings mapped from Godot TRANS_* (use these names, not raw cubic-beziers)
export const EASE = {
  back:    "back.out(1.7)",       // TRANS_BACK   → overshoot slams (title/answer/attribution)
  expo_in: "expo.in",             // TRANS_EXPO   → wipe in, position drops
  expo_out:"expo.out",            // TRANS_EXPO   → wipe out
  elastic: "elastic.out(1, 0.3)", // TRANS_ELASTIC→ the split needle swing
  bounce:  "bounce.out",          // TRANS_BOUNCE → crown drop
  quad:    "power2.inOut",        // TRANS_QUAD   → count-ups, scoreboard reorder
};
```

---

## 15. CONCRETE FILE TREE — `src/tv/`

```
src/tv/
├── index.html                      # canvas mount #stage, @font-face for all 7 heading fonts + Montserrat
├── main.js                         # entry: createApp → registerBundles → Socket connect → first scene
├── juice.config.js                 # §14 — all juice constants (mirror of the spec APPENDIX)
│
├── core/
│   ├── App.js                      # §1 PIXI.Application init, resize/letterbox, fullscreen, the one ticker
│   ├── Scene.js                    # §2.1 Scene base class (load/enter/update/onPhase/onTV/onCue/exit)
│   ├── SceneManager.js             # §2.2 phase→scene registry + goTo
│   ├── Transition.js               # §7 wipe → swap-at-black → portal → wipe-out → Beat A pipeline
│   ├── Assets.js                   # §6 bundle registration + per-scene load (placeholders→real)
│   ├── Shake.js                    # §5.2 trauma shake on world.position (40px cap, squared falloff)
│   ├── Particles.js                # §5.3 pooled ParticleContainer emitter (confetti 200 / puff 24)
│   ├── TimerBar.js                 # §5.4 countdown bar, alarm shift, last-3s pulse + small trauma
│   ├── FilterClock.js              # §3.7 feeds uTime to active filters (never-static carrier)
│   └── Roster.js                   # holds S2C.ROSTER players (isPablo flag for Beat F + scoreboard tag)
│
├── net/
│   └── Socket.js                   # §10 ws client, parse(), dispatch PHASE/TV/CUE/ROSTER (shared/protocol.js)
│
├── audio/
│   └── AudioManager.js             # §8 @pixi/sound 3-bus model, manual BGM duck, pickNoRepeat, pre-warm
│
├── themes/
│   ├── index.js                    # §3.1 THEMES registry (7 palettes/fonts/filter factories/music)
│   ├── type.js                     # §3.5 TYPE scale 28/48/56
│   └── filters/
│       ├── _fullscreen.vert        # shared fullscreen vertex (GLSL #version 300 es)
│       ├── crt.frag + crt.js       # §3.2 CUSTOM — CRT family (Split/Quixort/Survive/Portal via uniforms)
│       ├── filmGrain.frag + .js    # §3.2 CUSTOM — Fibbage sepia film grain
│       ├── halftone.frag + .js     # §3.2 CUSTOM — Tee K.O. (CC0 halftone port)
│       ├── neonGrid.frag + .js     # §3.2 CUSTOM — Bracketeering neon-grid pulse
│       └── index.js                # Filters.{crt,scanlineLite,filmGrain,halftone,neonGridPulse,y2k}
│
├── beats/
│   ├── titleSting.js               # §4 Beat A
│   ├── drumroll.js                 # §4 Beat B (non-skippable, ≥2.0s)
│   ├── answerReveal.js             # §4 Beat C (hold ≥1.5s)
│   ├── scoreboard.js               # §4 Beat D (countUp + reorderRows + delta arrows + Pablo tag)
│   ├── crown.js                    # §4 Beat E (200 confetti + bounce crown + big trauma + fanfare)
│   └── pabloRoast.js               # §4 Beat F (dim others, pulse Pablo border, 🇦🇺, crowd_ooh)
│
├── mascot/
│   └── Mascot.js                   # §11 photo-cutout puppet (idle/roast_beat/australia_finale), swapArt()
│
├── ui/
│   ├── PlayerCard.js               # roster/scoreboard row (color, name, score BitmapText, Pablo 💀/🇦🇺 tag)
│   ├── Scoreboard.js               # ≤8 rows (2-col fallback >8), drives Beat D
│   └── PromptPanel.js              # reusable themed prompt/dilemma panel (reads-at-distance type)
│
└── games/
    ├── lobby/LobbyScene.js         # QR (qrcode dep) + roster + mascot idle
    ├── gameselect/GameSelectScene.js  # host free menu (tiles) → INTRO
    ├── portal/PortalScene.js       # §7.4 home-base interstitial (7.0s, hue-drift, breathing, mascot idle)
    ├── scoreboard/ScoreboardScene.js  # between-round/game scores (Beat D)
    ├── ceremony/CeremonyScene.js   # §11.4 Australia finale (shirt freeze → last word → mascot finale → toast)
    ├── split/
    │   ├── SplitScene.js           # read/write/vote/reveal/score sub-states
    │   └── Needle.js               # §5.5 elastic split-needle swing + Super Split branch
    ├── fibbage/FibbageScene.js     # flip-card reveal, dup-lie "¡Trampa!" buzzer, two count-up streams
    ├── quixort/QuixortScene.js     # drag-sort reveal, glitch_stab + aberration spike on wrong, practice item
    ├── survive/
    │   ├── SurviveScene.js         # fake-website templates, Pablo's-cloned-voice gag
    │   └── DialUp.js               # §7.3 Y2K dial-up gag transition into each reveal
    ├── bracketeering/BracketScene.js  # ticker scroll, bracket tween-in, coins-fly bet resolution, callbacks
    └── teeko/TeeKoScene.js         # live shirt render, halftone shader, ¡POW!/¡JA! onomatopoeia, crown finale
```

---

## 16. ACCEPTANCE — "FEEL GREAT" (the juice §12 checklist, in Pixi terms)

A phase's juice is done only when all pass, measured by eye on a real TV at 3m:

1. **No instant reveals** — every reveal preceded by the non-skippable `drumroll` tl (≥2.0s, enforced in the scene state machine, §10.4) and held ≥1.5s (`tl.to({}, {duration: REVEAL_HOLD_SEC})`).
2. **No static frame > 3.0s** — verified per phase against §5.6; `?staticGuard` overlay catches violations.
3. **The split needle swings** — `elastic.out(1,0.3)`, labels count up in parallel, dead-even fires the 200-particle Super Split + `SHAKE_TRAUMA_BIG` + `win_fanfare` (§5.5).
4. **Theme transitions hide the swap** — `await wipeIn()` resolves at full black before `makeFilters()` swap; Portal 7.0s with mascot idle + synthwave; incoming filters ramp via `rampShadersIn` (no snap).
5. **The Pablo mascot is alive** — idles on the Portal, pops on Beat F (keyed off `isPablo`), finale plays at the ceremony.
6. **Beat F lands as a roast beat** — others to `alpha 0.3`, Pablo's border pulses in accent, 🇦🇺 animates, `crowd_ooh` fires.
7. **Scoreboard tells a story** — `countUp` (BitmapText), `reorderRows` leader-lands-last stagger, ▲/▼ deltas, Pablo's row tagged, ≤8 rows (2-col fallback).
8. **Crown feels biggest** — 200-particle burst, `bounce.out` crown, `SHAKE_TRAUMA_BIG`, `win_fanfare` on first crown frame.
9. **Audio is frame-locked to motion** — every gameplay SFX via `tl.call(...)`; BGM auto-ducks under `AudioManager.voice()`; timed beds have ≥2 variants (`pickNoRepeat`).
10. **Reads at TV distance** — fonts 28/48/56 @1080p (auto-2× @4K), no pure white, no <2px lines, shake ≤40px, filters tested ON.
11. **Camera shake never nauseates** — trauma decays to exactly 0 (no idle jitter), squared falloff, capped 40px; big trauma reserved for crown/super-split/peak.
12. **The arc softens into the finale** — juice escalates through game 4 (laugh peak) and gives way to the warm single-bed whisper-to-explode Australia heart-peak; the ceremony does not try to out-loud Survive the Internet.

---

*End of PixiJS TV-Engine Spec. The main agent implements this in `src/tv/` against `src/shared/protocol.js`, with placeholders from `content/assets/placeholders/` swapping to real Pablo media / CC0 drops later. All juice constants mirror [JUICE_AND_ANIMATION_SPEC.md](../JUICE_AND_ANIMATION_SPEC.md) — implement the feel, don't redesign the numbers.*
