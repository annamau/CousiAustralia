// Audio system. Bus model BGM ← SFX ← Voice; BGM ducks under Voice via GainNode
// automation (research: no WebAudio sidechain — ramp gain). CC0 OGG SFX/music drop
// in at public/assets/audio/* (P9). Until then, PROCEDURAL fallback SFX via WebAudio
// so the juice is audible now (a real "ba-dum"/ding/buzz), and music no-ops silently.
// (TV_ENGINE_SPEC §8)
import { CUE } from "../../shared/protocol.js";

// ── per-game song map (P11 new vocal tracks) ─────────────────────────────────
// gid → {dir, file} under public/assets/music/<dir>/<file>. These are the new
// full-vocal masters (replacing the old flat oldies/*.m4a set). "lobby" is the
// join-lobby vocal (intro/) and "credits" the ceremony/credits vocal (end_music/).
export const MUSIC_FILES = {
  fibbage:              { dir: "elcouson",      file: "El Couson v1.mp3" },
  split_the_room:       { dir: "divide-couso",  file: "Divide the Couso v1.mp3" },
  quixort:               { dir: "couso-order",  file: "Cous-Order v2.mp3" },
  survive_the_internet: { dir: "survive-couso", file: "Survive the Couso v1.mp3" },
  bracketeering:        { dir: "lacousamayor",  file: "La Cousa Mayor v4.mp3" },
  tee_ko:                { dir: "cousoko",      file: "Couso K.O. v2.mp3" },
  lobby:                 { dir: "intro",        file: "Lobby v1.mp3" },
  credits:               { dir: "end_music",    file: "Credits v1.mp3" },
  // EL COUSÓN (fibbage) in-game ambience — 4 phase-mapped instrumentals (RMS/peak/
  // crest-factor researched, not filename guesses; see docs/specs/GAME_FIDELITY_EL_COUSON.md
  // §7). The "fibbage" entry above (full-vocal) stays the selection-screen/credits theme —
  // these are separate names so FibbageScene can swap ambience per sub-phase without
  // touching that wiring.
  fibbage_write:  { dir: "elcouson", file: "Instrumental 1.mp3" }, // lie-writing: widest dynamic range, quietest floor
  fibbage_vote:   { dir: "elcouson", file: "Instrumental 2.mp3" }, // voting: highest transient activity — tension
  fibbage_reveal: { dir: "elcouson", file: "Instrumental 3.mp3" }, // reveal/scoring: loudest RMS — payoff energy
  fibbage_next:   { dir: "elcouson", file: "Instrumental 4.mp3" }, // next-round loop / final wrap: tight punchy closer
  // COUS-ORDEN (quixort) in-game ambience — 4 phase-mapped instrumentals (RMS/crest-factor
  // researched; see docs/specs/GAME_FIDELITY_COUS_ORDEN.md §9). The "quixort" entry above
  // (full-vocal) stays the selection-screen/credits theme — these are separate names so
  // QuixortScene can swap ambience per sub-phase without touching that wiring.
  quixort_practice: { dir: "couso-order", file: "Instrumental 2.mp3" }, // practice: quietest/most spacious — low-pressure onboarding
  quixort_sort:     { dir: "couso-order", file: "Instrumental 3.mp3" }, // scored sort under countdown: loudest, least dynamic — ticking-clock concentration
  quixort_reveal:   { dir: "couso-order", file: "Instrumental 1.mp3" }, // reveal/scoring: hot but dynamic — room for SFX accents
  quixort_cierre:   { dir: "couso-order", file: "Instrumental 4.mp3" }, // final wrap: sparse-on-average, highest peaks — "big hit then breathe"
  // DIVIDE A COUSO (split_the_room) in-game ambience — 4 phase-mapped instrumentals
  // (LUFS/RMS/LRA researched; see docs/specs/GAME_FIDELITY_DIVIDE_A_COUSO.md §9). The
  // "split_the_room" entry above (full-vocal) stays the selection-screen/credits theme —
  // these are separate names so SplitScene can swap ambience per sub-phase without
  // touching that wiring.
  split_fill:   { dir: "divide-couso", file: "Instrumental 2.mp3" }, // author writes the {{BLANK}}: quiet-but-present, focused-writing bed
  split_vote:   { dir: "divide-couso", file: "Instrumental 1.mp3" }, // SÍ/NO vote: loudest/most consistent — driving tension-holding loop
  split_reveal: { dir: "divide-couso", file: "Instrumental 4.mp3" }, // split % reveal: widest dynamic swing — mirrors the needle's swing
  split_cierre: { dir: "divide-couso", file: "Instrumental 3.mp3" }, // final wrap: longest/most "settled" — comfortable scoreboard-hold bed
  // SOBREVIVE A COUSO (survive_the_internet) in-game ambience — 4 phase-mapped
  // instrumentals (RMS/crest-factor researched; see
  // docs/specs/GAME_FIDELITY_SOBREVIVE_A_COUSO.md §8). The "survive_the_internet"
  // entry above (full-vocal) stays the selection-screen/credits theme — these are
  // separate names so SurviveScene can swap ambience per sub-phase without touching
  // that wiring.
  survive_answer: { dir: "survive-couso", file: "Instrumental 2.mp3" }, // write the innocent answer: shortest/punchiest — tight "just type something" phase
  survive_twist:  { dir: "survive-couso", file: "Instrumental 4.mp3" }, // write the twist: mellow bed + hot transient peaks — mischievous, building character
  survive_vote:   { dir: "survive-couso", file: "Instrumental 1.mp3" }, // vote the cruelest: loudest/most driving — chaotic competitive crunch
  survive_reveal: { dir: "survive-couso", file: "Instrumental 3.mp3" }, // reveal+scoreboard loop (now 3x for 4 rounds): by far the longest — absorbs repeats without sounding stale
  // LA COUSA MAYOR in-game ambience — keep the full vocal master for board preview
  // and final game credits, but use instrumentals while players answer/bet/vote.
  bracketeering_octavos: { dir: "lacousamayor", file: "Instrumental 1.mp3" },
  bracketeering_cuartos: { dir: "lacousamayor", file: "Instrumental 2.mp3" },
  bracketeering_semis: { dir: "lacousamayor", file: "Instrumental 3.mp3" },
  bracketeering_final: { dir: "lacousamayor", file: "Instrumental 4.mp3" },
  bracketeering_answer: { dir: "lacousamayor", file: "Instrumental 2.mp3" },
  bracketeering_bracket: { dir: "lacousamayor", file: "Instrumental 3.mp3" },
  bracketeering_battle: { dir: "lacousamayor", file: "Instrumental 4.mp3" },
  bracketeering_reveal: { dir: "lacousamayor", file: "Instrumental 1.mp3" },
  // COUSO K.O. (tee_ko) in-game ambience — 4 phase-mapped instrumentals (LUFS/
  // transient-density researched; see docs/specs/GAME_FIDELITY_COUSO_KO.md §9).
  // The "tee_ko" entry above (full-vocal) stays the selection-screen/credits
  // theme — these are separate names so TeeKoScene can swap ambience per
  // sub-phase without touching that wiring. With the 3-round gauntlet structure,
  // tee_ko_build repeats per build round (R1 full, R2 lighter) and tee_ko_gauntlet
  // repeats per gauntlet round INCLUDING the finals-only round 3 — both just keep
  // looping (music() no-ops on a same-name repeat push), no restart-per-round.
  tee_ko_build:    { dir: "cousoko", file: "Instrumental 2.mp3" }, // draw+slogan (manos a la obra): quietest, widest dynamic range — calm solo drawing/writing
  tee_ko_assemble: { dir: "cousoko", file: "Instrumental 3.mp3" }, // build (se cose la camiseta): longest runtime, smooth but dense — anticipatory build-up
  tee_ko_gauntlet: { dir: "cousoko", file: "Instrumental 4.mp3" }, // gauntlet voting/reveal (el gauntlet): shortest, punchiest, most compressed — fight music
  tee_ko_champion: { dir: "cousoko", file: "Instrumental 1.mp3" }, // champion crowning (la camiseta campeona): hottest peak, cleanest floor — triumphant
};

