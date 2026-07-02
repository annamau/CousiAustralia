// Fibbage TV scene (playable) — 70s lounge world, consumes S2C.TV {state:...} payloads
// and runs Beats. write → vote → reveal. (TV_ENGINE_SPEC §10.3 + the server contract.)
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label } from "../core/ui.js";
import { titleSting, answerReveal } from "../beats/index.js";
import { enterSequence } from "../beats/enterReveals.js";
import { makeCountdown } from "../core/Countdown.js";
import { AudioManager } from "../audio/AudioManager.js";
import { CUE, GAME } from "../../shared/protocol.js";
import { GAME_META } from "../../shared/gameMeta.js";
import { Tweens } from "../core/tween.js";
import { Shake } from "../core/Shake.js";
import { SHAKE_TRAUMA_SMALL } from "../juice.config.js";

const T = theme("fibbage");

export class FibbageScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "fibbage";
    this._t = 0;
    this._cd = null; // active countdown (timed sub-states own it)
    this._themeDisplay = T.display; // P4 E2E reads this via __despedida.currentFont()
    this._bg();
    this.title = heading(GAME_META[GAME.FIBBAGE]?.name || "EL COUSÓN", { font: T.display, size: 96, fill: T.a, shadow: T.b, shadowOffset: 6 });
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 40;
    this.root.addChild(this.title);

    this.stage = new Container(); // swappable sub-state content
    this.root.addChild(this.stage);
  }

  async enter() {
    // #7: no music() call here — PHASE.GAME (which is the only way this scene gets
    // constructed; see main.js keyFor) always arrives with a "write" TV payload
    // already queued, and onSettled replays it immediately after enter() resolves.
    // Starting "fibbage" here would just be torn down a beat later by _renderWrite's
    // "fibbage_write" call — an audible glitch/overlap the verification step checks for.
    // open-the-box morph → spotlight/curtain reveal, non-blocking alongside the sting
    this.track(enterSequence("fibbage", { root: this.root, ctx: this.ctx, theme: T }));
    this.track(titleSting({ logo: this.title, particles: this.ctx.particles, accent: T.a }));
  }

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    const cx = DESIGN.w / 2, cy = 200;
    for (let i = 0; i < 24; i++) {
      const a0 = (i / 24) * Math.PI * 2, a1 = ((i + 0.5) / 24) * Math.PI * 2, R = 1600;
      g.moveTo(cx, cy).lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R)
        .lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R)
        .fill({ color: hex(i % 2 ? T.b : T.a), alpha: 0.09 });
    }
    this.root.addChild(g);
  }

  _clearStage() {
    if (this._cd) { this._cd.stop(); this._cd = null; } // kill its tweens before destroy
    this.stage.removeChildren().forEach((c) => c.destroy());
  }

  // The enter-flourish (box morph + curtains) mounts full-screen overlays on this.root
  // with zIndex >= 9000 and self-destructs after ~1.15s. Defensively tear down any that
  // are somehow still alive so they can NEVER cover a sub-state's content (esp. the
  // reveal's full-phrase card). Safe: stage/title/bg sit below 9000.
  _clearEntryOverlays() {
    for (const c of [...this.root.children]) {
      if (c !== this.stage && c !== this.title && (c.zIndex || 0) >= 9000) {
        if (c._done) { try { c._done(); } catch {} }
        try { c.destroy({ children: true }); } catch {}
      }
    }
  }

  // Spawn the per-game countdown for a timed sub-state (bottom-right).
  _spawnCd(seconds) {
    this._cd = makeCountdown("fibbage", { seconds: Number.isFinite(seconds) ? seconds : 12, size: 190 });
    this._cd.x = DESIGN.w - 230; this._cd.y = DESIGN.h - 200;
    this.stage.addChild(this._cd);
  }

  // Re-sync on every timed payload: prefer the skew-proof absolute deadline; fall
  // back to seconds. Collapse (early-close pop) when everyone has submitted.
  _syncCd(d) {
    if (!this._cd) return;
    if (Number.isFinite(d.deadlineTs)) this._cd.setDeadline(d.deadlineTs);
    else if (Number.isFinite(d.seconds)) this._cd.setRemaining(d.seconds);
    if (Number.isFinite(d.count) && Number.isFinite(d.total) && d.total > 0 && d.count >= d.total) {
      this._cd.collapse();
    }
  }

  _questionCard(text, sublabel) {
    const qw = 1480, qh = 280;
    const card = stickerCard(qw, qh, { fill: T.c, radius: 26, outlineW: 6 });
    card.x = (DESIGN.w - qw) / 2; card.y = 200;
    if (sublabel) {
      const sl = label(sublabel, { size: 28, fill: T.b, font: T.display });
      sl.x = 40; sl.y = 26; card.addChild(sl);
    }
    const q = label(text, { size: 50, fill: NEUTRAL.ink, weight: "800" });
    q.style.wordWrap = true; q.style.wordWrapWidth = qw - 80; q.style.lineHeight = 62;
    q.x = 40; q.y = sublabel ? 78 : 50; card.addChild(q);
    return card;
  }

  // #5 — deterministic per-option jitter so scatter is STABLE across re-renders
  // (the vote count re-pushes the same payload many times). No Math.random: the
  // jitter is derived from a hash of the option id, so the same option always
  // lands in the same spot for a given question.
  _hash(str) {
    let h = 0x811c9dc5;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0);
  }

  // Place `ids` as non-overlapping SCATTERED cards inside a safe area. Returns a
  // map id → { x, y, rot } (x,y = top-left of the card, rot in radians). Strategy:
  // a jittered grid — slot each card into a grid cell, then push it by a bounded
  // deterministic jitter (< half the gutter) so cells never collide. Guarantees no
  // overlap because jitter can't exceed the gap between cells. Positions are cached
  // per `cacheKey` (the question id) so they stay put while the count ticks.
  _scatterPositions(ids, { cardW, cardH, area, cacheKey, gap = 40, maxDeg = 4 }) {
    if (this._scatterKey === cacheKey && this._scatterFor === ids.join("|") && this._scatterCache) {
      return this._scatterCache;
    }
    const n = ids.length;
    const cols = Math.max(1, Math.ceil(Math.sqrt(n)));
    const rows = Math.max(1, Math.ceil(n / cols));
    // Spacing footprint = the card's ROTATED extent (so the ±maxDeg swing of a wide
    // card is already budgeted) grown by `gap` clearance. Jitter is only ever ≤ the
    // slack left in the cell after reserving this footprint, so two cards can never
    // collide — verified rotation-aware for n=2..9. (No Math.random anywhere.)
    const rad = (maxDeg * Math.PI) / 180;
    const c = Math.cos(rad), s = Math.sin(rad);
    const footW = (cardW * c + cardH * s) + gap;
    const footH = (cardW * s + cardH * c) + gap;
    const cellW = area.w / cols;
    const cellH = area.h / rows;
    const jitterX = Math.max(0, (cellW - footW) / 2);
    const jitterY = Math.max(0, (cellH - footH) / 2);
    const out = {};
    ids.forEach((id, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const h = this._hash(id);
      // map hash bytes → [-1,1] for x, y, rotation (all deterministic)
      const rx = ((h & 0xff) / 255) * 2 - 1;
      const ry = (((h >>> 8) & 0xff) / 255) * 2 - 1;
      const rr = (((h >>> 16) & 0xff) / 255) * 2 - 1;
      // cell top-left within the area, center the card in the cell, then jitter
      const cellX = area.x + col * cellW;
      const cellY = area.y + row * cellH;
      let x = cellX + (cellW - cardW) / 2 + rx * jitterX;
      let y = cellY + (cellH - cardH) / 2 + ry * jitterY;
      // clamp fully inside the screen safe bounds (legibility + never off-screen)
      x = Math.max(area.x, Math.min(x, area.x + area.w - cardW));
      y = Math.max(area.y, Math.min(y, area.y + area.h - cardH));
      out[id] = { x, y, rot: rr * rad };
    });
    this._scatterKey = cacheKey;
    this._scatterFor = ids.join("|");
    this._scatterCache = out;
    return out;
  }

  onTV(data) {
    if (!data || !data.state) return;
    if (data.state === "write") this._renderWrite(data);
    else if (data.state === "submissions") this._renderSubmissions(data);
    else if (data.state === "vote") this._renderVote(data);
    else if (data.state === "like") this._renderLike(data);
    else if (data.state === "reveal") this._renderReveal(data);
  }

  _renderWrite(d) {
    // #7 phase 1 ambience. music() no-ops if this is already the active track, so
    // repeat "write" pushes (live submit-count updates) don't restart the loop.
    AudioManager.music("fibbage_write");
    this._clearStage();
    this.stage.addChild(this._questionCard(d.prompt || d.promptShort || "", "INVENTA UNA MENTIRA"));
    // progress: how many have submitted
    const prog = label(`Escribiendo mentiras…  ${d.count || 0}/${d.total || 0}`, { size: 40, fill: NEUTRAL.cream });
    prog.x = (DESIGN.w - prog.width) / 2; prog.y = 560;
    this.stage.addChild(prog);
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint("Mienten desde el móvil. Cuela tu trola entre las demás.");
  }

  _renderSubmissions(d) {
    AudioManager.music("fibbage_vote");
    this._clearStage();
    const title = heading("LO QUE HA PUESTO CADA UNO", { font: T.display, size: 56, fill: T.a, shadow: T.b, shadowOffset: 5 });
    title.pivot.set(title.width / 2, 0); title.x = DESIGN.w / 2; title.y = 150;
    this.stage.addChild(title);
    this.stage.addChild(this._questionCard(d.question || "", "ANTES DE VOTAR"));

    const rows = d.submissions || [];
    const cols = rows.length > 4 ? 2 : 1;
    const cardW = cols === 2 ? 760 : 980;
    const cardH = 96;
    const gapX = 34, gapY = 18;
    const totalW = cols * cardW + (cols - 1) * gapX;
    const ox = (DESIGN.w - totalW) / 2;
    const oy = 530;

    rows.forEach((row, i) => {
      const col = i % cols, r = Math.floor(i / cols);
      const card = stickerCard(cardW, cardH, { fill: T.surface, radius: 16, outlineW: 5 });
      card.x = ox + col * (cardW + gapX); card.y = oy + r * (cardH + gapY);
      const name = label(row.playerName || "?", { size: 24, fill: T.a, font: T.display });
      name.x = 24; name.y = 12; card.addChild(name);
      const txt = label(row.text || "Sin respuesta", { size: 30, fill: NEUTRAL.cream, weight: "800" });
      txt.style.wordWrap = true; txt.style.wordWrapWidth = cardW - 48; txt.style.lineHeight = 34;
      txt.x = 24; txt.y = 44; card.addChild(txt);
      this.stage.addChild(card);
    });
    this._hint("Memoriza la basura. Ahora tocará encontrar la verdad.");
  }

  _renderVote(d) {
    AudioManager.music("fibbage_vote"); // #7 phase 2 ambience
    this._clearStage();
    this.stage.addChild(this._questionCard(d.question || "", "¿CUÁL ES LA VERDAD?"));
    const opts = d.options || [];
    // #5 — SCATTER, not a grid: place option cards at random, non-overlapping,
    // slightly-rotated positions across the safe area below the question card.
    const ow = 500, oh = 118;
    const area = { x: 120, y: 500, w: DESIGN.w - 240, h: DESIGN.h - 500 - 140 };
    const pos = this._scatterPositions(opts.map((o) => o.id), {
      cardW: ow, cardH: oh, area, cacheKey: `vote:${d.question || ""}`,
    });
    this._optCards = {};
    opts.forEach((o) => {
      const p = pos[o.id];
      const card = stickerCard(ow, oh, { fill: T.surface, radius: 16, outlineW: 5 });
      // rotate around the card center so it stays in place
      card.pivot.set(ow / 2, oh / 2);
      card.x = p.x + ow / 2; card.y = p.y + oh / 2; card.rotation = p.rot;
      const at = label(o.label, { size: 34, fill: NEUTRAL.cream, weight: "800" });
      at.style.wordWrap = true; at.style.wordWrapWidth = ow - 50; at.style.align = "center";
      at.anchor.set(0.5); at.x = ow / 2; at.y = oh / 2;
      card.addChild(at);
      this.stage.addChild(card);
      this._optCards[o.id] = card;
    });
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint("Vota la VERDADERA desde el móvil. Cae en una mentira y bebes.");
  }

  _renderLike(d) {
    AudioManager.music("fibbage_vote");
    this._clearStage();
    this.stage.addChild(this._questionCard(d.question || "", "LIKES SIN PUNTOS"));
    const prog = label(`Dando likes a las trolas…  ${d.count || 0}/${d.total || 0}`, { size: 40, fill: NEUTRAL.cream });
    prog.x = (DESIGN.w - prog.width) / 2; prog.y = 560;
    this.stage.addChild(prog);
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint("Esto no suma puntos. Solo deja pruebas para la ceremonia.");
  }

  async _renderReveal(d) {
    AudioManager.music("fibbage_reveal"); // #7 phase 3 ambience
    this._clearStage();
    this._clearEntryOverlays(); // ensure no leftover box/curtain overlay covers the phrase
    // Sequential-reveal generation guard: a stale in-flight staggered sequence (e.g.
    // a pause/resume re-push of the same reveal payload, see context.js resumeTimers)
    // must stop touching `this.stage` once a NEWER _renderReveal call has cleared it.
    // Each await-point below checks this before mutating the stage.
    const gen = (this._revealGen = (this._revealGen || 0) + 1);
    const stale = () => this._revealGen !== gen;
    const reveals = d.reveals || [];
    const truth = reveals.find((r) => r.isTrue) || reveals[0] || { label: "—", voters: [] };
    // #4 — compose the COMPLETE true phrase: the prompt with its "______" blank
    // filled by the true answer. Server now sends d.prompt (full prompt incl. blank)
    // and d.trueAnswer. Fall back to the truth option label if absent.
    const trueAns = d.trueAnswer || truth.label || "—";
    const fullPrompt = d.prompt || "";
    const BLANK = /_{3,}/; // the bank blank marker is "______" (6 underscores)
    const hasBlank = BLANK.test(fullPrompt);
    const [before, after] = hasBlank ? fullPrompt.split(BLANK) : [fullPrompt, ""];

    // #4 — sequential, dramatic mistake-reveal: below the phrase, the option cards
    // pop in one GROUP at a time (same stable scatter positions as before — pure
    // staggered rendering of data the server already sent, no protocol change):
    //   Beat 2: each FOOLED (wrong-lie) group, one at a time — "X y Z picaron con
    //           la mentira de Y" — so the room reads each gotcha as its own beat.
    //   Beat 3: the TRUTH card, with who found it + their points THIS round.
    // ~1.5-2.5s per group via Tweens (tracked so Scene.exit() kills them cleanly).
    const wrongTitle = heading("PRIMERO, LAS MENTIRAS", { font: T.display, size: 56, fill: T.a, shadow: T.b, shadowOffset: 5 });
    wrongTitle.pivot.set(wrongTitle.width / 2, 0); wrongTitle.x = DESIGN.w / 2; wrongTitle.y = 145;
    this.stage.addChild(wrongTitle);
    this.stage.addChild(this._questionCard(fullPrompt, "ASÍ VOTÓ LA SALA"));

    const rw = 430, rh = 132;
    const wrongs = reveals.filter((r) => !r.isTrue);
    const area = { x: 120, y: 525, w: DESIGN.w - 240, h: DESIGN.h - 525 - 110 };
    const pos = this._scatterPositions(wrongs.map((r) => r.id), {
      cardW: rw, cardH: rh, area, cacheKey: `reveal:${d.prompt || ""}`, gap: 28,
    });
    const pointsThisRound = d.pointsThisRound || {};
    const truthGroup = reveals.find((r) => r.isTrue);

    // Caption banner shown above the cards while a group is being announced.
    const caption = label("", { size: 32, fill: T.a, font: T.display, weight: "800" });
    caption.style.wordWrap = true; caption.style.wordWrapWidth = DESIGN.w - 240; caption.style.align = "center";
    caption.x = (DESIGN.w - caption.width) / 2; caption.y = 482;
    this.stage.addChild(caption);
    const setCaption = (text) => {
      caption.text = text;
      caption.x = (DESIGN.w - caption.width) / 2;
    };

    for (const r of wrongs) {
      if (stale()) return;
      const voterNames = (r.voters || []).join(", ");
      const target = r.isDecoy ? "el señuelo de la casa" : `la mentira de ${(r.authors || []).join(" y ") || "la casa"}`;
      setCaption(voterNames
        ? `${voterNames} ${r.voterCount === 1 ? "votó" : "votaron"} ${target}`
        : `Nadie votó ${target}`);
      if (r.voterCount > 0) AudioManager.cue(CUE.WRONG_BUZZ);
      await this._popReveal(r, pos[r.id], { rw, rh, isTrue: false, points: r.score });
      if (stale()) return;
      await this.track(Tweens.delay(r.voterCount > 0 ? 0.55 : 0.32)).then();
    }

    await this.track(Tweens.delay(0.65)).then();
    if (stale()) return;
    this._clearStage();

    const title = heading("AHORA SÍ: LA VERDAD", { font: T.display, size: 56, fill: T.a, shadow: T.b, shadowOffset: 5 });
    title.pivot.set(title.width / 2, 0); title.x = DESIGN.w / 2; title.y = 150;
    this.stage.addChild(title);

    // The phrase card holds the whole sentence: prompt text (with the blank) on
    // top, and the true answer slamming in (highlighted) as its completion.
    const cw = 1400, ch = 300;
    const card = stickerCard(cw, ch, { fill: T.c, radius: 24, outlineW: 6 });
    card.x = (DESIGN.w - cw) / 2; card.y = 245;
    this.stage.addChild(card);

    const promptTxt = label(hasBlank ? `${before.trim()}` : fullPrompt, {
      size: 40, fill: NEUTRAL.cream, weight: "800",
    });
    promptTxt.style.wordWrap = true; promptTxt.style.wordWrapWidth = cw - 80;
    promptTxt.style.lineHeight = 48; promptTxt.x = 40; promptTxt.y = 30;
    card.addChild(promptTxt);

    const tailTxt = label("", { size: 40, fill: NEUTRAL.cream, weight: "800" });
    tailTxt.style.wordWrap = true; tailTxt.style.wordWrapWidth = cw - 80;
    tailTxt.style.lineHeight = 48; tailTxt.x = 40;

    const ansPanel = new Graphics();
    card.addChild(ansPanel);
    const ans = label("", { size: 56, fill: NEUTRAL.ink, weight: "800" });
    ans.anchor.set(0.5, 0);
    card.addChild(ans);
    const ansY = Math.min(promptTxt.y + promptTxt.height + 22, ch - 120);
    ans._baseX = cw / 2; ans._baseY = ansY;
    ans.x = ans._baseX; ans.y = ans._baseY;

    const attribution = label((truth.voters || []).length ? `La votaron: ${(truth.voters || []).join(", ")}` : "No la votó nadie. A beber.", {
      size: 30, fill: NEUTRAL.cream, font: T.display,
    });
    attribution.x = 40; attribution.y = ch - 46; card.addChild(attribution);

    await answerReveal({
      label: ans,
      setText: () => { ans.text = trueAns; },
      attribution,
      particles: this.ctx.particles,
      accent: T.a,
      roastHit: (truth.voterCount || 0) > 0,
    });
    if (stale()) return;
    const pad = 18;
    ansPanel.roundRect(ans.x - ans.width / 2 - pad, ans.y - 6, ans.width + pad * 2, ans.height + 12, 12)
      .fill({ color: hex(T.a) });
    card.setChildIndex(ansPanel, card.getChildIndex(ans));
    if (hasBlank && after.trim()) {
      tailTxt.text = after.trim();
      tailTxt.y = Math.min(ans.y + ans.height + 16, ch - 90);
      card.addChild(tailTxt);
    }

    if (truthGroup && !stale()) {
      const truthNames = (truthGroup.voters || []);
      AudioManager.cue(CUE.CORRECT_DING);
      // Sum by POSITIONAL index into voterIds (not name lookup) — truth-voters can
      // share a display name, and indexOf(name) would double-count/miss in that case.
      const truthPts = (truthGroup.voterIds || []).reduce(
        (sum, voterId) => sum + (pointsThisRound[voterId] || 0), 0
      );
      const truthPos = { x: (DESIGN.w - rw) / 2, y: 610, rot: 0 };
      await this._popReveal(truthGroup, truthPos, {
        rw, rh, isTrue: true, points: truthNames.length ? truthPts : 0, perVoterPoints: pointsThisRound, voterIds: truthGroup.voterIds,
      });
    }
    if (stale()) return;

    if (d.winner) {
      AudioManager.cue(CUE.WIN_FANFARE);
      const w = label(`Mejor trola: ${d.winner}`, { size: 40, fill: NEUTRAL.cream, font: T.display });
      w.x = (DESIGN.w - w.width) / 2; w.y = DESIGN.h - 72;
      this.stage.addChild(w);
    }
    this._hint("");
  }

  // Pop a single reveal card in at its scattered position, with the points earned
  // THIS round (not cumulative) badged on it when > 0. `instant` skips the pop
  // tween for the no-drama "nobody fell for this" cards. Returns a tween promise
  // (or resolved immediately for `instant`) so callers can stagger sequentially.
  _popReveal(r, p, { rw, rh, isTrue, points, instant = false, perVoterPoints, voterIds } = {}) {
    p = p || { x: (DESIGN.w - rw) / 2, y: 620, rot: 0 };
    const fill = isTrue ? T.a : T.surface;
    const rc = stickerCard(rw, rh, { fill, radius: 14, outlineW: 5 });
    rc.pivot.set(rw / 2, rh / 2);
    rc.x = p.x + rw / 2; rc.y = p.y + rh / 2; rc.rotation = p.rot;
    const lbl = label(r.label, { size: 28, fill: isTrue ? NEUTRAL.ink : NEUTRAL.cream, weight: "800" });
    lbl.style.wordWrap = true; lbl.style.wordWrapWidth = rw - 36; lbl.style.align = "center";
    lbl.anchor.set(0.5, 0); lbl.x = rw / 2; lbl.y = 16; rc.addChild(lbl);
    // #5 — per-round points line: per-voter breakdown for the truth card (each
    // finder earned their own truth+speed total), a single fool-total for a lie card.
    const vlist = (r.voters || []);
    const likeList = (r.likes || []);
    let pointsLine = "";
    if (isTrue && perVoterPoints && vlist.length) {
      pointsLine = vlist.map((name, i) => {
        const pts = perVoterPoints[(voterIds || [])[i]] || 0;
        return pts > 0 ? `${name} +${pts}` : name;
      }).join(", ");
    } else if (points > 0) {
      pointsLine = `${vlist.length ? vlist.join(", ") : "Nadie"} · +${points} esta ronda`;
    }
    let metaLine = pointsLine || (vlist.length ? `Votos: ${vlist.join(", ")}` : "Sin votos");
    if (likeList.length) metaLine += ` · Likes: ${likeList.join(", ")}`;
    const vtxt = label(
      metaLine,
      { size: 22, fill: isTrue ? NEUTRAL.ink : NEUTRAL.cream2, weight: pointsLine ? "800" : "400" }
    );
    vtxt.style.wordWrap = true; vtxt.style.wordWrapWidth = rw - 36; vtxt.style.align = "center";
    vtxt.anchor.set(0.5, 1); vtxt.x = rw / 2; vtxt.y = rh - 12; rc.addChild(vtxt);
    this.stage.addChild(rc);

    if (instant) { rc.alpha = 1; rc.scale.set(1); return Promise.resolve(); }
    rc.alpha = 0; rc.scale.set(0.6);
    this.ctx.particles?.burst(rc.x, rc.y, points > 0 ? 18 : 8, isTrue ? T.a : T.b);
    Shake.add(SHAKE_TRAUMA_SMALL);
    const t1 = this.track(Tweens.to(rc, { alpha: 1 }, { duration: 0.18 }));
    const t2 = this.track(Tweens.to(rc.scale, { x: 1, y: 1 }, { duration: 0.32, ease: "back.out(2)" }));
    return Promise.all([t1.then(), t2.then()]);
  }

  _hint(text) {
    if (this._hintTxt) { this._hintTxt.destroy(); this._hintTxt = null; }
    if (!text) return;
    this._hintTxt = label(text, { size: 30, fill: NEUTRAL.cream2, weight: "400" });
    this._hintTxt.x = (DESIGN.w - this._hintTxt.width) / 2; this._hintTxt.y = DESIGN.h - 80;
    this.root.addChild(this._hintTxt);
  }

  onCue(cue, args) {
    if (cue === "voice") AudioManager.voice(args?.alias);
    else if (cue === "sfx") AudioManager.cue(args?.name);
    else if (cue === "reveal") { /* handled by onTV reveal */ }
  }

  onPhase() {}

  async exit() {
    if (this._cd) { this._cd.stop(); this._cd = null; } // kill any live collapse tween
    await super.exit();
  }

  update(dt) {
    this._t += dt;
    this.title.scale.set(1 + Math.sin(this._t * 1.5) * 0.015);
    this._cd?.update(dt);
  }
}
