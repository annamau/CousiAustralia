// test/audio_music.test.mjs
// Unit tests for the Audio foundation: MUSIC_FILES map, musicUrl() URL builder,
// fallback path for unknown names, and http.js MIME/RANGE_EXT registration for .m4a.
// Run: node --test test/audio_music.test.mjs
//
// Design: all DOM/WebAudio side of AudioManager is NOT testable under node:test.
// We test the PURE exported helpers (MUSIC_FILES, musicUrl) and the server config.
// The orchestrator browser-verifies actual playback.
//
// MUSIC_FILES entries are {dir, file} under public/assets/music/<dir>/<file>
// (the P11 vocal-masters layout — the old flat oldies/*.m4a set is retired).
//
//   (u1) every MUSIC_FILES entry physically exists in public/assets/music/<dir>/<file>
//   (u2) musicUrl() encodes each name to /assets/music/<dir>/<encodeURIComponent(file)>;
//        spot-checks: lobby (intro vocal), credits (end_music vocal), space-encoding
//   (u3) musicUrl("portal") — not in map → ogg fallback path
//   (u4) http.js: .m4a → "audio/mp4" and .m4a ∈ RANGE_EXT
//   (u5 misuse) musicUrl(undefined), musicUrl(""), musicUrl(null) → no throw, ogg fallback

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dir, "..");

// ── import the pure helpers from AudioManager ─────────────────────────────────
// AudioManager.js top-level imports `CUE` from shared/protocol.js — that's fine
// (Node can import it). The Bus class constructor and exported singleton reference
// window/Audio which don't exist in Node — so we import ONLY the named exports we
// need. The module itself executes Bus construction which references `window` at
// first _ensure() call (i.e. NOT at class-definition time). The `new Bus()` at the
// bottom of the file calls the constructor, which only assigns `this.*=null` — no
// window access. So the top-level `import` is safe in Node.
import { GAMEPLAY_MUSIC_GAIN, MUSIC_FILES, musicGainFor, musicUrl } from "../src/tv/audio/AudioManager.js";

// ── import server helpers from http.js ────────────────────────────────────────
import { mimeFor, RANGE_EXT } from "../server/http.js";