export const GAMEPLAY_MUSIC_GAIN = 0.28;

/** Pure URL builder — no DOM, testable under node:test.
 *  Known gids → /assets/music/<dir>/<encodeURIComponent(filename)>
 *  Unknown names → legacy /assets/audio/music/<name>.ogg (keeps existing callers working). */
export function musicUrl(name) {
  const entry = MUSIC_FILES[name];
  if (entry) return `/assets/music/${entry.dir}/${encodeURIComponent(entry.file)}`;
  return `/assets/audio/music/${name}.ogg`;
}

export function musicGainFor(name, opts = {}) {
  if (Number.isFinite(opts.gain)) return Math.max(0, Math.min(1, opts.gain));
  if (opts.gameplay) return GAMEPLAY_MUSIC_GAIN;
  const entry = MUSIC_FILES[name];
  return String(entry?.file || "").toLowerCase().startsWith("instrumental")
    ? GAMEPLAY_MUSIC_GAIN
    : 1;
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
    this.musicVol = LS("despedida_vol_music", 0.45);
    this.sfxVol = LS("despedida_vol_sfx", 0.85);
    this._duckMul = 1; // ducking multiplier applied on top of musicVol
    this._trackMusicGain = 1; // lowered for in-game instrumental beds
    // Master MUTE — DEFAULT ON for now (silent boot so it doesn't bother people during
    // dev). Toggle with the M key (main.js) or the ⚙ menu. Persisted across reloads.
    // 1 = muted, 0 = audible. Applied to the master gain (kills music+sfx+voice at once).
    this.muted = LS("despedida_muted", 1) ? true : false;
  }

  // ── master mute (the M key / ⚙) ─────────────────────────────────────────────
  _masterLevel() { return this.muted ? 0 : 0.9; }
  _bgmLevel() { return this.musicVol * this._trackMusicGain * this._duckMul; }
  _setTrackMusicGain(gain) {
    this._trackMusicGain = Math.max(0, Math.min(1, Number.isFinite(gain) ? gain : 1));
    if (this.bgmGain) this.bgmGain.gain.value = this._bgmLevel();
  }
  setMuted(on) {
    this.muted = !!on;
    SET("despedida_muted", this.muted ? 1 : 0);
    this._ensure();
    if (this.master) this.master.gain.value = this._allPaused ? 0 : this._masterLevel();
    // Unmuting is a user gesture: resume a suspended ctx AND get the music PLAYING.
    // The boot-time autoplay was likely BLOCKED (muted, no gesture), leaving the <audio>
    // element paused — and sometimes the MediaElementSource captured a paused element
    // that won't restart with a bare .play(). The bulletproof path: re-create the track
    // from scratch INSIDE this gesture (forceMusic), which reliably satisfies autoplay.
    if (!this.muted && !this._allPaused) {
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
  _setTimer(fn, ms) {
    const timers = this._pauseTimers || (this._pauseTimers = new Set());
    const h = setTimeout(() => {
      timers.delete(h);
      if (!this._allPaused) fn();
    }, ms);
    timers.add(h);
    return h;
  }
  _clearPauseTimers() {
    for (const h of this._pauseTimers || []) clearTimeout(h);
    this._pauseTimers?.clear?.();
  }
  // Esc pause menu: silence the entire audio graph, not just the BGM element.
  // This freezes BGM, kills pending procedural SFX timers, cancels voice ducking,
  // and suspends WebAudio so real SFX/voice buffers cannot continue underneath.
  pauseAll() {
    if (this._allPaused) return;
    this._allPaused = true;
    this.pauseMusic();
    this._clearPauseTimers();
    clearTimeout(this._unduckT);
    this._unduckT = null;
    this._duckMul = 1;
    this._ensure();
    if (this.bgmGain) {
      try { this.bgmGain.gain.cancelScheduledValues(this.ctx?.currentTime || 0); } catch {}
      this.bgmGain.gain.value = this._bgmLevel();
    }
    if (this.master) this.master.gain.value = 0;
    if (this.ctx && this.ctx.state === "running") this.ctx.suspend().catch(() => {});
  }
  resumeAll() {
    if (!this._allPaused) return;
    this._allPaused = false;
    this._ensure();
    if (this.master) this.master.gain.value = this._masterLevel();
    if (this.bgmGain) this.bgmGain.gain.value = this._bgmLevel();
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    this.resumeMusic();
  }
  // Friendly name of the track currently playing (for the AJUSTES panel).
  currentTrackName() {
    const NAMES = {
      lobby: "Lobby", credits: "Créditos", hub: "Tablero", fibbage: "El Cousón", split_the_room: "Divide a Couso",
      quixort: "Cous-Orden", survive_the_internet: "Sobrevive a Couso", bracketeering: "La Cousa Mayor", tee_ko: "Couso K.O.",
      fibbage_write: "El Cousón (mintiendo)", fibbage_vote: "El Cousón (votando)",
      fibbage_reveal: "El Cousón (revelando)", fibbage_next: "El Cousón (siguiente ronda)",
      quixort_practice: "Cous-Orden (práctica)", quixort_sort: "Cous-Orden (ordenando)",
      quixort_reveal: "Cous-Orden (revelando)", quixort_cierre: "Cous-Orden (cierre)",
      split_fill: "Divide a Couso (rellenando)", split_vote: "Divide a Couso (votando)",
      split_reveal: "Divide a Couso (revelando)", split_cierre: "Divide a Couso (cierre)",
      survive_answer: "Sobrevive a Couso (respondiendo)", survive_twist: "Sobrevive a Couso (retorciendo)",
      survive_vote: "Sobrevive a Couso (votando)", survive_reveal: "Sobrevive a Couso (revelando)",
      bracketeering_octavos: "La Cousa Mayor (octavos)",
      bracketeering_cuartos: "La Cousa Mayor (cuartos)",
      bracketeering_semis: "La Cousa Mayor (semifinal)",
      bracketeering_final: "La Cousa Mayor (final)",
      bracketeering_answer: "La Cousa Mayor (respondiendo)",
      bracketeering_bracket: "La Cousa Mayor (cuadro)",
      bracketeering_battle: "La Cousa Mayor (cruce)",
      bracketeering_reveal: "La Cousa Mayor (revelando)",
    };
    const n = this._musicName;
    return n ? (NAMES[n] || n) : "—";
  }

  _ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = this._masterLevel(); this.master.connect(this.ctx.destination);
    this.bgmGain = this.ctx.createGain(); this.bgmGain.gain.value = this._bgmLevel(); this.bgmGain.connect(this.master);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = this.sfxVol; this.sfxGain.connect(this.master);
    this.voiceGain = this.ctx.createGain(); this.voiceGain.gain.value = 1.0; this.voiceGain.connect(this.master);
  }

  /** Call from a user gesture (host keypress/click) so audio can start. */
  unlock() {
    this._ensure();
    if (this._allPaused) { this._unlocked = true; return; }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    this._unlocked = true;
  }

  /**
   * The FIRST host gesture unlocks party audio. Audio boots muted (autoplay
   * policy), so on load the lobby's music() call is silent; without this the host had
   * to press SONANDO (or switch a carousel game) before any sound. Here, inside the
   * gesture, we unmute and (re)start the current track, if a scene has requested one.
   * Idempotent: only fires once (guarded by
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
    // Start only a scene-owned track. The opening trailer has its own video audio; the
    // join-lobby scene will request "lobby" after the trailer hands off.
    const name = this._musicName;
    if (name) this.forceMusic(name);
  }

  // ── volume control (the ⚙ settings sliders) ─────────────────────────────────
  setMusicVolume(v) {
    this.musicVol = Math.max(0, Math.min(1, v)); SET("despedida_vol_music", this.musicVol);
    this._ensure();
    if (this.bgmGain) this.bgmGain.gain.value = this._bgmLevel();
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
    if (this._allPaused) return;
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
    if (this._allPaused) return;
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
  //
  // First real SFX assets landed in this project (GAME_FIDELITY_SOBREVIVE_A_COUSO.md
  // §9 — sourced for SOBREVIVE A COUSO's reveal beats, all CC0/public-domain, verified
  // by direct download — every other cue in the project is still 100% procedural):
  //   public/assets/audio/sfx/reveal_sting.ogg       ← "Alert/Notification Sound" by
  //     frosty ham, CC0, opengameart.org/content/alertnotification-sound (trimmed: no,
  //     used as-is, 1.0s) — per-item vote-reveal sting (CUE.REVEAL_STING).
  //   public/assets/audio/sfx/win_fanfare.ogg        ← "Win sound effect" by Listener,
  //     CC0, opengameart.org/content/win-sound-effect (used as-is, 4.4s) — Best Burn
  //     winner / any normal-stakes win (CUE.WIN_FANFARE, also fired by beats/crown()).
  //   public/assets/audio/sfx/double_win_fanfare.ogg ← "Victory Fanfare Short"
  //     ("Heavy_ConceptB.wav") by cynicmusic (cynicmusic.com / pixelsphere.org), CC0,
  //     opengameart.org/content/victory-fanfare-short (trimmed to first 5s + fade-out
  //     from an 11.8s original) — Final Round's doubled-stakes Best Burn, layered on
  //     top of WIN_FANFARE (CUE.DOUBLE_WIN_FANFARE). NOTE: the author's page asks
  //     users to contact them as a courtesy/shoutout — not a license condition (the
  //     CC0 badge is unconditional), but worth honoring if this ships publicly.
  //   public/assets/audio/sfx/crowd_ooh.ogg          ← "Applause in a large hall or
  //     church" by eXpl0it3r, CC0, opengameart.org/content/applause-in-a-large-hall-
  //     or-church (trimmed to first 3s + fade-out from a 39s original) — the pity-
  //     bonus beat's crowd reaction (CUE.CROWD_OOH).
  _playBuffer(buf, vol = 1) {
    if (this._allPaused) return;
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
    if (this._allPaused) return;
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
      case CUE.DOUBLE_WIN_FANFARE: this._fanfare(); this._setTimer(() => this._fanfare(), 260); break; // bigger: two layered fanfares
      // ZASCA = the twist-slam punch. Low body thump (150→45Hz sine, sharp) + a
      // tiny bright noise "smack" transient. Procedural fallback for zasca.ogg.
      case CUE.ZASCA: this._blip(150, 0.2, "sine", 0.6, 45); this._noise(0.04, 0.35); break;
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
    this._setTimer(() => this._blip(base * 1.5, 0.14, type, 0.32), 110); // a little flourish
    if (h & 1) this._noise(0.18, 0.18);       // half of them get a percussive layer
  }

  _fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this._setTimer(() => this._blip(f, 0.22, "triangle", 0.45), i * 90));
  }

  // ── voice line → duck BGM + (optionally) play a real voice OGG ──────────────
  // Pass a `line` key (e.g. a persona id) to play /assets/audio/voice/{line}.ogg on the
  // voice bus — this is the drop-in slot for the cloned-Couso one-liners (P10). If the
  // OGG is absent we still duck for `holdMs` so an on-screen speech bubble reads cleanly.
  // _voiceBuf: key -> AudioBuffer|null (null = absent → duck-only).
  voice(line = null, holdMs = 1800) {
    if (this._allPaused) return;
    this._ensure();
    if (!this.ctx || !this.bgmGain) return;
    const t = this.ctx.currentTime;
    this._duckMul = 0.22;
    this.bgmGain.gain.cancelScheduledValues(t);
    this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, t);
    this.bgmGain.gain.exponentialRampToValueAtTime(Math.max(0.001, this._bgmLevel()), t + 0.15);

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
    this._unduckT = this._setTimer(() => this.unduck(), hold);
  }
  unduck() {
    if (!this.ctx || !this.bgmGain) return;
    const t = this.ctx.currentTime;
    this._duckMul = 1;
    this.bgmGain.gain.cancelScheduledValues(t);
    this.bgmGain.gain.exponentialRampToValueAtTime(Math.max(0.001, this._bgmLevel()), t + 0.4);
  }

  // ── music per game (HTMLAudio loop routed through bgmGain so volume works) ────
  // opts: { start, end } — when both are numbers, seeks to `start` on loadedmetadata
  // and timeupdate-seeks back to `start` when currentTime >= `end` (chorus loop-window).
  // a.loop=true is kept as a backstop in case timeupdate fires late past the seam.
  music(name, opts = {}) {
    // `force` (from forceMusic) re-creates the track even if it's the active name —
    // used by the unmute / first-gesture path where the boot autoplay was blocked.
    const trackGain = musicGainFor(name, opts);
    if (this._musicName === name && !opts.force) {
      this._setTrackMusicGain(trackGain);
      return;
    }
    // stopMusic() blanks _musicName, so set the name AFTER it — otherwise the active
    // track name was always wiped to null (menu showed "—", and forceMusic lost it).
    this.stopMusic();
    this._musicName = name;
    this._trackMusicGain = trackGain;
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
      } catch { /* fallback: element volume */ a.volume = this._bgmLevel(); }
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
    this._musicName = null;
  }

  // (Removed: the procedural 8-bit "hub" board music — hubMusic/_startProcMusic/_note/
  // _hat/_stopProcMusic. The board now plays each selected game's real chorus via the
  // music() call in LobbyScene._loadGame, so the synth bed is no longer needed.)
  // NOTE: _blip() above is SFX (not music) and stays.
}

export const AudioManager = new Bus();
