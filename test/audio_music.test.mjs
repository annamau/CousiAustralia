// test/audio_music.test.mjs
// Unit tests for P1 Audio foundation: MUSIC_FILES map, musicUrl() URL builder,
// fallback path for unknown names, and http.js MIME/RANGE_EXT registration for .m4a.
// Run: node --test test/audio_music.test.mjs
//
// Design: all DOM/WebAudio side of AudioManager is NOT testable under node:test.
// We test the PURE exported helpers (MUSIC_FILES, musicUrl) and the server config.
// The orchestrator browser-verifies actual playback.
//
//   (u1) all 7 gid files physically exist in public/assets/music/
//   (u2) musicUrl() encodes each gid to the correct /assets/music/... URL;
//        spot-checks: tee_ko K.O..m4a double-dot+space, fibbage ó accent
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
import { MUSIC_FILES, musicUrl } from "../src/tv/audio/AudioManager.js";

// ── import server helpers from http.js ────────────────────────────────────────
import { mimeFor, RANGE_EXT } from "../server/http.js";

// ─────────────────────────────────────────────────────────────────────────────
// (u1) all 7 gid files exist in public/assets/music/
// ─────────────────────────────────────────────────────────────────────────────
test("(u1) all 7 MUSIC_FILES entries exist on disk in public/assets/music/", () => {
  const gids = Object.keys(MUSIC_FILES);
  assert.equal(gids.length, 7, "map has exactly 7 entries");
  for (const gid of gids) {
    const filename = MUSIC_FILES[gid];
    const fullPath = join(ROOT, "public", "assets", "music", filename);
    assert.ok(
      existsSync(fullPath),
      `public/assets/music/${filename} must exist on disk (gid="${gid}")`
    );
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// (u2) musicUrl resolves to /assets/music/<encoded-filename> for known gids
// ─────────────────────────────────────────────────────────────────────────────
test("(u2) musicUrl builds /assets/music/<encodeURIComponent(filename)> for each gid", () => {
  for (const [gid, filename] of Object.entries(MUSIC_FILES)) {
    const expected = `/assets/music/${encodeURIComponent(filename)}`;
    assert.equal(
      musicUrl(gid),
      expected,
      `musicUrl("${gid}") should equal "${expected}"`
    );
  }
});

test("(u2-spot) tee_ko encodes double-dot and space in COUSO K.O..m4a", () => {
  const url = musicUrl("tee_ko");
  // space → %20, dots stay as dots (encodeURIComponent does NOT encode dots)
  assert.equal(url, "/assets/music/COUSO%20K.O..m4a");
});

test("(u2-spot) fibbage encodes the ó accent in El Cousón.m4a", () => {
  const url = musicUrl("fibbage");
  // ó → %C3%B3 (UTF-8 percent-encoded)
  assert.equal(url, "/assets/music/El%20Cous%C3%B3n.m4a");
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
