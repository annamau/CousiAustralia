// Audio system. Bus model BGM ← SFX ← Voice; BGM ducks under Voice via GainNode
// automation (research: no WebAudio sidechain — ramp gain). CC0 OGG SFX/music drop
// in at public/assets/audio/* (P9). Until then, PROCEDURAL fallback SFX via WebAudio
// so the juice is audible now (a real "ba-dum"/ding/buzz), and music no-ops silently.
// (TV_ENGINE_SPEC §8)
import { CUE } from "../../shared/protocol.js";

// ── per-game .m4a song map (P1 Audio foundation) ─────────────────────────────
// gid → filename in public/assets/music/. Verified against gameMeta.js `original`
// fields + the song doc. Export so tests can assert file presence + URL encoding.
export const MUSIC_FILES = {
  fibbage:             "El Cousón.m4a",
  split_the_room:      "Divide a Couso.m4a",
  quixort:             "COUS-ORDEN.m4a",
  survive_the_internet:"SOBREVIVE A COUSO.m4a",
  bracketeering:       "LA COUSA MAYOR.m4a",
  tee_ko:              "COUSO K.O..m4a",
  lobby:               "The Couso Show (Lounge Version).m4a",
};

/** Pure URL builder — no DOM, testable under node:test.
 *  Known gids → /assets/music/<encodeURIComponent(filename)>
 *  Unknown names → legacy /assets/audio/music/<name>.ogg (keeps existing callers working). */
export function musicUrl(name) {
  const file = MUSIC_FILES[name];
  if (file) return `/assets/music/${encodeURIComponent(file)}`;
  return `/assets/audio/music/${name}.ogg`;
}

const LS = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : Number(v); } catch { return d; } };
const SET = (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} };

