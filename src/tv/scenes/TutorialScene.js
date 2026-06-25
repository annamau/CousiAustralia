// TutorialScene — PHASE.TUTORIAL "CÓMO SE JUEGA" card, between INTRO and GAME.
// Renders SCENE.TUTORIAL {game, steps:[str], seconds, vip}: the game title, the
// per-game how-to steps (numbered, animating in one-by-one) and a per-game
// depleting Countdown (src/tv/core/Countdown.js). A hint line tells the room the
// VIP can SALTAR. Purely PRESENTATIONAL — the server advances on timeout or VIP
// SKIP_TUTORIAL; the TV never starts the game.
//
// Lifecycle (Scene base): constructor builds bg+root, enter() plays a soft sting,
// onTV() can re-sync the countdown seconds, update(dt) pumps the countdown.
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, fitHeading, label } from "../core/ui.js";
import { Tweens } from "../core/tween.js";
import { makeCountdown } from "../core/Countdown.js";
import { GAME_META } from "../../shared/gameMeta.js";
import { AudioManager } from "../audio/AudioManager.js";
import { CUE } from "../../shared/protocol.js";
import { titleSting } from "../beats/index.js";

export class TutorialScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "tutorial";
    this._t = 0;
    this._gid = "lobby"; // resolved from the payload in enter()
    this._cd = null;
    this._rows = [];
    this._stage = new Container();
    // bg + title are (re)built once the payload lands (we need the game theme).
    this._bgLayer = new Graphics(); this.root.addChild(this._bgLayer);
    this.root.addChild(this._stage);
  }

  // enter(data) gets the PHASE `state`, which for TUTORIAL is empty — the rich
  // payload {game,steps,seconds,vip} arrives a beat later via onTV (and main.js
  // replays the cached TV payload once this scene settles). So we only build here
  // if a game is already known; otherwise we wait for onTV to drive the build,
  // which avoids a one-frame fallback flash. A neutral lobby bg covers the gap.
  async enter(data) {
    this._built = false;
    this._paintBg(theme("lobby"));
    if (data && data.game) this._build(data);
  }

  _build(data) {
    if (this._built) return;
    this._built = true;
    const gid = data.game && GAME_META[data.game] ? data.game : (data.game || "lobby");
    this._gid = gid;
    const T = theme(gid);
    this._theme = T;
    const meta = GAME_META[gid];

    this._paintBg(T);

    // ── header: "CÓMO SE JUEGA" eyebrow + the game's display name ──────────────
    const eyebrow = heading("CÓMO SE JUEGA", { font: "Fredoka", size: 48, fill: T.c, shadow: NEUTRAL.ink, shadowOffset: 3 });
    eyebrow.pivot.set(eyebrow.width / 2, 0);
    eyebrow.x = DESIGN.w / 2; eyebrow.y = 70;
    this._stage.addChild(eyebrow);

    this._title = fitHeading(meta ? meta.name : "A JUGAR", { font: T.display, size: 96, fill: T.a, shadow: T.b, shadowOffset: 6 }, DESIGN.w - 520);
    this._title.pivot.set(this._title.width / 2, 0);
    this._title.x = DESIGN.w / 2; this._title.y = 132;
    this._stage.addChild(this._title);

    // ── steps panel (left/center) ─────────────────────────────────────────────
    const steps = Array.isArray(data.steps) && data.steps.length ? data.steps : ["Sigue las instrucciones en tu móvil.", "Mira la tele para los resultados."];
    const panelW = 1180, rowH = 132, padTop = 56, padBot = 48;
    const panelH = padTop + steps.length * rowH + padBot;
    const panel = stickerCard(panelW, panelH, { fill: T.surface, radius: 26, outlineW: 6 });
    panel.x = 130; panel.y = 320;
    this._stage.addChild(panel);

    steps.forEach((s, i) => {
      const row = this._stepRow(i + 1, s, panelW - 140, T);
      row.x = panel.x + 56; row.y = panel.y + padTop + i * rowH;
      // start hidden + offset; animate in one-by-one
      row.alpha = 0; row._baseX = row.x; row.x -= 50;
      this._stage.addChild(row);
      this._rows.push(row);
      Tweens.to(row, { alpha: 1, x: row._baseX }, { duration: 0.45, ease: "back.out", delay: 0.5 + i * 0.55 });
    });

    // ── countdown (right column) — per-game depleting spinner ─────────────────
    const seconds = Number.isFinite(data.seconds) ? data.seconds : 12;
    this._cd = makeCountdown(gid, { seconds, size: 300 });
    this._cd.x = DESIGN.w - 360; this._cd.y = 560;
    this._stage.addChild(this._cd);
    const cdLabel = label("EMPIEZA EN", { size: 30, fill: NEUTRAL.cream2, weight: "800", font: "Nunito" });
    cdLabel.x = this._cd.x - cdLabel.width / 2; cdLabel.y = this._cd.y - 230;
    this._stage.addChild(cdLabel);

    // ── VIP hint line ─────────────────────────────────────────────────────────
    const hintText = data.vip ? "El VIP puede saltar desde su móvil." : "Empieza solo en unos segundos…";
    this._hint = label(hintText, { size: 32, fill: T.text === NEUTRAL.ink ? NEUTRAL.ink : NEUTRAL.cream, weight: "800" });
    this._hint.x = (DESIGN.w - this._hint.width) / 2; this._hint.y = DESIGN.h - 84;
    this._hint.alpha = 0;
    this._stage.addChild(this._hint);
    Tweens.to(this._hint, { alpha: 1 }, { duration: 0.5, delay: 0.8 });

    // soft entrance sting on the title (no box-morph — this is a light interstitial)
    this.track(titleSting({ logo: this._title, particles: this.ctx.particles, accent: T.a }));
    AudioManager.cue(CUE.WHOOSH);
  }

  // one numbered step row: a circular ink badge + wrapped step text.
  _stepRow(n, text, textW, T) {
    const c = new Container();
    const badge = new Graphics();
    const r = 40;
    badge.circle(r, r, r).fill({ color: hex(T.a) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    c.addChild(badge);
    const num = label(String(n), { size: 46, fill: NEUTRAL.ink, font: T.display || "Fredoka", weight: "800" });
    num.x = r - num.width / 2; num.y = r - num.height / 2; c.addChild(num);
    const body = label(text, { size: 42, fill: NEUTRAL.cream, weight: "800" });
    if (T.text === NEUTRAL.ink) body.style.fill = hex(NEUTRAL.ink); // light worlds (survive/tee_ko) use ink text
    body.style.wordWrap = true; body.style.wordWrapWidth = textW - 110;
    body.x = 110; body.y = r - body.height / 2;
    c.addChild(body);
    return c;
  }

  _paintBg(T) {
    const g = this._bgLayer; g.clear();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    // subtle on-theme texture: faint diagonal accent hatching (flat, low alpha)
    for (let x = -DESIGN.h; x < DESIGN.w; x += 90) {
      g.moveTo(x, 0); g.lineTo(x + DESIGN.h, DESIGN.h);
    }
    g.stroke({ color: hex(T.a), width: 2, alpha: 0.05 });
  }

  // SCENE.TUTORIAL may stream an updated `seconds` (authoritative re-sync). If it
  // does, snap the countdown to it; otherwise the local tick keeps draining.
  onTV(d) {
    if (!d) return;
    // first real payload → build; or rebuild if the game changed (resume edge-case)
    if (!this._built && d.game) { this._build(d); return; }
    if (d.game && d.game !== this._gid) { this._reset(); this._build(d); return; }
    if (this._cd && Number.isFinite(d.seconds)) this._cd.setRemaining(d.seconds);
  }

  _reset() {
    this._stage.removeChildren().forEach((c) => c.destroy({ children: true }));
    this._rows.length = 0;
    this._cd = null;
    this._title = null;
    this._built = false;
  }

  // server drives phase changes; nothing to do locally (SceneManager swaps us out).
  onPhase() {}
  onCue(cue, args) { if (cue === "voice") AudioManager.voice(args?.alias); else if (cue === "sfx") AudioManager.cue(args?.name); }

  update(dt) {
    this._t += dt;
    this._cd?.update(dt);
    if (this._title) this._title.scale.set(1 + Math.sin(this._t * 1.6) * 0.012);
  }
}
