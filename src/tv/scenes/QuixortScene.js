// Quixort TV scene (COUS-ORDEN) — hacker-terminal world (Bungee, slate/lime/brick).
// sort → reveal. Consumes S2C.TV {state:...}. The reveal shows the correct order
// dropping in with a terminal/glitch flavor + per-player scores.
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label } from "../core/ui.js";
import { titleSting, drumroll } from "../beats/index.js";
import { enterSequence } from "../beats/enterReveals.js";
import { Tweens } from "../core/tween.js";
import { makeCountdown } from "../core/Countdown.js";
import { AudioManager } from "../audio/AudioManager.js";
import { CUE } from "../../shared/protocol.js";

const T = theme("quixort");
const CORRECT_BLUE = "#3aa0c4";
const WRONG_RED = "#e2533b";

export class QuixortScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "quixort";
    this._t = 0;
    this._cd = null; // active countdown (timed sub-states own it)
    this._themeDisplay = T.display; // P4 E2E reads this via __despedida.currentFont()
    this._bg();
    this.title = heading("COUS-ORDEN", { font: T.display, size: 76, fill: T.a, shadow: T.b, shadowOffset: 5 });
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 40;
    this.root.addChild(this.title);
    this.stage = new Container(); this.root.addChild(this.stage);
  }

  async enter() {
    AudioManager.music("quixort");
    // open-the-box morph → terminal-boot reveal, non-blocking alongside the sting
    this.track(enterSequence("quixort", { root: this.root, ctx: this.ctx, theme: T }));
    this.track(titleSting({ logo: this.title, particles: this.ctx.particles, accent: T.a }));
  }

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    // terminal scanlines (flat horizontal bars, low alpha)
    for (let y = 0; y < DESIGN.h; y += 6) g.rect(0, y, DESIGN.w, 2).fill({ color: hex(T.a), alpha: 0.04 });
    this.root.addChild(g);
  }

  _clear() {
    if (this._cd) { this._cd.stop(); this._cd = null; } // kill its tweens before destroy
    this.stage.removeChildren().forEach((c) => c.destroy());
  }

  // Spawn the per-game countdown for a timed sub-state (bottom-right).
  _spawnCd(seconds) {
    this._cd = makeCountdown("quixort", { seconds: Number.isFinite(seconds) ? seconds : 12, size: 190 });
    this._cd.x = DESIGN.w - 230; this._cd.y = DESIGN.h - 200;
    this.stage.addChild(this._cd);
  }

  // Re-sync on every timed payload: skew-proof deadline first, seconds fallback.
  // Collapse (early-close pop) when everyone has submitted.
  _syncCd(d) {
    if (!this._cd) return;
    if (Number.isFinite(d.deadlineTs)) this._cd.setDeadline(d.deadlineTs);
    else if (Number.isFinite(d.seconds)) this._cd.setRemaining(d.seconds);
    if (Number.isFinite(d.count) && Number.isFinite(d.total) && d.total > 0 && d.count >= d.total) {
      this._cd.collapse();
    }
  }

  _header(title, prompt, axis, practice) {
    const w = 1500, h = 200;
    const card = stickerCard(w, h, { fill: T.surface, radius: 20, outlineW: 6 });
    card.x = (DESIGN.w - w) / 2; card.y = 150;
    const tl = label("> " + (title || ""), { size: 38, fill: T.a, font: "Space Mono" });
    tl.x = 36; tl.y = 24; card.addChild(tl);
    const p = label(prompt || "", { size: 30, fill: NEUTRAL.cream, weight: "800" });
    p.style.wordWrap = true; p.style.wordWrapWidth = w - 72; p.x = 36; p.y = 78; card.addChild(p);
    const ax = label("ORDEN: " + (axis || ""), { size: 26, fill: T.b, font: "Space Mono" });
    ax.x = 36; ax.y = h - 44; card.addChild(ax);
    if (practice) { const pr = label("PRÁCTICA", { size: 26, fill: T.c, font: "Bungee" }); pr.x = w - 200; pr.y = 24; card.addChild(pr); }
    return card;
  }

  onTV(d) {
    if (!d || !d.state) return;
    if (d.state === "sort") this._sort(d);
    else if (d.state === "reveal") this._reveal(d);
  }

  _sort(d) {
    // §9 ambience phase 1/2 — music() no-ops if already the active track, so repeat
    // "sort" pushes (live submit-count updates) don't restart the loop.
    AudioManager.music(d.practice ? "quixort_practice" : "quixort_sort");
    this._clear();
    this.stage.addChild(this._header(d.title, d.prompt, d.axis, d.practice));
    // show the (shuffled) blocks as terminal rows + progress
    const blocks = d.blocks || [];
    const bw = 1300, bh = 64, gap = 12;
    const ox = (DESIGN.w - bw) / 2, oy = 400;
    blocks.forEach((b, i) => {
      const row = new Graphics();
      row.roundRect(0, 0, bw, bh, 12).fill({ color: hex(T.surface) }).stroke({ color: hex(T.c), width: 3 });
      const c = new Container(); c.x = ox; c.y = oy + i * (bh + gap); c.addChild(row);
      const lbl = label(b.label, { size: 30, fill: NEUTRAL.cream, font: "Space Mono", weight: "400" });
      lbl.x = 24; lbl.y = (bh - lbl.height) / 2; c.addChild(lbl);
      this.stage.addChild(c);
    });
    const prog = label(`Ordenando…  ${d.count || 0}/${d.total || 0}`, { size: 36, fill: T.a, font: "Space Mono" });
    prog.x = (DESIGN.w - prog.width) / 2; prog.y = oy + blocks.length * (bh + gap) + 20;
    this.stage.addChild(prog);
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint(d.practice ? "Ronda de práctica: arrastrad los bloques. No puntúa." : "Arrastrad los bloques al orden correcto. Hay UNA verdad.");
  }

  // Sequential reveal (GAME_FIDELITY_COUS_ORDEN.md §7): correct block order drops in
  // first (terminal "printing" feel, pre-existing), THEN each player's score reveals
  // in turn with a count-up, THEN a distinct perfect-bonus stinger if anyone hit it.
  // Tweens-tracked throughout (this.track) — no raw timers, matches the platform's
  // beat-library convention (src/tv/beats/index.js).
  async _reveal(d) {
    // §9 ambience phase 3: reveal/scoring. Phase 4 ("cierre") takes over at the END of
    // this method instead, once it's confirmed this was the LAST list (d.isFinal) —
    // see the AudioManager.music("quixort_cierre") call below.
    AudioManager.music("quixort_reveal");
    this._clear();
    this._hint("");
    const header = this._header(d.title, "EL ORDEN CORRECTO:", "", d.practice);
    this.stage.addChild(header);
    AudioManager.cue(CUE.GLITCH_STAB);
    // drumroll jitters the HEADER card (not the title — the title sting owns the title)
    await this.track(drumroll({ target: header, duration: 1.6 })).then();

    const correct = d.correctOrder || [];
    const bw = 1300, bh = 60, gap = 10, ox = (DESIGN.w - bw) / 2, oy = 380;
    // drop each correct row in sequence (terminal "printing" feel), a short SUBMIT_BLIP
    // "snap" firing as EACH block lands (GAME_FIDELITY_COUS_ORDEN.md §10) — distinct
    // from the single round-level CORRECT_DING/GLITCH_STAB that follows the whole loop.
    for (let i = 0; i < correct.length; i++) {
      const b = correct[i];
      const c = new Container(); c.x = ox; c.y = oy + i * (bh + gap);
      const row = new Graphics();
      row.roundRect(0, 0, bw, bh, 12).fill({ color: hex(T.a) }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
      c.addChild(row);
      const num = label(String(i + 1), { size: 30, fill: NEUTRAL.ink, font: "Bungee" });
      num.x = 22; num.y = (bh - num.height) / 2; c.addChild(num);
      const lbl = label(b.label, { size: 30, fill: NEUTRAL.ink, weight: "800" });
      lbl.x = 80; lbl.y = (bh - lbl.height) / 2; c.addChild(lbl);
      c.alpha = 0; this.stage.addChild(c);
      this.track(Tweens.to(c, { alpha: 1 }, {
        duration: 0.18, delay: i * 0.12,
        onComplete: () => AudioManager.cue(CUE.SUBMIT_BLIP),
      }));
    }
    AudioManager.cue(CUE.CORRECT_DING);
    // hold for the block-drop animation to finish before the score beat starts
    await this.track(Tweens.delay(correct.length * 0.12 + 0.18)).then();

    if (!d.practice && Array.isArray(d.playerOrders) && d.playerOrders.length) {
      await this._revealPlayerOrders(d.playerOrders, d.mult, correct.length);
    }

    // per-player scores (if scored): sequential count-up reveal, one player at a time
    if (!d.practice && Array.isArray(d.perScore) && d.perScore.length) {
      this._clear();
      await this._revealScores(d.perScore, d.mult);
    }
    this._hint("");
    // §9 ambience phase 4: cierre. Fires once this scene's own reveal beat has fully
    // landed, so this is the last moment QuixortScene "owns" the music decision before
    // handoff. The server hold now scales with player count so this reveal has time to
    // finish before the scoreboard handoff.
    if (d.isFinal) AudioManager.music("quixort_cierre");
  }

  async _revealPlayerOrders(playerOrders, mult, blockCount) {
    const rows = [...playerOrders];
    const panelW = 1500;
    const panelX = (DESIGN.w - panelW) / 2;
    const headerY = 150;
    const listY = 335;
    const usableH = DESIGN.h - listY - 96;
    const rowGap = blockCount >= 8 ? 7 : 10;
    const rowH = Math.floor(Math.min(58, Math.max(44, (usableH - rowGap * Math.max(0, blockCount - 1)) / Math.max(1, blockCount))));

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      this._clear();

      const header = stickerCard(panelW, 150, { fill: T.surface, radius: 20, outlineW: 6 });
      header.x = panelX; header.y = headerY;
      this.stage.addChild(header);

      const kicker = label(`JUGADOR ${i + 1}/${rows.length}`, { size: 22, fill: T.c, font: "Space Mono" });
      kicker.x = 34; kicker.y = 24; header.addChild(kicker);

      const name = label(r.name || "Jugador", { size: 46, fill: NEUTRAL.cream, font: "Bungee" });
      fitTextTo(name, 760, 58, 28);
      name.x = 34; name.y = 58; header.addChild(name);

      const summary = label(`${r.correct || 0}/${blockCount} en sitio · racha ${r.streak || 0}${mult && mult > 1 ? ` · x${mult}` : ""}`, {
        size: 26,
        fill: T.a,
        font: "Space Mono",
      });
      summary.anchor.set(1, 0.5); summary.x = panelW - 310; summary.y = 76; header.addChild(summary);

      const pts = label("+0", { size: 58, fill: r.points > 0 ? T.a : WRONG_RED, font: "Bungee" });
      pts.anchor.set(1, 0.5); pts.x = panelW - 34; pts.y = 76; header.addChild(pts);

      if (!r.submitted) {
        const miss = label("SIN ENVIAR", { size: 24, fill: WRONG_RED, font: "Bungee" });
        miss.anchor.set(1, 0.5); miss.x = panelW - 34; miss.y = 122; header.addChild(miss);
      }

      const order = Array.isArray(r.order) ? r.order : [];
      for (let j = 0; j < order.length; j++) {
        const b = order[j];
        const isCorrect = !!b.correct;
        const y = listY + j * (rowH + rowGap);
        const c = new Container();
        c.x = panelX - 18; c.y = y; c.alpha = 0;
        const bg = new Graphics();
        bg.roundRect(0, 0, panelW, rowH, 12)
          .fill({ color: hex(isCorrect ? CORRECT_BLUE : WRONG_RED) })
          .stroke({ color: hex(NEUTRAL.ink), width: 4 });
        c.addChild(bg);

        const num = label(String(j + 1), { size: Math.min(28, rowH - 18), fill: NEUTRAL.ink, font: "Bungee" });
        num.x = 24; num.y = (rowH - num.height) / 2; c.addChild(num);

        const txt = label(b.label || "", {
          size: Math.min(28, rowH - 16),
          fill: isCorrect ? NEUTRAL.ink : NEUTRAL.cream,
          weight: "900",
        });
        txt.style.wordWrap = true;
        txt.style.wordWrapWidth = panelW - 260;
        txt.x = 80; txt.y = Math.max(4, (rowH - txt.height) / 2);
        fitTextTo(txt, panelW - 260, rowH - 6, 16);
        c.addChild(txt);

        const verdict = isCorrect
          ? label("BIEN", { size: Math.min(24, rowH - 18), fill: NEUTRAL.ink, font: "Bungee" })
          : label(`IBA #${b.correctPosition || "?"}`, { size: Math.min(22, rowH - 18), fill: NEUTRAL.cream, font: "Bungee" });
        verdict.anchor.set(1, 0.5);
        verdict.x = panelW - 28; verdict.y = rowH / 2;
        c.addChild(verdict);

        this.stage.addChild(c);
        this.track(Tweens.to(c, { alpha: 1, x: panelX }, {
          duration: 0.22,
          delay: j * 0.045,
          ease: "power2.out",
          onComplete: () => AudioManager.cue(isCorrect ? CUE.SUBMIT_BLIP : CUE.WRONG_BUZZ),
        }));
      }

      this.track(Tweens.to({ v: 0 }, { v: r.points || 0 }, {
        duration: 0.75,
        delay: 0.18 + order.length * 0.045,
        ease: "power2.out",
        onUpdate: (e) => { pts.text = "+" + Math.round((r.points || 0) * e); },
        onComplete: () => {
          if ((r.points || 0) > 0) this.ctx.particles?.burst(DESIGN.w - 330, headerY + 75, 70, T.a);
        },
      }));

      await this.track(Tweens.delay(1.15 + order.length * 0.045)).then();
    }
  }

  // One row per player, sorted best-first, staggered in with a count-up on THIS
  // round's points (not the cumulative total — the total renders static beside it,
  // matching ScoreboardScene's own delta/total convention). Perfect-bonus stinger
  // fires after the LAST row lands, distinct from the per-block CORRECT_DING above.
  // Every tween is tracked via `this.track` with a real onComplete (NOT .then() —
  // a Tween's .then() returns a bare Promise with no .kill(), so Scene.exit()'s
  // `t.kill()` sweep would silently fail to cancel it; onComplete keeps the
  // side-effecting callback bound to a killable Tween instead).
  async _revealScores(perScore, mult) {
    const rows = [...perScore].sort((a, b) => b.points - a.points);
    const rh = 64, rw = 760, ox = (DESIGN.w - rw) / 2;
    const oy = Math.max(420, DESIGN.h - 60 - rows.length * (rh + 8));

    if (mult && mult > 1) {
      const tag = label(`PUNTOS x${mult}`, { size: 28, fill: T.c, font: "Bungee" });
      tag.x = (DESIGN.w - tag.width) / 2; tag.y = oy - 44;
      tag.alpha = 0; this.stage.addChild(tag);
      this.track(Tweens.to(tag, { alpha: 1 }, { duration: 0.2 }));
    }

    const STEP = 0.22;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const delay = i * STEP;
      const c = new Container(); c.x = ox; c.y = oy + i * (rh + 8); c.alpha = 0;
      const row = new Graphics();
      row.roundRect(0, 0, rw, rh, 12).fill({ color: hex(T.surface) }).stroke({ color: hex(r.perfect ? T.c : T.b), width: 3 });
      c.addChild(row);
      const name = label(r.name, { size: 28, fill: NEUTRAL.cream, font: "Space Mono" });
      name.x = 24; name.y = (rh - name.height) / 2; c.addChild(name);
      const pts = label("+0", { size: 32, fill: T.a, font: "Bungee" });
      pts.anchor.set(1, 0.5); pts.x = rw - 180; pts.y = rh / 2; c.addChild(pts);
      const total = label(`TOTAL ${r.total ?? 0}`, { size: 20, fill: NEUTRAL.cream2 });
      total.anchor.set(1, 0.5); total.x = rw - 24; total.y = rh / 2; c.addChild(total);
      this.stage.addChild(c);

      this.track(Tweens.to(c, { alpha: 1 }, { duration: 0.2, delay }));
      // count up pts from 0 → r.points, "+"-prefixed, starting once this row fades in
      this.track(Tweens.to({ v: 0 }, { v: r.points }, {
        duration: 0.6, delay, ease: "power2.out",
        onUpdate: (e) => { pts.text = "+" + Math.round(r.points * e); },
        onComplete: () => { AudioManager.cue(r.points > 0 ? CUE.SUBMIT_BLIP : CUE.WRONG_BUZZ); },
      }));
    }

    // Hold until the last row's count-up has visibly landed, then the perfect stinger.
    await this.track(Tweens.delay((rows.length - 1) * STEP + 0.8)).then();
    if (rows.some((r) => r.perfect)) {
      const stinger = label("¡ORDEN PERFECTO!", { size: 44, fill: T.c, font: "Bungee" });
      stinger.x = (DESIGN.w - stinger.width) / 2; stinger.y = oy - 90;
      stinger.scale.set(0.6); stinger.alpha = 0;
      this.stage.addChild(stinger);
      this.track(Tweens.to(stinger, { alpha: 1 }, { duration: 0.15 }));
      await this.track(Tweens.to(stinger.scale, { x: 1, y: 1 }, { duration: 0.3, ease: "back.out(2)" })).then();
      this.ctx.particles?.burst(DESIGN.w / 2, oy - 90, 120, T.c);
      AudioManager.cue(CUE.WIN_FANFARE);
    }
  }

  _hint(text) {
    if (this._hintTxt) { this._hintTxt.destroy(); this._hintTxt = null; }
    if (!text) return;
    this._hintTxt = label(text, { size: 28, fill: NEUTRAL.cream2, weight: "400" });
    this._hintTxt.x = (DESIGN.w - this._hintTxt.width) / 2; this._hintTxt.y = DESIGN.h - 56;
    this.root.addChild(this._hintTxt);
  }

  onCue(cue, args) { if (cue === "voice") AudioManager.voice(args?.alias); else if (cue === "sfx") AudioManager.cue(args?.name); }
  onPhase() {}
  async exit() {
    if (this._cd) { this._cd.stop(); this._cd = null; } // kill any live collapse tween
    await super.exit();
  }
  update(dt) {
    this._t += dt;
    this.title.scale.set(1 + Math.sin(this._t * 1.4) * 0.015);
    this._cd?.update(dt);
  }
}
