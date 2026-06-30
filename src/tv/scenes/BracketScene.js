// Bracketeering TV scene (LA COUSA MAYOR) — boxing/sports-arena world.
// answer → bracket → bet → match_reveal → champion. Consumes S2C.TV {state:...}.
// Draws a real single-elim tournament bracket (seeded slots in boxes joined by
// connector lines, current match highlighted), a betting-pot display, a
// match-reveal flourish (winner box pops + particles), and a champion crowning.
//
// Server sub-states rendered (data.state):
//   "answer"       { count, total, seconds, prompt?, subtitle? }
//                     — players write their superlative answer (TEXT_ENTRY).
//   "bracket"      { rounds:[[{a,b,...}...]...] | matches:[...] , seeds?, prompt? }
//                     — the seeded tree, dropping in.
//   "bet"          { match:{a,b}, pot, seconds, matchId?, roundName?, commentator? }
//                     — the live matchup + betting pot; uses the bracketeering Countdown.
//   "match_reveal" { winner, loser, match?:{a,b}, siVotes?, noVotes?, upset?, arnWin? }
//                     — winner box pops + confetti.
//   "champion"     { answer, author, isPablo?, prompt? }
//                     — big crowning + confetti.
//
// A bracket "slot" / "side" object is { name, text, isPablo?, isFiller? } (filler =
// the house author "Arn"). We're defensive about field names so we stay decoupled
// from the exact server payload shape.
import { Container, Graphics } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label, fitHeading } from "../core/ui.js";
import { titleSting, drumroll, crown } from "../beats/index.js";
import { enterSequence } from "../beats/enterReveals.js";
import { Tweens } from "../core/tween.js";
import { Shake } from "../core/Shake.js";
import { makeCountdown } from "../core/Countdown.js";
import { AudioManager } from "../audio/AudioManager.js";
import { CUE } from "../../shared/protocol.js";
import { SHAKE_TRAUMA_BIG } from "../juice.config.js";

const T = theme("bracketeering");