class Bus {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.voiceGain = null;
    this._music = null; // current music HTMLAudio element
    this._musicNode = null; // its MediaElementAudioSourceNode (routed through bgmGain)
    this._unlocked = false;
    // persisted user volumes (0..1) — música = bgm, efectos = sfx
    this.musicVol = LS("despedida_vol_music", 0.55);
    this.sfxVol = LS("despedida_vol_sfx", 0.85);
    this._duckMul = 1; // ducking multiplier applied on top of musicVol
    // Master MUTE — DEFAULT ON for now (silent boot so it doesn't bother people during
    // dev). Toggle with the M key (main.js) or the ⚙ menu. Persisted across reloads.
    // 1 = muted, 0 = audible. Applied to the master gain (kills music+sfx+voice at once).
    this.muted = LS("despedida_muted", 1) ? true : false;
  }

  // ── master mute (the M key / ⚙) ─────────────────────────────────────────────
  _masterLevel() { return this.muted ? 0 : 0.9; }
  setMuted(on) {
    this.muted = !!on;
    SET("despedida_muted", this.muted ? 1 : 0);
    this._ensure();
    if (this.master) this.master.gain.value = this._masterLevel();
    // Unmuting is a user gesture: resume a suspended ctx AND get the music PLAYING.
    // The boot-time autoplay was likely BLOCKED (muted, no gesture), leaving the <audio>
    // element paused — and sometimes the MediaElementSource captured a paused element
    // that won't restart with a bare .play(). The bulletproof path: re-create the track
    // from scratch INSIDE this gesture (forceMusic), which reliably satisfies autoplay.
    if (!this.muted) {
      if (this.ctx?.state === "suspended") this.ctx.resume().catch(() => {});
      this._unlocked = true;
      const name = this._musicName;
      if (name) {
        if (!this._music || this._music.paused) {
          this.forceMusic(name); // re-create + play the current track in the gesture
        }
      }
    }
  }

  // Force (re)start the current/given track even if it's already the active name —
  // used by unmute so a track whose autoplay was blocked at boot actually starts.
  forceMusic(name, opts = {}) {
    // force:true re-creates the track even when it's already the active name, WITHOUT
    // blanking _musicName first (which left a null window the board's own music() call
    // could race → menu track name showed "—").
    this.music(name, { ...opts, force: true });
  }
  toggleMute() { this.setMuted(!this.muted); return this.muted; }
  isMuted() { return this.muted; }
  // Pause/resume the music element WITHOUT forgetting the track (for the Esc pause menu).
  // Remembers whether it was actually playing so resume doesn't start music that was off.
  pauseMusic() {
    if (this._music && !this._music.paused) { this._wasPlaying = true; try { this._music.pause(); } catch {} }
    else { this._wasPlaying = false; }
  }
  resumeMusic() {
    if (this._wasPlaying && this._music && this._music.paused && !this.muted) {
      this._music.play().catch(() => {});
    }
    this._wasPlaying = false;
  }
  // Friendly name of the track currently playing (for the AJUSTES panel).
  currentTrackName() {
    const NAMES = { lobby: "Couso Show", hub: "Tablero", fibbage: "El Cousón", split_the_room: "Divide a Couso", quixort: "Cous-Orden", survive_the_internet: "Sobrevive a Couso", bracketeering: "La Cousa Mayor", tee_ko: "Couso K.O." };
    const n = this._musicName;
    return n ? (NAMES[n] || n) : "—";
  }

  _ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = this._masterLevel(); this.master.connect(this.ctx.destination);
    this.bgmGain = this.ctx.createGain(); this.bgmGain.gain.value = this.musicVol; this.bgmGain.connect(this.master);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = this.sfxVol; this.sfxGain.connect(this.master);
    this.voiceGain = this.ctx.createGain(); this.voiceGain.gain.value = 1.0; this.voiceGain.connect(this.master);
  }

  /** Call from a user gesture (host keypress/click) so audio can start. */
  unlock() {
    this._ensure();
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    this._unlocked = true;
  }

  /**
   * The FIRST host gesture turns the party music ON. Audio boots muted (autoplay
   * policy), so on load the lobby's music() call is silent; without this the host had
   * to press SONANDO (or switch a carousel game) before any sound. Here, inside the
   * gesture, we unmute and (re)start the current track — falling back to the lobby
   * theme if no scene has requested one yet. Idempotent: only fires once (guarded by
   * _firstGestureDone) so later clicks don't fight a user who chose to mute.
   */
  startOnFirstGesture() {
    if (this._firstGestureDone) return;
    this._firstGestureDone = true;
    this._ensure();
    if (this.ctx?.state === "suspended") this.ctx.resume().catch(() => {});
    this._unlocked = true;
    // unmute (this is the moment the party's sound comes on)
    if (this.muted) { this.muted = false; SET("despedida_muted", 0); }
    if (this.master) this.master.gain.value = this._masterLevel();
    // start the current track in-gesture (forceMusic re-creates it so autoplay is satisfied)
    const name = this._musicName || "lobby";
    this.forceMusic(name);
  }

  // ── volume control (the ⚙ settings sliders) ─────────────────────────────────
  setMusicVolume(v) {
    this.musicVol = Math.max(0, Math.min(1, v)); SET("despedida_vol_music", this.musicVol);
    this._ensure();
    if (this.bgmGain) this.bgmGain.gain.value = this.musicVol * this._duckMul;
  }
  setSfxVolume(v) {
    this.sfxVol = Math.max(0, Math.min(1, v)); SET("despedida_vol_sfx", this.sfxVol);
    this._ensure();
    if (this.sfxGain) this.sfxGain.gain.value = this.sfxVol;
  }
  getMusicVolume() { return this.musicVol; }
  getSfxVolume() { return this.sfxVol; }

  // ── procedural SFX (fallback until CC0 OGGs land) ───────────────────────────
  _blip(freq, dur, type = "square", vol = 0.5, slideTo = null) {
    this._ensure();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.sfxGain);
    o.start(t); o.stop(t + dur + 0.02);
  }

  _noise(dur, vol = 0.4) {
    this._ensure();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(g); g.connect(this.sfxGain);
    src.start(t);
  }

  // ── real-OGG SFX (preferred when present) ───────────────────────────────────
  // Drop /assets/audio/sfx/{name}.ogg to upgrade ANY cue (or add new ones like the
  // per-persona couso_spawn_* stings) to a real sample. Buffers are fetched+decoded
  // once and cached; if absent we fall through to the procedural fallback below so
  // the juice is audible today. _sfxBuf: name -> AudioBuffer | null (null = absent).
  _playBuffer(buf, vol = 1) {
    this._ensure();
    if (!this.ctx || !buf) return;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(g); g.connect(this.sfxGain);
    src.start(this.ctx.currentTime);
  }

  /** Try to play a cached OGG for `name`; kick off a fetch on first miss. Returns true
   *  iff a real sample was played this call (so cue() knows to skip the procedural one). */
  _tryOgg(name) {
    this._ensure();
    if (!this.ctx) return false;
    this._sfxBuf ||= new Map();
    if (this._sfxBuf.has(name)) {
      const buf = this._sfxBuf.get(name);
      if (buf) { this._playBuffer(buf); return true; }
      return false; // known-absent → use procedural
    }
    // first time we see this name: mark pending, fetch+decode, cache result.
    this._sfxBuf.set(name, null); // optimistic "absent" until decoded (avoids refetch storms)
    fetch(`/assets/audio/sfx/${name}.ogg`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
      .then((ab) => this.ctx.decodeAudioData(ab))
      .then((buf) => { this._sfxBuf.set(name, buf); })
      .catch(() => { /* leave null → procedural fallback stays */ });
    return false; // this first call uses the procedural fallback; later calls use the OGG
  }

  cue(name) {
    // a real OGG always wins if one has been dropped in (and decoded)
    if (this._tryOgg(name)) return;
    switch (name) {
      case CUE.SUBMIT_BLIP: this._blip(660, 0.08, "square", 0.35); break;
      case CUE.EVERYONE_IN: this._blip(523, 0.1, "triangle", 0.4, 784); break;
      case CUE.DRUMROLL: this._noise(0.5, 0.25); break;
      case CUE.REVEAL_STING: this._blip(330, 0.12, "sawtooth", 0.5, 110); break; // "ba-dum"
      case CUE.CORRECT_DING: this._blip(880, 0.18, "sine", 0.5, 1320); break;
      case CUE.WRONG_BUZZ: this._blip(140, 0.28, "sawtooth", 0.45, 90); break;
      case CUE.VOTE_TICK: this._blip(440, 0.05, "square", 0.22); break; // soft (research: keep low)
      case CUE.WIN_FANFARE: this._fanfare(); break;
      case CUE.WHOOSH: this._noise(0.3, 0.3); break;
      case CUE.CROWD_OOH: this._blip(300, 0.4, "sine", 0.35, 380); break;
      case CUE.GLITCH_STAB: this._blip(120, 0.1, "square", 0.4, 1000); break;
      default:
        // per-persona spawn stings (couso_spawn_*) have no real OGG yet → a distinct
        // procedural placeholder so each entrance is audible during playtest.
        if (typeof name === "string" && name.startsWith("couso_spawn_")) this._spawnSting(name);
        break;
    }
  }

  // A short, persona-flavored procedural sting (placeholder until the real OGG lands).
  // Deterministic per name so each persona sounds consistent, but distinct from others.
  _spawnSting(name) {
    let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    const base = 180 + (h % 7) * 60;          // 180–540 Hz root, varies per persona
    const type = ["square", "triangle", "sawtooth"][h % 3];
    this._blip(base, 0.12, type, 0.4, base * 2);            // rising "whoop" in
    setTimeout(() => this._blip(base * 1.5, 0.14, type, 0.32), 110); // a little flourish
    if (h & 1) this._noise(0.18, 0.18);       // half of them get a percussive layer
  }

  _fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this._blip(f, 0.22, "triangle", 0.45), i * 90));
  }

  // ── voice line → duck BGM + (optionally) play a real voice OGG ──────────────
  // Pass a `line` key (e.g. a persona id) to play /assets/audio/voice/{line}.ogg on the
  // voice bus — this is the drop-in slot for the cloned-Couso one-liners (P10). If the
  // OGG is absent we still duck for `holdMs` so an on-screen speech bubble reads cleanly.
  // _voiceBuf: key -> AudioBuffer|null (null = absent → duck-only).
  voice(line = null, holdMs = 1800) {
    this._ensure();
    if (!this.ctx || !this.bgmGain) return;
    const t = this.ctx.currentTime;
    this._duckMul = 0.22;
    this.bgmGain.gain.cancelScheduledValues(t);
    this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, t);
    this.bgmGain.gain.exponentialRampToValueAtTime(Math.max(0.001, this.musicVol * 0.22), t + 0.15);

    let hold = holdMs;
    if (line) {
      this._voiceBuf ||= new Map();
      if (this._voiceBuf.has(line)) {
        const buf = this._voiceBuf.get(line);
        if (buf) {
          // play on the voice bus and hold the duck for the clip's length
          const src = this.ctx.createBufferSource(); src.buffer = buf;
          src.connect(this.voiceGain); src.start(t);
          hold = Math.max(holdMs, buf.duration * 1000 + 250);
        }
      } else {
        // first time: fetch+decode+cache; this play falls back to duck-only
        this._voiceBuf.set(line, null);
        fetch(`/assets/audio/voice/${line}.ogg`)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
          .then((ab) => this.ctx.decodeAudioData(ab))
          .then((buf) => { this._voiceBuf.set(line, buf); })
          .catch(() => { /* no clone yet → duck-only, bubble carries the line */ });
      }
    }
    clearTimeout(this._unduckT);
    this._unduckT = setTimeout(() => this.unduck(), hold);
  }
  unduck() {
    if (!this.ctx || !this.bgmGain) return;
    const t = this.ctx.currentTime;
    this._duckMul = 1;
    this.bgmGain.gain.cancelScheduledValues(t);
    this.bgmGain.gain.exponentialRampToValueAtTime(Math.max(0.001, this.musicVol), t + 0.4);
  }

  // ── music per game (HTMLAudio loop routed through bgmGain so volume works) ────
  // opts: { start, end } — when both are numbers, seeks to `start` on loadedmetadata
  // and timeupdate-seeks back to `start` when currentTime >= `end` (chorus loop-window).
  // a.loop=true is kept as a backstop in case timeupdate fires late past the seam.
  music(name, opts = {}) {
    // `force` (from forceMusic) re-creates the track even if it's the active name —
    // used by the unmute / first-gesture path where the boot autoplay was blocked.
    if (this._musicName === name && !opts.force) return;
    // stopMusic() blanks _musicName, so set the name AFTER it — otherwise the active
    // track name was always wiped to null (menu showed "—", and forceMusic lost it).
    this.stopMusic();
    this._musicName = name;
    this._ensure();
    const url = musicUrl(name);
    const a = new Audio(url);
    a.loop = true; a.crossOrigin = "anonymous"; a.volume = 1.0; // gain handled by bgmGain
    // route into the WebAudio graph so the música slider + ducking apply
    if (this.ctx) {
      try {
        const node = this.ctx.createMediaElementSource(a);
        node.connect(this.bgmGain);
        this._musicNode = node;
      } catch { /* fallback: element volume */ a.volume = this.musicVol; }
    }
    // loop-window: seek to start on load, then timeupdate loops within [start, end).
    // Turn OFF element-loop here so it can't race the window and blip to 0 when `end`
    // sits near the track's natural end — the timeupdate seek is the sole loop now.
    const { start, end } = opts;
    if (typeof start === "number" && typeof end === "number") {
      a.loop = false;
      a.addEventListener("loadedmetadata", () => { a.currentTime = start; }, { once: true });
      this._loopListener = () => { if (a.currentTime >= end) a.currentTime = start; };
      a.addEventListener("timeupdate", this._loopListener);
    }
    a.play().catch(() => { /* file absent → silent, fine */ });
    this._music = a;
  }
  stopMusic() {
    if (this._music) {
      if (this._loopListener) {
        try { this._music.removeEventListener("timeupdate", this._loopListener); } catch {}
        this._loopListener = null;
      }
      try { this._music.pause(); } catch {}
      this._music = null;
    }
    if (this._musicNode) { try { this._musicNode.disconnect(); } catch {} this._musicNode = null; }
    this._stopProcMusic();
    this._musicName = null;
  }

  // ── procedural "hub" music (license-free placeholder until a CC0 OGG drops in) ─
  // An upbeat looping bass + arpeggio groove for the game-select board. Plays only
  // if the real OGG is absent; routed through bgmGain so the volume slider works.
  hubMusic() {
    if (this._musicName === "__hub") return;
    this.stopMusic();
    this._ensure();
    if (!this.ctx) return;
    this._musicName = "__hub";
    // if a real board OGG exists, prefer it; else synth. Probe quickly.
    const probe = new Audio("/assets/audio/music/portal.ogg");
    probe.addEventListener("canplaythrough", () => { if (this._musicName === "__hub") this.music("portal"); }, { once: true });
    probe.addEventListener("error", () => { if (this._musicName === "__hub") this._startProcMusic(); }, { once: true });
    probe.load();
    // also start synth immediately so there's no silent gap; music() stops it if OGG loads
    this._startProcMusic();
  }

  _startProcMusic() {
    this._stopProcMusic();
    if (!this.ctx || !this.bgmGain) return;
    const ctx = this.ctx;
    const out = ctx.createGain(); out.gain.value = 0.5; out.connect(this.bgmGain);
    this._procOut = out;
    // C minor groovy hub: bass + bright arpeggio, 8-step loop @ ~112 BPM
    const bpm = 112, step = 60 / bpm / 2; // eighth-notes
    const bass = [130.81, 130.81, 196.00, 174.61, 155.56, 155.56, 196.00, 233.08]; // C3-ish walk
    const arp = [523.25, 622.25, 783.99, 622.25, 698.46, 622.25, 587.33, 466.16];
    let i = 0;
    const tick = () => {
      if (!this._procOut) return;
      const t = ctx.currentTime + 0.02;
      // bass (square, short)
      this._note(bass[i % 8], t, step * 0.9, "square", 0.18, out);
      // arp (triangle, plucky) on alternate-ish steps for movement
      if (i % 2 === 0 || i % 8 === 5) this._note(arp[i % 8], t, step * 0.7, "triangle", 0.12, out);
      // soft hat (noise) every step
      this._hat(t, out);
      i++;
      this._procTimer = setTimeout(tick, step * 1000);
    };
    tick();
  }
  _note(freq, t, dur, type, vol, dest) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
  }
  _hat(t, dest) {
    const n = Math.floor(this.ctx.sampleRate * 0.03);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0); for (let k = 0; k < n; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / n);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const g = this.ctx.createGain(); g.gain.value = 0.04;
    const hp = this.ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 7000;
    src.connect(hp); hp.connect(g); g.connect(dest); src.start(t);
  }
  _stopProcMusic() {
    if (this._procTimer) { clearTimeout(this._procTimer); this._procTimer = null; }
    if (this._procOut) { try { this._procOut.disconnect(); } catch {} this._procOut = null; }
  }
}

export const AudioManager = new Bus();
