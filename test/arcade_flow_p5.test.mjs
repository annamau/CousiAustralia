// test/arcade_flow_p5.test.mjs
// P5 — BrokenRoomScene static/source-level assertions.
//
// Pixi.js scenes can't run under node:test (no DOM / WebGL), so we verify what we CAN
// headlessly:
//   (p5-1) BrokenRoomScene.js source has NO rAF/setTimeout/setInterval (Tweens-only rule).
//   (p5-2) The Valve flicker string is present in BrokenRoomScene.js.
//   (p5-3) BrokenRoomScene.js sets this.key = "broken_room".
//   (p5-4) BrokenRoomScene.js imports Tweens.
//   (p5-5) main.js registers BrokenRoomScene under its key.
//   (p5-6) The suppression guard in main.js covers BROKEN_ROOM_KEY.
//   (p5-7) main.js boots with sm.goTo(BROKEN_ROOM_KEY, …) as the FIRST sm.goTo call
//          (broken_room comes before game_intro in the source).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const brokenRoomSrc = readFileSync(
  path.join(root, "src/tv/scenes/BrokenRoomScene.js"),
  "utf8"
);

const mainSrc = readFileSync(
  path.join(root, "src/tv/main.js"),
  "utf8"
);

// ── p5-1: no banned timer APIs ───────────────────────────────────────────────
test("(p5-1) BrokenRoomScene has no requestAnimationFrame / setTimeout / setInterval", () => {
  assert.ok(
    !brokenRoomSrc.includes("requestAnimationFrame"),
    "found requestAnimationFrame in BrokenRoomScene.js — use Tweens"
  );
  assert.ok(
    !brokenRoomSrc.includes("setTimeout"),
    "found setTimeout in BrokenRoomScene.js — use Tweens"
  );
  assert.ok(
    !brokenRoomSrc.includes("setInterval"),
    "found setInterval in BrokenRoomScene.js — use Tweens"
  );
});

// ── p5-2: Valve flicker string present ───────────────────────────────────────
test("(p5-2) BrokenRoomScene contains the Valve-style broken-fluorescent flicker string", () => {
  // The canonical string (or any valid variant starting with "mmamammm") must be present.
  assert.ok(
    brokenRoomSrc.includes("mmamammmmammamamaaamammma"),
    "Valve flicker string 'mmamammmmammamamaaamammma' not found in BrokenRoomScene.js"
  );
});

// ── p5-3: this.key = "broken_room" ───────────────────────────────────────────
test('(p5-3) BrokenRoomScene sets this.key = "broken_room"', () => {
  assert.ok(
    brokenRoomSrc.includes('this.key = "broken_room"'),
    'this.key = "broken_room" not found in BrokenRoomScene.js'
  );
});

// ── p5-4: imports Tweens ──────────────────────────────────────────────────────
test("(p5-4) BrokenRoomScene imports Tweens from the tween engine", () => {
  assert.ok(
    brokenRoomSrc.includes("Tweens"),
    "Tweens not referenced in BrokenRoomScene.js"
  );
  assert.ok(
    brokenRoomSrc.includes("tween.js") || brokenRoomSrc.includes("tween"),
    "tween module import not found in BrokenRoomScene.js"
  );
});

// ── p5-5: main.js registers BrokenRoomScene ──────────────────────────────────
test("(p5-5) main.js registers BrokenRoomScene under BROKEN_ROOM_KEY", () => {
  assert.ok(
    mainSrc.includes("BrokenRoomScene"),
    "BrokenRoomScene not referenced in main.js"
  );
  assert.ok(
    mainSrc.includes("broken_room"),
    "broken_room key not present in main.js"
  );
  // The sm.register call must wire BrokenRoomScene to its key
  assert.ok(
    mainSrc.includes("sm.register(BROKEN_ROOM_KEY") ||
    mainSrc.includes('sm.register("broken_room"'),
    "sm.register for BROKEN_ROOM_KEY not found in main.js"
  );
});

// ── p5-6: suppression guard covers BROKEN_ROOM_KEY ───────────────────────────
test("(p5-6) phase-suppression guard in main.js covers BROKEN_ROOM_KEY", () => {
  // The guard line must reference BROKEN_ROOM_KEY (or the literal "broken_room")
  // alongside GAME_INTRO_KEY so a server PHASE arriving during the broken-room
  // start screen does NOT yank it off-screen.
  const guardLine = mainSrc
    .split("\n")
    .find((l) => l.includes("GAME_INTRO_KEY") && l.includes("return"));
  assert.ok(
    guardLine,
    "Could not find the phase-suppression guard line in main.js"
  );
  assert.ok(
    guardLine.includes("BROKEN_ROOM_KEY") ||
    guardLine.includes("broken_room"),
    "Phase-suppression guard does not cover BROKEN_ROOM_KEY: " + guardLine
  );
});

// ── p5-7: the AWAIT boot call goes to BROKEN_ROOM_KEY (not GAME_INTRO_KEY) ────
// main.js uses `const goIntro = () => sm.goTo(GAME_INTRO_KEY, {})` as an arrow
// callback (not the boot call), so we specifically test the `await sm.goTo(…)`
// line to confirm BROKEN_ROOM_KEY is the awaited first scene.
test("(p5-7) main.js awaits sm.goTo(BROKEN_ROOM_KEY) as the first scene at boot", () => {
  // Find the `await sm.goTo(BROKEN_ROOM_KEY` line
  const awaitBrokenIdx = mainSrc.indexOf("await sm.goTo(BROKEN_ROOM_KEY");
  // Find ANY `await sm.goTo(GAME_INTRO_KEY` (there should be none — only the arrow fn)
  const awaitIntroIdx  = mainSrc.indexOf("await sm.goTo(GAME_INTRO_KEY");

  assert.ok(
    awaitBrokenIdx !== -1,
    "await sm.goTo(BROKEN_ROOM_KEY, …) not found in main.js — broken_room must be the awaited boot scene"
  );
  assert.ok(
    awaitIntroIdx === -1,
    "await sm.goTo(GAME_INTRO_KEY, …) should NOT be the boot call — it must only appear inside the goIntro arrow fn"
  );
});