export class BracketScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "bracketeering";
    this._t = 0;
    this._cd = null; // active countdown (timed states own it)
    this._themeDisplay = T.display; // P4 E2E reads this via __despedida.currentFont()
    this._bg();
    this.title = heading("LA COUSA MAYOR", { font: "Anton", size: 84, fill: T.a, shadow: T.b, shadowOffset: 5 });
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 30;
    this.root.addChild(this.title);
    this.stage = new Container(); this.root.addChild(this.stage);
  }

  async enter() {
    AudioManager.music("bracketeering");
    // open-the-box morph → bracket-draw reveal, non-blocking alongside the sting
    this.track(enterSequence("bracketeering", { root: this.root, ctx: this.ctx, theme: T }));
    this.track(titleSting({ logo: this.title, particles: this.ctx.particles, accent: T.a }));
  }

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    // arena spotlight rays from the top center (flat triangles, low alpha — no neon glow)
    const cx = DESIGN.w / 2;
    for (let i = -5; i <= 5; i++) {
      const spread = i * 150;
      g.poly([cx, -40, cx + spread - 80, DESIGN.h, cx + spread + 80, DESIGN.h])
        .fill({ color: hex(T.a), alpha: 0.035 });
    }
    // ring-rope border (boxing ring)
    for (let k = 0; k < 3; k++) {
      const inset = 22 + k * 16;
      g.rect(inset, inset, DESIGN.w - inset * 2, 5).fill({ color: hex(T.c), alpha: 0.10 });
      g.rect(inset, DESIGN.h - inset - 5, DESIGN.w - inset * 2, 5).fill({ color: hex(T.c), alpha: 0.10 });
    }
    this.root.addChild(g);
  }

  _clear() {
    if (this._cd) { this._cd.stop(); this._cd = null; }
    this.stage.removeChildren().forEach((c) => c.destroy());
  }

  // ── side/slot normalizer ─────────────────────────────────────────────────────
  _side(s) {
    if (!s) return null;
    const name = s.name ?? s.author ?? (s.isFiller ? "Arn" : "");
    const text = s.text ?? s.answer ?? s.label ?? "";
    return { name, text, isPablo: !!s.isPablo, isFiller: !!(s.isFiller || s.filler) };
  }

  onTV(d) {
    if (!d || !d.state) return;
    if (d.state === "answer") this._answer(d);
    else if (d.state === "bracket") this._bracket(d);
    else if (d.state === "bet") this._bet(d);
    else if (d.state === "match_reveal") this._matchReveal(d);
    else if (d.state === "champion") this._champion(d);
  }

  // ════════════════════════════════════════════════════════════════════════════
  // ANSWER — players write their superlative answer. Show the prompt + progress.
  // ════════════════════════════════════════════════════════════════════════════
  _answer(d) {
    this._clear();
    const w = 1500, h = 300;
    const card = stickerCard(w, h, { fill: T.surface, radius: 24, outlineW: 6 });
    card.x = (DESIGN.w - w) / 2; card.y = 220;
    const tag = label("EL SUPERLATIVO", { size: 30, fill: T.b, font: "Anton" });
    tag.x = 40; tag.y = 26; card.addChild(tag);
    const q = label(d.prompt || "Escribe tu respuesta…", { size: 52, fill: NEUTRAL.cream, weight: "800" });
    q.style.wordWrap = true; q.style.wordWrapWidth = w - 80; q.style.lineHeight = 60;
    q.x = 40; q.y = 78; card.addChild(q);
    if (d.subtitle) {
      const sub = label(d.subtitle, { size: 28, fill: T.c, weight: "400" });
      sub.style.wordWrap = true; sub.style.wordWrapWidth = w - 80;
      sub.x = 40; sub.y = h - 56; card.addChild(sub);
    }
    this.stage.addChild(card);

    const prog = label(`Respondiendo…  ${d.count || 0}/${d.total || 0}`, { size: 44, fill: T.a, font: "Anton" });
    prog.x = (DESIGN.w - prog.width) / 2; prog.y = 600;
    this.stage.addChild(prog);
    this._hint("Una respuesta por persona. El cuadro decidirá cuál da más pena.");
  }

  // ════════════════════════════════════════════════════════════════════════════
  // BRACKET — draw the seeded tree. Rounds are columns; matches stack vertically.
  // Accepts d.rounds (array of rounds, each an array of matches {a,b}) OR a flat
  // d.matches list (treated as a single first round). Optional d.currentMatchId
  // highlights the live match.
  // ════════════════════════════════════════════════════════════════════════════
  _bracket(d) {
    this._clear();
    if (d.prompt) {
      const cap = fitHeading(d.prompt, { font: "Anton", size: 40, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 3 }, DESIGN.w - 240);
      cap.x = (DESIGN.w - cap.width) / 2; cap.y = 130;
      this.stage.addChild(cap);
    }
    const rounds = this._rounds(d);
    if (!rounds.length) { this._hint("Montando el cuadro…"); return; }

    this._drawBracket(rounds, d.currentMatchId);
    this._hint("El cuadro está montado. ¡Que empiecen los cruces!");
  }

  // normalize the payload into rounds[ matches[ {a,b,winner?,id?} ] ]
  _rounds(d) {
    if (Array.isArray(d.rounds) && d.rounds.length) {
      return d.rounds.map((r) => (Array.isArray(r) ? r : (r.matches || [])));
    }
    if (Array.isArray(d.matches) && d.matches.length) return [d.matches];
    return [];
  }

  _drawBracket(rounds, currentId, opts = {}) {
    const nR = rounds.length;
    const topY = 230, bottomY = DESIGN.h - 120;
    const colW = Math.min(420, (DESIGN.w - 160) / nR);
    const startX = (DESIGN.w - colW * nR) / 2 + 20;
    const boxW = colW - 70, boxH = 78, pairGap = 16;

    // store each match's center-y so the next round's connector can target it
    let prevCenters = [];
    for (let r = 0; r < nR; r++) {
      const matches = rounds[r];
      const colX = startX + r * colW;
      const slotsThisRound = matches.length * 2;
      // evenly spread match-centers across the vertical span
      const span = bottomY - topY;
      const centers = [];
      for (let m = 0; m < matches.length; m++) {
        // r0 spreads evenly; later rounds align to midpoint of feeding pair
        let cy;
        if (r === 0) {
          cy = topY + span * ((m + 0.5) / matches.length);
        } else {
          const a = prevCenters[m * 2] ?? topY;
          const b = prevCenters[m * 2 + 1] ?? bottomY;
          cy = (a + b) / 2;
        }
        centers.push(cy);
        const match = matches[m];
        const a = this._side(match.a);
        const b = this._side(match.b);
        const isCurrent = currentId != null && (match.id === currentId);
        const winnerSide = match.winner != null ? this._side(match.winner) : null;

        // two stacked slot boxes
        const yA = cy - boxH - pairGap / 2;
        const yB = cy + pairGap / 2;
        const won = (s) => winnerSide && s && (s.text === winnerSide.text && s.name === winnerSide.name);
        const slotA = this._slotBox(a, boxW, boxH, isCurrent, won(a), opts.delay ? (r * 0.12 + m * 0.05) : 0);
        slotA.x = colX; slotA.y = yA;
        const slotB = this._slotBox(b, boxW, boxH, isCurrent, won(b), opts.delay ? (r * 0.12 + m * 0.05 + 0.03) : 0);
        slotB.x = colX; slotB.y = yB;
        this.stage.addChild(slotA, slotB);

        // connector lines: out of each box → vertical join → into next column
        if (r < nR - 1) {
          const g = new Graphics();
          const x0 = colX + boxW, x1 = colX + colW - 35;
          const midX = (x0 + x1) / 2;
          const yMidA = yA + boxH / 2, yMidB = yB + boxH / 2;
          g.moveTo(x0, yMidA).lineTo(midX, yMidA).lineTo(midX, yMidB).lineTo(x0, yMidB)
            .stroke({ color: hex(T.c), width: 4, alpha: 0.55 });
          g.moveTo(midX, cy).lineTo(x1, cy).stroke({ color: hex(T.c), width: 4, alpha: 0.55 });
          this.stage.addChild(g);
        }
      }
      prevCenters = centers;
    }
  }

  // a single seed/answer box: name pill + answer text, highlight if current/winner
  _slotBox(side, w, h, isCurrent, isWinner, delay = 0) {
    const c = new Container();
    let fill = T.surface, outlineW = 4, outline = NEUTRAL.ink;
    if (isWinner) { fill = T.a; outline = NEUTRAL.ink; outlineW = 5; }
    else if (isCurrent) { fill = "#23736a"; outline = T.b; outlineW = 5; }
    const card = stickerCard(w, h, { fill, radius: 12, outlineW, outline, shadow: 5 });
    c.addChild(card);
    if (!side) {
      const q = label("—", { size: 30, fill: T.c }); q.x = 16; q.y = (h - q.height) / 2; card.addChild(q);
    } else {
      const txtFill = isWinner ? NEUTRAL.ink : NEUTRAL.cream;
      const nm = label((side.isPablo ? "★ " : "") + (side.name || (side.isFiller ? "Arn" : "")),
        { size: 20, fill: isWinner ? NEUTRAL.inkSoft : (side.isFiller ? T.c : T.b), font: "Anton" });
      nm.x = 14; nm.y = 8; card.addChild(nm);
      const ans = label(side.text || "", { size: 24, fill: txtFill, weight: "800" });
      ans.style.wordWrap = true; ans.style.wordWrapWidth = w - 28;
      // single visual line clamp: rely on width + small box; let it wrap to 2 lines max
      ans.x = 14; ans.y = 34; card.addChild(ans);
    }
    if (delay) {
      c.alpha = 0; c.scale.set(0.9);
      Tweens.to(c, { alpha: 1 }, { duration: 0.2, delay });
      Tweens.to(c.scale, { x: 1, y: 1 }, { duration: 0.3, delay, ease: "back.out(2)" });
    }
    return c;
  }

  // ════════════════════════════════════════════════════════════════════════════
  // BET — the live matchup (A vs B big head-to-head) + a betting pot, with the
  // bracketeering Countdown ticking. Players bet/predict from their phones.
  // ════════════════════════════════════════════════════════════════════════════
  _bet(d) {
    this._clear();
    const match = d.match || {};
    const a = this._side(match.a), b = this._side(match.b);

    if (d.roundName) {
      const rn = heading(String(d.roundName).toUpperCase(), { font: "Anton", size: 46, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 4 });
      rn.pivot.set(rn.width / 2, 0); rn.x = DESIGN.w / 2; rn.y = 140;
      this.stage.addChild(rn);
    }

    const cardW = 660, cardH = 420, gap = 80;
    const ox = (DESIGN.w - (cardW * 2 + gap)) / 2, oy = 230;
    this.stage.addChild(this._fighterCard(a, cardW, cardH, ox, oy, "A"));
    this.stage.addChild(this._fighterCard(b, cardW, cardH, ox + cardW + gap, oy, "B"));

    // the central "VS" medallion
    const vs = heading("VS", { font: "Anton", size: 92, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 5 });
    vs.pivot.set(vs.width / 2, vs.height / 2);
    vs.x = DESIGN.w / 2; vs.y = oy + cardH / 2;
    this.stage.addChild(vs);
    this._vs = vs;

    // betting pot display (bottom-left)
    const pot = d.pot || 0;
    const potCard = stickerCard(420, 120, { fill: T.surface, radius: 18, outlineW: 5 });
    potCard.x = 70; potCard.y = DESIGN.h - 200;
    const pl = label("BOTE DE APUESTAS", { size: 26, fill: T.c, font: "Anton" });
    pl.x = 28; pl.y = 18; potCard.addChild(pl);
    const pv = label(`${pot} monedas`, { size: 52, fill: T.a, font: "Anton" });
    pv.x = 28; pv.y = 54; potCard.addChild(pv);
    this.stage.addChild(potCard);

    // commentator hype line (if provided)
    if (d.commentator) {
      const cm = label("“" + d.commentator + "”", { size: 30, fill: T.c, weight: "400" });
      cm.style.wordWrap = true; cm.style.wordWrapWidth = 900;
      cm.x = (DESIGN.w - Math.min(cm.width, 900)) / 2; cm.y = DESIGN.h - 230;
    }

    // bracketeering Countdown (bottom-right), authoritative-synced via onTV seconds
    const seconds = Number.isFinite(d.seconds) ? d.seconds : 15;
    this._cd = makeCountdown("bracketeering", { seconds, size: 220 });
    this._cd.x = DESIGN.w - 230; this._cd.y = DESIGN.h - 200;
    this.stage.addChild(this._cd);

    this._hint("Predecid el ganador y apostad monedas desde el móvil.");
  }

  // a fighter card for the bet matchup: big name + the answer text
  _fighterCard(side, w, h, x, y, corner) {
    const c = new Container(); c.x = x; c.y = y;
    const accent = corner === "A" ? T.a : T.b;
    const card = stickerCard(w, h, { fill: T.surface, radius: 22, outlineW: 6 });
    c.addChild(card);
    // corner ribbon
    const ribbon = new Graphics();
    ribbon.roundRect(0, 0, 120, 56, 12).fill({ color: hex(accent) }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
    ribbon.x = corner === "A" ? -10 : w - 110; ribbon.y = -18; card.addChild(ribbon);
    const cl = label(corner, { size: 34, fill: NEUTRAL.ink, font: "Anton" });
    cl.x = ribbon.x + (120 - cl.width) / 2; cl.y = ribbon.y + 10; card.addChild(cl);

    const nm = label((side?.isPablo ? "★ " : "") + (side?.name || (side?.isFiller ? "Arn" : "—")),
      { size: 34, fill: side?.isFiller ? T.c : accent, font: "Anton" });
    nm.x = 32; nm.y = 40; card.addChild(nm);

    const ans = label("“" + (side?.text || "") + "”", { size: 44, fill: NEUTRAL.cream, weight: "800" });
    ans.style.wordWrap = true; ans.style.wordWrapWidth = w - 64; ans.style.lineHeight = 52;
    ans.x = 32; ans.y = 110; card.addChild(ans);
    return c;
  }

  // ════════════════════════════════════════════════════════════════════════════
  // MATCH REVEAL — the winner box pops, loser dims, confetti + crowd ooh.
  // ════════════════════════════════════════════════════════════════════════════
  async _matchReveal(d) {
    this._clear();
    const winner = this._side(d.winner);
    const loser = this._side(d.loser);

    const banner = heading(d.upset ? "¡SORPRESÓN!" : (d.arnWin ? "¡GANA LA CASA!" : "GANADOR DEL CRUCE"),
      { font: "Anton", size: 64, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 5 });
    banner.pivot.set(banner.width / 2, 0); banner.x = DESIGN.w / 2; banner.y = 150;
    this.stage.addChild(banner);

    // loser card (small, dimmed, left)
    if (loser) {
      const lc = this._resultCard(loser, 560, 260, false, d);
      lc.x = (DESIGN.w / 2) - 600; lc.y = 360; lc.alpha = 0.4;
      this.stage.addChild(lc);
    }
    // winner card (big, center-right) — pops in
    const wc = this._resultCard(winner, 700, 340, true, d);
    wc.x = (DESIGN.w / 2) + 40; wc.y = 320;
    wc.scale.set(0.6); wc.alpha = 0;
    this.stage.addChild(wc);

    AudioManager.cue(CUE.DRUMROLL);
    await Tweens.delay(0.5).then();
    Tweens.to(wc, { alpha: 1 }, { duration: 0.2 });
    await Tweens.to(wc.scale, { x: 1, y: 1 }, { duration: 0.45, ease: "back.out(2)" }).then();
    AudioManager.cue(CUE.REVEAL_STING);
    AudioManager.cue(CUE.CROWD_OOH);
    Shake.add(SHAKE_TRAUMA_BIG);
    this.ctx.particles?.burst(wc.x + 350, wc.y + 80, d.upset ? 200 : 130, d.upset ? T.b : T.a);

    // vote tally line (if provided) — server sends votesA/votesB
    if (Number.isFinite(d.votesA) || Number.isFinite(d.aVotes)) {
      const av = d.votesA ?? d.aVotes ?? 0, bv = d.votesB ?? d.bVotes ?? 0;
      const tally = label(`Votos: ${av} — ${bv}`, { size: 36, fill: T.c, font: "Anton" });
      tally.x = (DESIGN.w - tally.width) / 2; tally.y = DESIGN.h - 110;
      this.stage.addChild(tally);
    }
    this._hint("");
  }

  _resultCard(side, w, h, isWinner, d) {
    const c = new Container();
    const card = stickerCard(w, h, { fill: isWinner ? T.a : T.surface, radius: 20, outlineW: 6 });
    c.addChild(card);
    const txtFill = isWinner ? NEUTRAL.ink : NEUTRAL.cream;
    const nm = label((side?.isPablo ? "★ " : "") + (side?.name || (side?.isFiller ? "Arn" : "—")),
      { size: 32, fill: isWinner ? NEUTRAL.inkSoft : (side?.isFiller ? T.c : T.b), font: "Anton" });
    nm.x = 28; nm.y = 24; card.addChild(nm);
    const ans = label("“" + (side?.text || "") + "”", { size: isWinner ? 44 : 32, fill: txtFill, weight: "800" });
    ans.style.wordWrap = true; ans.style.wordWrapWidth = w - 56; ans.style.lineHeight = isWinner ? 52 : 38;
    ans.x = 28; ans.y = 76; card.addChild(ans);
    return c;
  }

  // ════════════════════════════════════════════════════════════════════════════
  // CHAMPION — the crowned answer. Big, confetti, fanfare, crown drop.
  // ════════════════════════════════════════════════════════════════════════════
  async _champion(d) {
    this._clear();
    const champ = this._side({ name: d.author, text: d.answer, isPablo: d.isPablo, isFiller: d.isFiller ?? d.isArn });

    if (d.prompt) {
      const cap = fitHeading(d.prompt, { font: "Anton", size: 38, fill: T.c, shadow: NEUTRAL.ink, shadowOffset: 3 }, DESIGN.w - 300);
      cap.x = (DESIGN.w - cap.width) / 2; cap.y = 120; this.stage.addChild(cap);
    }
    const banner = heading("CAMPEÓN DE LA COUSA MAYOR", { font: "Anton", size: 70, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 5 });
    banner.pivot.set(banner.width / 2, 0); banner.x = DESIGN.w / 2; banner.y = 190;
    this.stage.addChild(banner);

    const w = 1100, h = 420;
    const card = stickerCard(w, h, { fill: T.a, radius: 26, outlineW: 8 });
    card.x = (DESIGN.w - w) / 2; card.y = 360;
    const ans = label("“" + (champ.text || "") + "”", { size: 64, fill: NEUTRAL.ink, weight: "800" });
    ans.style.wordWrap = true; ans.style.wordWrapWidth = w - 100; ans.style.lineHeight = 74;
    ans.x = 50; ans.y = 60; card.addChild(ans);
    const author = label("— " + (champ.isPablo ? "★ " : "") + (champ.name || (champ.isFiller ? "Arn (la casa)" : "Anónimo")),
      { size: 40, fill: NEUTRAL.inkSoft, font: "Anton" });
    author.x = 50; author.y = h - 70; card.addChild(author);
    card.scale.set(0.7); card.alpha = 0;
    card.pivot.set(0, 0);
    this.stage.addChild(card);

    AudioManager.cue(CUE.DRUMROLL);
    await Tweens.delay(0.6).then();
    Tweens.to(card, { alpha: 1 }, { duration: 0.2 });
    await Tweens.to(card.scale, { x: 1, y: 1 }, { duration: 0.5, ease: "back.out(2)" }).then();
    // Beat E — crown drop + 200-particle burst + big trauma + fanfare
    crown({ x: DESIGN.w / 2, y: 360, particles: this.ctx.particles, accent: T.a });
    this._hint("");
  }

  _hint(text) {
    if (this._hintTxt) { this._hintTxt.destroy(); this._hintTxt = null; }
    if (!text) return;
    this._hintTxt = label(text, { size: 30, fill: NEUTRAL.cream2, weight: "400" });
    this._hintTxt.x = (DESIGN.w - this._hintTxt.width) / 2; this._hintTxt.y = DESIGN.h - 56;
    this.root.addChild(this._hintTxt);
  }

  onCue(cue, args) {
    if (cue === "voice") AudioManager.voice(args?.alias);
    else if (cue === "sfx") AudioManager.cue(args?.name);
  }
  onPhase() {}
  update(dt) {
    this._t += dt;
    this.title.scale.set(1 + Math.sin(this._t * 1.4) * 0.012);
    if (this._cd) this._cd.update(dt);
    if (this._vs) this._vs.rotation = Math.sin(this._t * 2) * 0.05;
  }
}
