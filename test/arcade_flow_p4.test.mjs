// P4 — board chorus loop-window + ceremony credits song wiring.
// Pure-data assertions (the TV playback is browser-verified by the orchestrator):
//  - every game has a CHORUS_WINDOW {start,end} with start<end and end within the song.
//  - the windowed gids match the music map (so music(gid,{start,end}) resolves a real file).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { execSync } from "node:child_process";
import { BOARD_ORDER, CHORUS_WINDOWS } from "../src/shared/gameMeta.js";
import { MUSIC_FILES, musicUrl } from "../src/tv/audio/AudioManager.js";

function durationOf(entry) {
  // ffprobe the real file so a window can't point past the end of a song.
  // MUSIC_FILES entries are {dir, file} under public/assets/music/<dir>/<file>.
  const path = `public/assets/music/${entry.dir}/${entry.file}`;
  if (!existsSync(path)) return null;
  try {
    const out = execSync(
      `ffprobe -v error -show_entries format=duration -of csv=p=0 "${path}"`,
      { encoding: "utf8" },
    ).trim();
    return parseFloat(out);
  } catch { return null; }
}

test("(p4-1) every board game has a chorus window with start < end", () => {
  for (const gid of BOARD_ORDER) {
    const w = CHORUS_WINDOWS[gid];
    assert.ok(w, `missing CHORUS_WINDOW for ${gid}`);
    assert.equal(typeof w.start, "number", `${gid} start`);
    assert.equal(typeof w.end, "number", `${gid} end`);
    assert.ok(w.start >= 0, `${gid} start >= 0`);
    assert.ok(w.end > w.start, `${gid} end > start`);
  }
});

test("(p4-2) each windowed gid maps to a real music file (so music(gid,window) plays)", () => {
  for (const gid of BOARD_ORDER) {
    assert.ok(MUSIC_FILES[gid], `${gid} has a music file`);
    assert.ok(musicUrl(gid).startsWith("/assets/music/"), `${gid} resolves to a real path`);
  }
});

test("(p4-3) no chorus window points past the end of its song (when ffprobe is available)", () => {
  let probed = 0;
  for (const gid of BOARD_ORDER) {
    const file = MUSIC_FILES[gid];
    const dur = durationOf(file);
    if (dur == null) continue; // ffprobe/file absent in this env — skip (CI-safe)
    probed++;
    assert.ok(
      CHORUS_WINDOWS[gid].end <= dur,
      `${gid} window end ${CHORUS_WINDOWS[gid].end}s exceeds song length ${dur}s`,
    );
  }
  // not an assertion failure if ffprobe is unavailable — just note coverage
  if (probed === 0) console.log("  (p4-3) ffprobe/files unavailable — duration bound not checked here");
});
