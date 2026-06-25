// Audio system. Bus model BGM ← SFX ← Voice; BGM ducks under Voice via GainNode
// automation (research: no WebAudio sidechain — ramp gain). CC0 OGG SFX/music drop
// in at public/assets/audio/* (P9). Until then, PROCEDURAL fallback SFX via WebAudio
// so the juice is audible now (a real "ba-dum"/ding/buzz), and music no-ops silently.
// (TV_ENGINE_SPEC §8)
import { CUE } from "../../shared/protocol.js";

class Bus {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.voiceGain = null;
    this._music = null; // current music HTMLAudio loop (when files exist)
    this._unlocked = false;
  }

  _ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.ctx.destination);
    this.bgmGain = this.ctx.createGain(); this.bgmGain.gain.value = 0.55; this.bgmGain.connect(this.master);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.85; this.sfxGain.connect(this.master);
    this.voiceGain = this.ctx.createGain(); this.voiceGain.gain.value = 1.0; this.voiceGain.connect(this.master);
  }

  /** Call from a user gesture (host keypress/click) so audio can start. */
  unlock() {
    this._ensure();
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    this._unlocked = true;
  }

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

  cue(name) {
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
      default: break;
    }
  }

  _fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this._blip(f, 0.22, "triangle", 0.45), i * 90));
  }

  // ── voice line → duck BGM (research: GainNode exponential ramp) ─────────────
  voice(/* alias */) {
    this._ensure();
    if (!this.ctx || !this.bgmGain) return;
    const t = this.ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(t);
    this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, t);
    this.bgmGain.gain.exponentialRampToValueAtTime(0.12, t + 0.15); // duck (never to 0)
    // (when real OGG voice lines exist, restore on their onended; here, auto-restore)
    setTimeout(() => this.unduck(), 1800);
  }
  unduck() {
    if (!this.ctx || !this.bgmGain) return;
    const t = this.ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(t);
    this.bgmGain.gain.exponentialRampToValueAtTime(0.55, t + 0.4);
  }

  // ── music per game (HTMLAudio loop when the CC0 OGG exists) ─────────────────
  music(name) {
    if (this._musicName === name) return;
    this._musicName = name;
    this.stopMusic();
    const url = `/assets/audio/music/${name}.ogg`;
    const a = new Audio(url);
    a.loop = true; a.volume = 0.0;
    a.play().then(() => {
      // route through bgm gain isn't possible for HTMLAudio without MediaElementSource;
      // simple fade-in via element volume (master/bgm gain still gate procedural SFX).
      this._music = a;
      let v = 0; const fade = setInterval(() => { v = Math.min(0.5, v + 0.05); a.volume = v; if (v >= 0.5) clearInterval(fade); }, 60);
    }).catch(() => { /* OGG absent → silent, fine */ });
  }
  stopMusic() { if (this._music) { try { this._music.pause(); } catch {} this._music = null; } this._musicName = null; }
}

export const AudioManager = new Bus();
