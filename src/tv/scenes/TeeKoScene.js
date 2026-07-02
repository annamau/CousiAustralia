// Tee K.O. TV scene (COUSO K.O.) — comic-book ink world (Bangers, tomato/blue on
// cream paper). The pipeline: draw → slogan → build → GAUNTLET → champion.
//   draw    {count,total,seconds}     — everyone sketches twice (progress)
//   slogan  {count,total,seconds}     — everyone writes slogans (progress)
//   build   {count,total,seconds}     — everyone assembles a shirt from dealt pieces
//   gauntlet {shirtA,shirtB,seconds}  — THE STAR: two shirts head-to-head, vote bars,
//                                       winner-stays single-elim flourish.
//   match_reveal {winner,shirtA,shirtB} — who advanced (winner-stays)
//   champion {shirt}                  — crowning + HEART finale (is_finale_game)
//
// Shirt PNGs arrive as dataURL strings inside shirt.png. We render them as Pixi
// Sprites using the QR-decode pattern (img.decode() → Assets.load(dataUrl) → assign
// texture AFTER decode), so a shirt never flashes blank pre-decode.
import { Container, Graphics, Sprite, Assets } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label } from "../core/ui.js";
import { titleSting, drumroll, crown } from "../beats/index.js";
import { enterSequence } from "../beats/enterReveals.js";
import { makeCountdown } from "../core/Countdown.js";
import { Tweens } from "../core/tween.js";
import { Shake } from "../core/Shake.js";
import { AudioManager } from "../audio/AudioManager.js";
import { CUE } from "../../shared/protocol.js";
import { SHAKE_TRAUMA_BIG } from "../juice.config.js";
import { CousoSprite } from "../core/CousoSprite.js";
import { characterById } from "../../shared/characters.js";

const T = theme("tee_ko");

