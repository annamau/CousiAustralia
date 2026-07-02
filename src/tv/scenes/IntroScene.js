// IntroScene — the game's opening trailer. Plays /assets/video/intro_trailer.mp4
// full-screen WITH audio, over a "Created by …" credits strip, with a SPACE-to-skip
// prompt. When the video ends (or the host presses SPACE) we hand off to the LOBBY.
//
// This is a TV-LOCAL scene shown BEFORE the server's lobby — no protocol/server change.
// main.js plays it first, then goes to SCENE.LOBBY (and the server WELCOME refreshes that).
//
// Audio note: browsers block autoplay-WITH-SOUND until a user gesture. The TV's global
// first-gesture handler (main.js) unlocks WebAudio; here we additionally try to play with
// sound and, if the browser blocks it, fall back to muted and unmute on the first key/click.
// Video texture pattern mirrors CeremonyScene's winner-video (Texture.from(videoEl)).
import { Container, Graphics, Sprite, Texture, Text, TextStyle } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { hex, NEUTRAL } from "../../shared/theme.js";
import { Tweens } from "../core/tween.js";
import { AudioManager } from "../audio/AudioManager.js";

const VIDEO_SRC = "/assets/video/intro_trailer.mp4";

export class IntroScene extends Scene {
  /** @param {object} ctx  @param {() => void} onDone  called when the intro should hand off to the lobby */
  constructor(ctx, onDone) {
    super(ctx);
    this.key = "intro";
    this._onDone = typeof onDone === "function" ? onDone : () => {};
    this._handedOff = false;
    this._video = null;
    this._sprite = null;

    // black backdrop (fills any letterbox gap)
    const bg = new Graphics();
    bg.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex("#000000") });
    this.root.addChild(bg);

    this._buildVideo();
    this._buildCredits();
    this._buildSkipHint();

    // SPACE (or any key/click) → skip to the lobby. Bound here, removed on exit.
    this._onKey = (e) => {
      if (e.code === "Space" || e.key === " " || e.key === "Enter") { e.preventDefault?.(); this._finish(); }
    };
    window.addEventListener("keydown", this._onKey);
  }

  async enter() {}

  _buildVideo() {
    // The trailer carries its own audio. Keep the join-lobby music from bleeding over it.
    AudioManager.stopMusic();

    const vid = document.createElement("video");
    vid.src = VIDEO_SRC;
    vid.playsInline = true;
    vid.preload = "auto";
    vid.crossOrigin = "anonymous";
    vid.muted = false;          // we WANT the trailer's audio for a one-time intro…
    this._video = vid;

    const showSprite = () => {
      if (this._video !== vid || this._handedOff) return;
      if (this._sprite) return; // already built
      const tex = Texture.from(vid);
      const sp = new Sprite(tex);
      // contain-fit into the 1920×1080 design canvas (letterbox if needed)
      const vw = vid.videoWidth || 1920, vh = vid.videoHeight || 1080;
      const s = Math.min(DESIGN.w / vw, DESIGN.h / vh);
      sp.width = vw * s; sp.height = vh * s;
      sp.x = (DESIGN.w - sp.width) / 2; sp.y = (DESIGN.h - sp.height) / 2;
      this._sprite = sp;
      this.root.addChildAt(sp, 1); // above the black bg, below the credits/hint
    };

    // try to play with sound; if the browser blocks autoplay-with-audio, fall back to
    // muted playback and unmute on the first user gesture.
    const tryPlay = () => {
      vid.play().then(() => showSprite()).catch(() => {
        vid.muted = true;
        vid.play().then(() => {
          showSprite();
          const unmute = () => { try { vid.muted = false; } catch {} window.removeEventListener("keydown", unmute); window.removeEventListener("pointerdown", unmute); };
          window.addEventListener("keydown", unmute, { once: true });
          window.addEventListener("pointerdown", unmute, { once: true });
        }).catch(() => {});
      });
    };

    vid.addEventListener("loadeddata", showSprite, { once: true });
    vid.addEventListener("canplay", tryPlay, { once: true });
    vid.addEventListener("ended", () => this._finish(), { once: true });
    vid.addEventListener("error", () => this._finish(), { once: true }); // file missing/decoder fail → skip to lobby
    vid.load();
    // safety: if nothing plays within 4s (decode stall / missing file), hand off
    this.track(Tweens.delay(4).then(() => { if (!this._sprite && !this._handedOff) this._finish(); }));
  }

  _buildCredits() {
    // a small credits strip, bottom-left, fades in then sits
    const c = new Container();
    const made = new Text({
      text: "Un juego de",
      style: new TextStyle({ fontFamily: "Nunito", fontSize: 26, fontWeight: "800", fill: hex(NEUTRAL.cream) }),
    });
    made.x = 0; made.y = 0;
    const names = new Text({
      text: "Coke  &  NaveSpacial",
      style: new TextStyle({ fontFamily: "Lilita One, sans-serif", fontSize: 48, fontWeight: "400", fill: hex("#f2b138") }),
    });
    names.x = 0; names.y = 30;
    c.addChild(made, names);
    c.x = 70; c.y = DESIGN.h - 150;
    c.alpha = 0;
    this.root.addChild(c);
    this.track(Tweens.to(c, { alpha: 1 }, { duration: 0.8, delay: 0.6 }));
    // fade the credits out partway through so they don't sit the whole trailer
    this.track(Tweens.delay(7).then(() => { if (!this._handedOff) this.track(Tweens.to(c, { alpha: 0 }, { duration: 1.0 })); }));
  }

  _buildSkipHint() {
    const hint = new Text({
      text: "Pulsa ESPACIO para saltar",
      style: new TextStyle({ fontFamily: "Nunito", fontSize: 24, fontWeight: "800", fill: hex(NEUTRAL.cream) }),
    });
    hint.anchor.set(1, 1);
    hint.x = DESIGN.w - 60; hint.y = DESIGN.h - 50;
    hint.alpha = 0;
    this.root.addChild(hint);
    this._hint = hint;
    this.track(Tweens.to(hint, { alpha: 0.85 }, { duration: 0.6, delay: 1.2 }));
  }

  update(dt) {
    // gentle pulse on the skip hint so it reads as interactive
    if (this._hint) { this._t = (this._t || 0) + dt; this._hint.alpha = 0.55 + Math.sin(this._t * 2.4) * 0.3; }
  }

  _finish() {
    if (this._handedOff) return;
    this._handedOff = true;
    this._destroyVideo();
    this._onDone();
  }

  _destroyVideo() {
    if (this._video) {
      try { this._video.pause(); } catch {}
      try { this._video.removeAttribute("src"); this._video.srcObject = null; this._video.load(); } catch {}
      this._video = null;
    }
    if (this._sprite) { try { this._sprite.destroy(); } catch {} this._sprite = null; }
  }

  // Esc pause menu: freeze/resume the trailer video too (not just music + game timers).
  onPause(paused) {
    if (!this._video || this._handedOff) return;
    try { if (paused) this._video.pause(); else this._video.play().catch(() => {}); } catch {}
  }

  async exit() {
    window.removeEventListener("keydown", this._onKey);
    this._destroyVideo();
    await super.exit();
  }
}