// ─────────────────────────────────────────────────────────────────────────────
// (u1) every MUSIC_FILES entry exists on disk in public/assets/music/<dir>/<file>
// ─────────────────────────────────────────────────────────────────────────────
test("(u1) every MUSIC_FILES entry exists on disk in public/assets/music/<dir>/<file>", () => {
  const names = Object.keys(MUSIC_FILES);
  assert.ok(names.length >= 8, "map has at least the 6 game vocals + lobby + credits");
  for (const name of names) {
    const entry = MUSIC_FILES[name];
    assert.ok(entry && typeof entry.dir === "string" && typeof entry.file === "string",
      `MUSIC_FILES.${name} must be a {dir, file} object`);
    const fullPath = join(ROOT, "public", "assets", "music", entry.dir, entry.file);
    assert.ok(
      existsSync(fullPath),
      `public/assets/music/${entry.dir}/${entry.file} must exist on disk (name="${name}")`
    );
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// (u2) musicUrl resolves to /assets/music/<dir>/<encoded-filename> for known names
// ─────────────────────────────────────────────────────────────────────────────
test("(u2) musicUrl builds /assets/music/<dir>/<encodeURIComponent(file)> for each name", () => {
  for (const [name, entry] of Object.entries(MUSIC_FILES)) {
    const expected = `/assets/music/${entry.dir}/${encodeURIComponent(entry.file)}`;
    assert.equal(
      musicUrl(name),
      expected,
      `musicUrl("${name}") should equal "${expected}"`
    );
  }
});

test("(u2-spot) lobby is the new intro vocal — space encoded, mp3", () => {
  assert.equal(musicUrl("lobby"), "/assets/music/intro/Lobby%20v1.mp3");
});

test("(u2-spot) credits is the new end_music vocal (played by the ceremony scene)", () => {
  assert.equal(musicUrl("credits"), "/assets/music/end_music/Credits%20v1.mp3");
});

test("(u2-spot) tee_ko full-vocal encodes dots+space in Couso K.O. v2.mp3", () => {
  // spaces → %20, dots stay as dots (encodeURIComponent does NOT encode dots)
  assert.equal(musicUrl("tee_ko"), "/assets/music/cousoko/Couso%20K.O.%20v2.mp3");
});

// ─────────────────────────────────────────────────────────────────────────────
// (u3) unknown names fall back to the legacy /assets/audio/music/<name>.ogg path
// ─────────────────────────────────────────────────────────────────────────────
test("(u3) musicUrl(\"portal\") — not in map — falls back to /assets/audio/music/portal.ogg", () => {
  assert.equal(musicUrl("portal"), "/assets/audio/music/portal.ogg");
});

test("(u3) musicUrl(\"__hub\") — not in map — falls back to /assets/audio/music/__hub.ogg", () => {
  assert.equal(musicUrl("__hub"), "/assets/audio/music/__hub.ogg");
});

// ─────────────────────────────────────────────────────────────────────────────
// (u4) server/http.js MIME and RANGE_EXT registration for .m4a
// ─────────────────────────────────────────────────────────────────────────────
test("(u4) http.js: .m4a → audio/mp4 MIME type", () => {
  assert.equal(
    mimeFor("track.m4a"),
    "audio/mp4",
    'mimeFor("track.m4a") must return "audio/mp4"'
  );
  // Case-insensitive (extname lowercases)
  assert.equal(mimeFor("TRACK.M4A"), "audio/mp4");
});

test("(u4) http.js: .m4a is in RANGE_EXT so Range requests get 206", () => {
  assert.ok(RANGE_EXT.has(".m4a"), ".m4a must be in RANGE_EXT for Safari/iOS AAC support");
});

// ─────────────────────────────────────────────────────────────────────────────
// (u5, misuse) musicUrl with junk/empty/null names must not throw
// ─────────────────────────────────────────────────────────────────────────────
test("(u5/misuse) musicUrl(undefined) doesn't throw — returns ogg fallback", () => {
  assert.doesNotThrow(() => musicUrl(undefined));
  assert.ok(musicUrl(undefined).endsWith(".ogg"));
});

test("(u5/misuse) musicUrl(\"\") doesn't throw — returns ogg fallback", () => {
  assert.doesNotThrow(() => musicUrl(""));
  assert.ok(musicUrl("").endsWith(".ogg"));
});

test("(u5/misuse) musicUrl(null) doesn't throw — returns ogg fallback", () => {
  assert.doesNotThrow(() => musicUrl(null));
  assert.ok(musicUrl(null).endsWith(".ogg"));
});

test("(u5/misuse) musicUrl(42) doesn't throw — returns ogg fallback", () => {
  assert.doesNotThrow(() => musicUrl(42));
  assert.ok(musicUrl(42).endsWith(".ogg"));
});

// ─────────────────────────────────────────────────────────────────────────────
// (u6) in-game instrumental beds are lower than lobby/selection songs
// ─────────────────────────────────────────────────────────────────────────────
test("(u6) every Instrumental track uses lowered gameplay gain", () => {
  const instrumentalNames = Object.entries(MUSIC_FILES)
    .filter(([, entry]) => entry.file.startsWith("Instrumental"))
    .map(([name]) => name);
  assert.ok(instrumentalNames.length >= 12, "expected the phase-specific instrumental beds");
  for (const name of instrumentalNames) {
    assert.equal(musicGainFor(name), GAMEPLAY_MUSIC_GAIN, `${name} should be lowered`);
  }
});

test("(u6) lobby/selection songs stay full, but gameplay opt-in lowers a full theme", () => {
  assert.equal(musicGainFor("lobby"), 1);
  assert.equal(musicGainFor("credits"), 1);
  assert.equal(musicGainFor("bracketeering"), 1);
  assert.equal(musicGainFor("bracketeering", { gameplay: true }), GAMEPLAY_MUSIC_GAIN);
});

test("(u6) La Cousa Mayor gameplay phases use instrumental tracks", () => {
  for (const name of [
    "bracketeering_octavos",
    "bracketeering_cuartos",
    "bracketeering_semis",
    "bracketeering_final",
    "bracketeering_answer",
    "bracketeering_bracket",
    "bracketeering_battle",
    "bracketeering_reveal",
  ]) {
    assert.equal(MUSIC_FILES[name].dir, "lacousamayor");
    assert.match(MUSIC_FILES[name].file, /^Instrumental /);
    assert.equal(musicGainFor(name), GAMEPLAY_MUSIC_GAIN);
  }
});