export class TeeKoScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "tee_ko";
    this._t = 0;
    this._cd = null;          // active countdown (timed states)
    this._themeDisplay = T.display; // P4 E2E reads this via __despedida.currentFont()
    this._texCache = new Map(); // dataURL → loaded Texture (avoid re-decoding the same png)
    this._bg();
    this.title = heading("COUSO K.O.", { font: "Bangers", size: 96, fill: T.a, shadow: T.c, shadowOffset: 6 });
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 30;
    this.root.addChild(this.title);
    this.stage = new Container(); this.root.addChild(this.stage);
  }

  async enter() {
    // §9: no music() call here — PHASE.GAME (the only way this scene gets constructed;
    // see main.js keyFor) always arrives with a "draw" TV payload already queued, and
    // onSettled replays it immediately after enter() resolves. Starting "tee_ko" here
    // would just be torn down a beat later by onTV's "tee_ko_build" call — an audible
    // glitch/overlap (same fix already applied to FibbageScene/SplitScene).
    this.track(enterSequence("tee_ko", { root: this.root, ctx: this.ctx, theme: T }));
    this.track(titleSting({ logo: this.title, particles: this.ctx.particles, accent: T.a }));
  }

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    // comic halftone dots (flat, low alpha) over cream paper — printed-page feel
    for (let y = 40; y < DESIGN.h; y += 56) {
      for (let x = (y % 112 === 40 ? 40 : 68); x < DESIGN.w; x += 56) {
        g.circle(x, y, 4).fill({ color: hex(T.a), alpha: 0.06 });
      }
    }
    this.root.addChild(g);
  }

  _clear() {
    this._cd = null; // owned by stage; destroyed with it
    if (this._heartTimer) { clearInterval(this._heartTimer); this._heartTimer = null; } // stop the finale hearts
    this.stage.removeChildren().forEach((c) => c.destroy({ children: true }));
  }

  // ── state router ────────────────────────────────────────────────────────────
  // §9 ambience: 4 phase-mapped instrumentals (AudioManager.music no-ops on a
  // same-name repeat push, so re-renders from live count updates don't restart
  // the loop). draw+slogan share "tee_ko_build" (manos a la obra); build alone
  // is "tee_ko_assemble" (se cose la camiseta); gauntlet/match_reveal/
  // finalists_reveal all share "tee_ko_gauntlet" (el gauntlet) — this REPEATS
  // per gauntlet round including the finals-only round 3, by design (just keeps
  // looping, no restart). champion is "tee_ko_champion", fires once at the end.
  onTV(d) {
    if (!d || !d.state) return;
    if (d.state === "draw") { AudioManager.music("tee_ko_build"); this._progress(d, "DIBUJANDO…", "Dibuja chorradas sobre Pablo en tu móvil.", d.count, d.total); }
    else if (d.state === "slogan") { AudioManager.music("tee_ko_build"); this._progress(d, "ESCRIBIENDO ESLÓGANES…", "Suelta una frase que destroce a Pablo.", d.count, d.total); }
    else if (d.state === "build") { AudioManager.music("tee_ko_assemble"); this._progress(d, "MONTANDO CAMISETAS…", "Combina un dibujo y un eslogan ajenos.", d.count, d.total); }
    else if (d.state === "gauntlet") { AudioManager.music("tee_ko_gauntlet"); this._gauntlet(d); }
    else if (d.state === "match_reveal") { AudioManager.music("tee_ko_gauntlet"); this._matchReveal(d); }
    else if (d.state === "finalists_reveal") { AudioManager.music("tee_ko_gauntlet"); this._finalistsReveal(d); }
    else if (d.state === "champion") { AudioManager.music("tee_ko_champion"); this._champion(d); }
  }

  // small "RONDA N" ribbon shown once a 2nd/3rd gauntlet round is underway
  // (round 1 stays unlabeled — no need to announce the obvious first round).
  // Round 3 reads "FINAL". Two layouts, chosen by `corner`:
  //   centered (default) — sits BELOW the persistent "COUSO K.O." title
  //     (this.title, font size 96 at y:30 on this.root — never cleared, runs to
  //     roughly y:150) so the two never overlap. Used by _progress/_matchReveal,
  //     which have empty space in that band.
  //   corner — top-left, OUT of the densely-packed center column _gauntlet uses
  //     (VS graphic + two 560-wide shirt cards + countdown + vote bars all
  //     compete for the horizontal/vertical center there; a centered ribbon at
  //     y:178 would sit IN the ~220px gap between the cards and risk touching
  //     their edges depending on title text width).
  _roundRibbon(round, corner = false) {
    if (!round || round <= 1) return;
    const text = round >= 3 ? "RONDA FINAL" : `RONDA ${round}`;
    const r = heading(text, { font: "Bangers", size: corner ? 32 : 40, fill: NEUTRAL.cream, shadow: NEUTRAL.ink, shadowOffset: 3 });
    r.pivot.set(corner ? 0 : r.width / 2, 0); r.x = 0; r.y = 0;
    const bg = new Graphics();
    if (corner) bg.roundRect(-16, -6, r.width + 32, r.height + 16, 12).fill({ color: hex(round >= 3 ? T.a : T.b) });
    else bg.roundRect(-r.width / 2 - 22, -6, r.width + 44, r.height + 18, 14).fill({ color: hex(round >= 3 ? T.a : T.b) });
    const wrap = new Container();
    if (corner) { wrap.x = 36; wrap.y = 30; } else { wrap.x = DESIGN.w / 2; wrap.y = 178; }
    wrap.addChild(bg, r);
    this.stage.addChild(wrap);
  }

  // ── progress states (draw / slogan / build) ─────────────────────────────────
  _progress(d, bigText, hint, count, total) {
    this._clear();
    this._roundRibbon(d.round);
    const big = heading(bigText, { font: "Bangers", size: 84, fill: T.a, shadow: T.c, shadowOffset: 5 });
    big.pivot.set(big.width / 2, 0); big.x = DESIGN.w / 2; big.y = 300;
    this.stage.addChild(big);

    const p = heading(`${count || 0} / ${total || 0}`, { font: "Bangers", size: 110, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 5 });
    p.pivot.set(p.width / 2, 0); p.x = DESIGN.w / 2; p.y = 430;
    this.stage.addChild(p);

    if (Number.isFinite(d.seconds)) {
      this._cd = makeCountdown("tee_ko", { seconds: d.seconds, size: 230 });
      this._cd.x = DESIGN.w / 2; this._cd.y = 740;
      this.stage.addChild(this._cd);
    }
    this._hint(hint);
  }

  // ── GAUNTLET — the star: two shirts head-to-head ────────────────────────────
  async _gauntlet(d) {
    this._clear();
    this._roundRibbon(d.round, /* corner */ true);
    const vs = heading("VS", { font: "Bangers", size: 120, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 6 });
    vs.pivot.set(vs.width / 2, vs.height / 2); vs.x = DESIGN.w / 2; vs.y = 520;

    const cardW = 560, cardH = 720, gap = 220;
    const ox = (DESIGN.w - (2 * cardW + gap)) / 2;

    // left + right shirt cards — WINNER-STAYS: shirtA is ALWAYS the current ring
    // holder, shirtB is ALWAYS the next challenger (never a generic "A"/"B" pair).
    const a = await this._shirtCard(d.shirtA, cardW, cardH, "A");
    const b = await this._shirtCard(d.shirtB, cardW, cardH, "B");
    a.x = ox; a.y = 150;
    b.x = ox + cardW + gap; b.y = 150;
    // winner-stays flourish: the held shirt (shirtA) wears a small "GANADORA" tab
    if (d.shirtA && d.shirtA.streak > 0) this._streakTab(a, cardW, d.shirtA.streak);
    this.stage.addChild(a, b);
    this.stage.addChild(vs);

    // entrance: slam the two shirts in from the sides (comic panel snap)
    a.x -= 80; a.alpha = 0; b.x += 80; b.alpha = 0;
    Tweens.to(a, { x: ox, alpha: 1 }, { duration: 0.4, ease: "back.out" });
    Tweens.to(b, { x: ox + cardW + gap, alpha: 1 }, { duration: 0.4, ease: "back.out", delay: 0.08 });
    AudioManager.cue(CUE.WHOOSH);

    // live vote-tally bars under each shirt (server re-pushes gauntlet with vote counts)
    this._voteBars(d, ox, cardW, gap);

    // §6: survival roster strip — since this game has no point escalation, "still
    // in it / eliminated this round" is the meaningful per-player stakes readout.
    this._survivorStrip(d.survivors);

    // countdown for the voting window — sits BELOW the VS graphic (vs.y:520, ~132
    // tall, spans ~454-586) and ABOVE the card bottoms (a/b.y:150, cardH:720 →
    // bottom 870), clear of both. It used to sit at y:470 — almost exactly behind
    // VS (vs spans ~454-586; a size:170 well + drip extends ~402-581) — overlapping.
    if (Number.isFinite(d.seconds)) {
      this._cd = makeCountdown("tee_ko", { seconds: d.seconds, size: 140 });
      this._cd.x = DESIGN.w / 2; this._cd.y = 660;
      this.stage.addChild(this._cd);
    }
    this._hint("Vota la camiseta más bestia desde el móvil.");
  }

  // §6: a compact "who's still in the gauntlet" strip along the very bottom —
  // small dots/initials, no pngs (keeps the payload + render cost tiny). Alive
  // shirts read full-bright; eliminated ones dim + struck through.
  _survivorStrip(survivors) {
    if (!Array.isArray(survivors) || !survivors.length) return;
    const row = new Container();
    const itemW = Math.min(140, (DESIGN.w - 80) / survivors.length);
    survivors.forEach((s, i) => {
      const item = new Container(); item.x = i * itemW; item.y = 0;
      const dot = new Graphics();
      dot.circle(0, 0, 9).fill({ color: hex(s.alive ? T.a : NEUTRAL.ink), alpha: s.alive ? 1 : 0.35 });
      dot.y = 10;
      item.addChild(dot);
      const t = label(`${(s.author || "?").slice(0, 8)}${s.wins ? ` ·${s.wins}` : ""}`, {
        size: 18, fill: s.alive ? NEUTRAL.ink : NEUTRAL.ink, weight: s.alive ? "800" : "500",
      });
      t.alpha = s.alive ? 1 : 0.4;
      t.x = 16; t.y = 0;
      item.addChild(t);
      row.addChild(item);
    });
    row.x = (DESIGN.w - survivors.length * itemW) / 2; row.y = DESIGN.h - 96;
    this.stage.addChild(row);
  }

  // a small "GANADORA · xN" tab clipped to the top of the held (winner-stays) shirt
  _streakTab(card, cardW, streak) {
    const tab = new Container();
    const g = new Graphics();
    const w = 250, h = 56;
    g.roundRect(0, 0, w, h, 14).fill({ color: hex(T.b) }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
    tab.addChild(g);
    const t = label(`GANADORA · x${streak}`, { size: 26, fill: NEUTRAL.cream, font: "Bangers" });
    t.x = (w - t.width) / 2; t.y = (h - t.height) / 2; tab.addChild(t);
    tab.x = (cardW - w) / 2; tab.y = -28;
    card.addChild(tab);
  }

  // two vote bars (A vs B) that fill proportionally to vote counts
  _voteBars(d, ox, cardW, gap) {
    const va = d.shirtA?.votes ?? d.votesA ?? 0;
    const vb = d.shirtB?.votes ?? d.votesB ?? 0;
    const max = Math.max(1, va, vb);
    const barH = 40, barTop = 900, fullW = cardW;
    const mk = (x, votes, color) => {
      const c = new Container(); c.x = x; c.y = barTop;
      const track = new Graphics();
      track.roundRect(0, 0, fullW, barH, barH / 2).fill({ color: hex(NEUTRAL.paper) }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
      c.addChild(track);
      const fillW = Math.max(barH, fullW * (votes / max));
      const fill = new Graphics();
      fill.roundRect(0, 0, barH, barH, barH / 2).fill({ color: hex(color) });
      c.addChild(fill);
      Tweens.to(fill, {}, { duration: 0.4, ease: "power2.out", onUpdate: (e) => {
        fill.clear();
        fill.roundRect(0, 0, Math.max(barH, barH + (fillW - barH) * e), barH, barH / 2).fill({ color: hex(color) });
      } });
      const num = label(String(votes), { size: 30, fill: NEUTRAL.ink, font: "Bangers" });
      num.x = 14; num.y = (barH - num.height) / 2; c.addChild(num);
      this.stage.addChild(c);
    };
    mk(ox, va, T.a);
    mk(ox + cardW + gap, vb, T.b);
  }

  // ── match reveal (winner-stays advance) ─────────────────────────────────────
  async _matchReveal(d) {
    this._clear();
    const w = d.winner || {};
    const l = d.loser || null;

    // The LOSER's smaller card slides/falls out to the right edge — "knocked
    // OUT of the ring" — its Couso plays "hurt" (the cry beat). Rendered FIRST
    // so it sits visually behind/beside the winner, not on top.
    let loserCard = null;
    if (l) {
      loserCard = await this._shirtCard(l, 300, 360, "");
      loserCard.x = DESIGN.w - 360; loserCard.y = 470;
      loserCard.alpha = 0.001; // build hidden; the fall-out tween below reveals it
      this.stage.addChild(loserCard);
    }

    const card = await this._shirtCard(w, 560, 600, "");
    card.x = (DESIGN.w - 560) / 2; card.y = 270; this.stage.addChild(card);

    // banner pushed BELOW the persistent "COUSO K.O." title (this.title, size 96
    // at y:30 on this.root — never cleared, runs to roughly y:150) — it used to
    // sit at y:40, directly behind the title (same center-x, overlapping fonts).
    // A size-76 single line runs ~85-95px tall, so banner.y:156 → bottom ~250,
    // well clear of the card's new top at y:270.
    const banner = heading("¡PASA DE RONDA!", { font: "Bangers", size: 76, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 5 });
    banner.pivot.set(banner.width / 2, 0); banner.x = DESIGN.w / 2; banner.y = 156;
    this.stage.addChild(banner);
    // the round ribbon (if any) goes in the corner here too — the banner already
    // occupies the centered band below the title in this state.
    this._roundRibbon(d.round, /* corner */ true);

    AudioManager.cue(CUE.REVEAL_STING);
    Shake.add(SHAKE_TRAUMA_BIG);
    this.ctx.particles?.burst(DESIGN.w / 2, 400, 120, [T.a, T.b]);

    // Win/cry expressions: the winner's Couso celebrates, the loser's Couso
    // (eliminated from this gauntlet round, right now) plays its sad "hurt"
    // expression — reuses CousoSprite's existing state machine (idle|talk|
    // celebrate|hurt), same one PlayerCharacter already drives for emotes.
    card._couso?.setAnim("kick"); // CousoSprite maps kick → "celebrate"
    if (loserCard) {
      loserCard._couso?.setAnim("hurt");
      // fall-out: slide right + down, shrink, fade — "knocked out of the ring."
      loserCard.alpha = 1; loserCard.rotation = -0.15; loserCard.scale.set(1);
      const lx0 = loserCard.x, ly0 = loserCard.y;
      loserCard.x = lx0 - 40; loserCard.y = ly0 - 30; loserCard.alpha = 0;
      Tweens.to(loserCard, { x: lx0 + 60, y: ly0 + 90, alpha: 0.85, rotation: 0.25 },
        { duration: 0.55, ease: "power2.out" });
      Tweens.to(loserCard.scale, { x: 0.8, y: 0.8 }, { duration: 0.55, ease: "power2.out" });
      Tweens.delay(0.55).then(() => { if (!loserCard.destroyed) Tweens.to(loserCard, { alpha: 0.5 }, { duration: 0.6 }); });
    }

    // Card now spans y:270→870. Below it, three short bands, each one given
    // clear room so a streak callout + the "de {author}" label never collide:
    //   streak callout (only if w.streak>1): y:890→~955
    //   "de {author}":                        y:980→~1020
    const BELOW_CARD_Y = 270 + 600; // 870

    // §10: a streak continuing (≥2 in a row) is a BIGGER beat than a plain win —
    // a distinct callout + a second, harder shake on top of the standard reveal.
    if (w.streak > 1) {
      AudioManager.cue(CUE.CROWD_OOH);
      Shake.add(SHAKE_TRAUMA_BIG);
      const streakText = heading(`¡RACHA DE ${w.streak}!`, { font: "Bangers", size: 48, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 4 });
      streakText.pivot.set(streakText.width / 2, 0); streakText.x = DESIGN.w / 2; streakText.y = BELOW_CARD_Y + 20;
      streakText.alpha = 0; streakText.scale.set(0.6);
      this.stage.addChild(streakText);
      Tweens.to(streakText, { alpha: 1 }, { duration: 0.25 });
      Tweens.to(streakText.scale, { x: 1, y: 1 }, { duration: 0.4, ease: "back.out(2)" });
    }

    const who = label(`de ${w.author || "alguien"}`, { size: 36, fill: NEUTRAL.ink, font: "Bangers" });
    who.x = (DESIGN.w - who.width) / 2; who.y = DESIGN.h - 60; this.stage.addChild(who);
    this._hint("");
  }

  // ── finalists reveal (round-3-only beat, §7) ────────────────────────────────
  // "Estos son los finalistas" — a distinct structural-shift beat shown once,
  // between round 2's last match and round 3's (finals) first match. Lists the
  // (≤4) shirts advancing with NO new drawing/writing ahead of them.
  async _finalistsReveal(d) {
    this._clear();
    // Pushed BELOW the persistent "COUSO K.O." title (this.title, size 96 at
    // y:30 on this.root — never cleared, runs to roughly y:150) — it used to sit
    // at y:30 too, directly behind it (same center-x, overlapping fonts).
    const title = heading("¡LOS FINALISTAS!", { font: "Bangers", size: 76, fill: T.a, shadow: T.c, shadowOffset: 6 });
    title.pivot.set(title.width / 2, 0); title.x = DESIGN.w / 2; title.y = 168;
    title.alpha = 0;
    this.stage.addChild(title);

    const finalists = Array.isArray(d.finalists) ? d.finalists : [];
    const n = Math.max(1, finalists.length);
    const cardW = Math.min(420, (DESIGN.w - 120) / n - 24);
    const cardH = cardW * 1.1; // shrunk slightly to clear the title above + sub below
    const totalW = n * cardW + (n - 1) * 24;
    const ox = (DESIGN.w - totalW) / 2;
    const cardY = 290; // clears title's bottom (~168+90=258) with room to spare

    const cards = await Promise.all(finalists.map((f) => this._shirtCard(f, cardW, cardH, "")));
    cards.forEach((c, i) => {
      c.x = ox + i * (cardW + 24); c.y = cardY;
      c.alpha = 0; c.scale.set(0.5);
      this.stage.addChild(c);
      Tweens.to(c, { alpha: 1 }, { duration: 0.3, delay: i * 0.12 });
      Tweens.to(c.scale, { x: 1, y: 1 }, { duration: 0.5, delay: i * 0.12, ease: "back.out(2)" });
    });

    Tweens.to(title, { alpha: 1 }, { duration: 0.4 });
    AudioManager.cue(CUE.DRUMROLL);
    this.ctx.particles?.burst(DESIGN.w / 2, 300, 80, [T.a, T.b]);

    const sub = heading("SIN DIBUJOS NUEVOS. SOLO QUEDA GANAR.", { font: "Bangers", size: 36, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 3 });
    sub.pivot.set(sub.width / 2, 0); sub.x = DESIGN.w / 2; sub.y = DESIGN.h - 90;
    this.stage.addChild(sub);
    this._hint("");
  }

  // ── CHAMPION — crowning + HEART finale (is_finale_game) ──────────────────────
  async _champion(d) {
    this._clear();
    const shirt = d.shirt || {};
    const card = await this._shirtCard(shirt, 600, 680, "");
    card.x = (DESIGN.w - 600) / 2; card.y = 290;
    card.scale.set(0.2); card.alpha = 0;
    card.pivot.set(300, 0); card.x = DESIGN.w / 2;
    this.stage.addChild(card);

    // Pushed BELOW the persistent "COUSO K.O." title (this.title, size 96 at
    // y:30 on this.root — never cleared, runs to roughly y:150) — it used to sit
    // at y:24, directly behind it (same center-x, overlapping fonts, and this
    // one's the FINALE beat so the collision was the most visible of the lot).
    const title = heading("¡CAMPEONA!", { font: "Bangers", size: 96, fill: T.a, shadow: T.c, shadowOffset: 7 });
    title.pivot.set(title.width / 2, 0); title.x = DESIGN.w / 2; title.y = 168;
    title.alpha = 0; this.stage.addChild(title);

    // drumroll on the shirt card, then a crown beat (confetti + fanfare + trauma)
    await drumroll({ target: card, duration: 2.0 }).then();
    Tweens.to(card.scale, { x: 1, y: 1 }, { duration: 0.6, ease: "back.out(2)" });
    Tweens.to(card, { alpha: 1 }, { duration: 0.4 });
    Tweens.to(title, { alpha: 1 }, { duration: 0.5, delay: 0.2 });
    this.track(crown({ x: DESIGN.w / 2, y: 230, particles: this.ctx.particles, accent: [T.a, T.b] }));
    // the OVERALL champion's Couso celebrates — the biggest win beat of the game.
    card._couso?.setAnim("kick");

    const author = label(`la camiseta más bestia · de ${shirt.author || "el ganador"}`, { size: 40, fill: NEUTRAL.ink, font: "Bangers" });
    author.x = (DESIGN.w - author.width) / 2; author.y = DESIGN.h - 90; this.stage.addChild(author);

    // HEART finale: a rolling shower of hearts (despedida send-off) on a loop
    this._heartFinale();
    this._hint("");
  }

  // pooled-ish heart shower for the finale — flat ink-outlined hearts drifting up.
  _heartFinale() {
    const layer = new Container(); this.stage.addChild(layer);
    this._heartLayer = layer;
    this._hearts = [];
    const spawn = () => {
      if (this.root.destroyed || this.stage.destroyed) return;
      const h = this._heartShape(20 + Math.random() * 26, Math.random() < 0.5 ? T.a : T.b);
      h.x = 120 + Math.random() * (DESIGN.w - 240);
      h.y = DESIGN.h + 40;
      h.rotation = (Math.random() * 2 - 1) * 0.4;
      layer.addChild(h);
      const dur = 3 + Math.random() * 2;
      const sway = (Math.random() * 2 - 1) * 120;
      const x0 = h.x;
      Tweens.to(h, { y: -80 }, { duration: dur, ease: "linear",
        onUpdate: (e) => { h.x = x0 + Math.sin(e * Math.PI * 2) * sway; h.alpha = 1 - e * 0.5; },
        onComplete: () => { try { h.destroy(); } catch {} } });
    };
    // initial burst then steady drip; cancel handle stored so exit() stops it
    for (let i = 0; i < 14; i++) Tweens.to({}, {}, { duration: i * 0.12, onComplete: spawn });
    this._heartTimer = setInterval(spawn, 280);
  }

  _heartShape(s, color) {
    const g = new Graphics();
    // two lobes + a point — a flat comic heart with an ink outline
    g.moveTo(0, s * 0.3);
    g.bezierCurveTo(0, -s * 0.1, -s, -s * 0.1, -s, s * 0.35);
    g.bezierCurveTo(-s, s * 0.7, 0, s * 0.95, 0, s * 1.2);
    g.bezierCurveTo(0, s * 0.95, s, s * 0.7, s, s * 0.35);
    g.bezierCurveTo(s, -s * 0.1, 0, -s * 0.1, 0, s * 0.3);
    g.fill({ color: hex(color) }).stroke({ color: hex(NEUTRAL.ink), width: 3 });
    return g;
  }

  // The shirt's BUILDER's Couso persona, sized small (so it reads as a corner
  // accent, not competing with the shirt art) and feet-anchored so `couso.y` is
  // its STANDING position (the bottom-left placement in _shirtCard sets y to
  // the card's bottom edge directly). null if the builder never picked a
  // character (legacy/placeholder rooms) — the shirt card just omits it.
  _buildShirtCouso(shirt, cardH) {
    if (!shirt?.authorCharacter) return null;
    const persona = characterById(shirt.authorCharacter);
    if (!persona) return null;
    const height = Math.round(cardH * 0.22); // small corner accent, not a focal point
    const couso = new CousoSprite(persona.sprite, shirt.authorColor || persona.color || "#888888", height,
      (persona.name || "?").replace(/^(el |la |the )/i, "").charAt(0).toUpperCase());
    return couso;
  }

  // ── shirt card: a t-shirt silhouette holding the player's PNG + slogan ───────
  async _shirtCard(shirt, w, h, badge) {
    const c = new Container();
    const card = stickerCard(w, h, { fill: NEUTRAL.paper, radius: 22, outlineW: 6 });
    c.addChild(card);

    // t-shirt body silhouette (drawn flat, ink outline) inside the card
    const tee = new Graphics();
    const pad = 40, tw = w - pad * 2, ty = 64, th = h - ty - 150;
    const cx = w / 2;
    // collar + sleeves + body, all as one filled path
    tee.moveTo(cx - tw * 0.18, ty);
    tee.lineTo(cx - tw * 0.5, ty + th * 0.16);   // left shoulder out
    tee.lineTo(cx - tw * 0.36, ty + th * 0.34);  // left sleeve hem
    tee.lineTo(cx - tw * 0.30, ty + th * 0.24);  // into body
    tee.lineTo(cx - tw * 0.30, ty + th);          // body left
    tee.lineTo(cx + tw * 0.30, ty + th);          // body right
    tee.lineTo(cx + tw * 0.30, ty + th * 0.24);
    tee.lineTo(cx + tw * 0.36, ty + th * 0.34);  // right sleeve hem
    tee.lineTo(cx + tw * 0.5, ty + th * 0.16);   // right shoulder out
    tee.lineTo(cx + tw * 0.18, ty);
    tee.arc(cx, ty, tw * 0.18, 0, Math.PI, false); // collar curve
    tee.closePath();
    tee.fill({ color: hex(shirt?.color ? shirt.color : NEUTRAL.cream2) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
    card.addChild(tee);

    // the drawing print area on the chest
    const printX = cx - tw * 0.24, printY = ty + th * 0.30, printW = tw * 0.48, printH = th * 0.46;
    const spriteHolder = new Container();
    spriteHolder.x = printX; spriteHolder.y = printY;
    card.addChild(spriteHolder);
    if (shirt && shirt.png) {
      this._loadShirtPng(shirt.png, spriteHolder, printW, printH);
    }

    // slogan under the print
    const slogan = label('"' + (shirt?.slogan || "") + '"', { size: 38, fill: NEUTRAL.ink, font: "Bangers" });
    slogan.style.wordWrap = true; slogan.style.wordWrapWidth = w - 100; slogan.style.align = "center";
    slogan.x = (w - Math.min(slogan.width, w - 100)) / 2; slogan.y = ty + th + 16;
    card.addChild(slogan);

    if (badge) {
      const bg = new Graphics();
      bg.circle(54, 54, 44).fill({ color: hex(badge === "A" ? T.a : T.b) }).stroke({ color: hex(NEUTRAL.ink), width: 5 });
      card.addChild(bg);
      const bl = label(badge, { size: 48, fill: NEUTRAL.cream, font: "Bangers" });
      bl.x = 54 - bl.width / 2; bl.y = 54 - bl.height / 2; card.addChild(bl);
    }

    // the BUILDER's Couso persona, standing bottom-left, feet on the card's
    // bottom edge — so it's clear (and fun) whose hands assembled this shirt.
    // Returned alongside the card via c._couso so callers (match_reveal /
    // champion) can drive its expression (celebrate/hurt) for the win/lose beat.
    const couso = this._buildShirtCouso(shirt, h);
    if (couso) { couso.x = 16; couso.y = h - 4; card.addChild(couso); }
    c._couso = couso;
    return c;
  }

  // QR-decode pattern: decode the dataURL BEFORE assigning the texture, so the
  // shirt print never renders blank. Cache textures so re-pushes don't re-decode.
  _loadShirtPng(dataUrl, holder, maxW, maxH) {
    if (!dataUrl) return;
    const place = (tex) => {
      if (!tex || holder.destroyed) return;
      const sp = new Sprite(tex);
      const sc = Math.min(maxW / tex.width, maxH / tex.height);
      sp.width = tex.width * sc; sp.height = tex.height * sc;
      sp.x = (maxW - sp.width) / 2; sp.y = (maxH - sp.height) / 2;
      holder.addChild(sp);
    };
    const cached = this._texCache.get(dataUrl);
    if (cached) { place(cached); return; }
    const img = new Image();
    img.src = dataUrl;
    const decoded = img.decode ? img.decode() : Promise.resolve();
    decoded
      .then(() => Assets.load(dataUrl))
      .then((tex) => {
        if (this.root.destroyed) return;
        this._texCache.set(dataUrl, tex);
        place(tex);
      })
      .catch(() => { /* leave the blank chest if the png fails to decode */ });
  }

  _hint(text) {
    if (this._hintTxt) { this._hintTxt.destroy(); this._hintTxt = null; }
    if (!text) return;
    this._hintTxt = label(text, { size: 30, fill: NEUTRAL.ink, weight: "800" });
    this._hintTxt.x = (DESIGN.w - this._hintTxt.width) / 2; this._hintTxt.y = DESIGN.h - 52;
    this.root.addChild(this._hintTxt);
  }

  onCue(cue, args) { if (cue === "voice") AudioManager.voice(args?.alias); else if (cue === "sfx") AudioManager.cue(args?.name); }
  onPhase() {}

  async exit() {
    if (this._heartTimer) { clearInterval(this._heartTimer); this._heartTimer = null; }
    await super.exit();
  }

  update(dt) {
    this._t += dt;
    this._cd?.update(dt);
    this.title.scale.set(1 + Math.sin(this._t * 1.4) * 0.014);
  }
}
