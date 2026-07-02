// Survive the Internet TV scene (SOBREVIVE A COUSO) — Y2K/retro-web world.
// answer → twist → vote → reveal. Renders the 5 fake-website templates as cards
// (review/news/checkin/crowdfunding/photo). The photo template uses the real Pablo memes.
//
// REVEAL (GAME_FIDELITY_SOBREVIVE_A_COUSO.md §6): the real game's exact post-vote
// reveal pacing is unverifiable (primary sources blocked/absent — see the research
// note in that spec). What IS confirmed: every item gets voted on each round (no
// bracket), and Best Burn is a distinct, bigger moment than a normal tally. So this
// sequence is designed from this project's own beat toolkit (the same
// drumroll→slam→hold→reorder pattern FibbageScene/beats/index.js already use), not
// transcribed from real-game footage: rank all items low→high vote count, stagger-
// reveal each (tension builds toward the winner), then a separate bigger Best Burn
// beat, then a pity-bonus beat if applicable.
import { Container, Graphics, Sprite, Assets } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { stickerCard, heading, label, fitHeading } from "../core/ui.js";
import { titleSting, countUp, crown } from "../beats/index.js";
import { enterSequence } from "../beats/enterReveals.js";
import { makeCountdown } from "../core/Countdown.js";
import { PlayerCharacter } from "../core/PlayerCharacter.js";
import { AudioManager } from "../audio/AudioManager.js";
import { Tweens } from "../core/tween.js";
import { Shake } from "../core/Shake.js";
import { CUE } from "../../shared/protocol.js";
import { REVEAL_HOLD_SEC, SHAKE_TRAUMA_SMALL, SHAKE_TRAUMA_BIG } from "../juice.config.js";

const T = theme("survive_the_internet");

// 4 phase-specific instrumentals (researched RMS/crest-factor mapping, spec §8).
// Keys match AudioManager.MUSIC_FILES' survive_* entries (same naming convention
// as fibbage_*/quixort_*/split_*) — see AudioManager.js for the file mapping.
const PHASE_MUSIC = {
  answer: "survive_answer",
  twist: "survive_twist",
  showcase: "survive_reveal",
  vote: "survive_vote",
  reveal: "survive_reveal",
};
const PLAT = {
  review: { name: "ReseñasYa", color: "#e0a52e" },
  news: { name: "Noticias del Día", color: "#c2476b" },
  checkin: { name: "DóndeEstoy", color: "#3f6db0" },
  crowdfunding: { name: "FináncialoTú", color: "#3aa0c4" },
  photo: { name: "FotoMuro", color: "#c2476b" },
};

export class SurviveScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "survive_the_internet";
    this._t = 0;
    this._cd = null; // active countdown (timed sub-states own it)
    this._revealSeq = 0; // re-entrancy guard for the async multi-beat _reveal() sequence
    this._themeDisplay = T.display; // P4 E2E reads this via __despedida.currentFont()
    this._bg();
    // Rubik Mono One is an extremely wide mono display — fit the long title hard so
    // "SOBREVIVE A COUSO" never clips off-screen.
    this.title = fitHeading("SOBREVIVE A COUSO", { font: T.display, size: 70, fill: T.a, shadow: T.b, shadowOffset: 5 }, DESIGN.w - 140);
    this.title.pivot.set(this.title.width / 2, 0);
    this.title.x = DESIGN.w / 2; this.title.y = 36;
    this.root.addChild(this.title);
    this.stage = new Container(); this.root.addChild(this.stage);
  }

  async enter() {
    // Matches QuixortScene/SplitScene: the flat full-vocal track plays during the
    // enter-sequence sting; the first onTV payload (PHASE_MUSIC) swaps to the
    // phase-specific instrumental once gameplay actually starts.
    AudioManager.music("survive_the_internet");
    // open-the-box morph → fake-browser-load reveal, non-blocking alongside the sting
    this.track(enterSequence("survive_the_internet", { root: this.root, ctx: this.ctx, theme: T }));
    this.track(titleSting({ logo: this.title, particles: this.ctx.particles, accent: T.a }));
  }

  _bg() {
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    // retro wireframe grid (cream world)
    for (let x = 0; x < DESIGN.w; x += 80) g.rect(x, 0, 2, DESIGN.h).fill({ color: hex(T.a), alpha: 0.06 });
    for (let y = 0; y < DESIGN.h; y += 80) g.rect(0, y, DESIGN.w, 2).fill({ color: hex(T.a), alpha: 0.06 });
    this.root.addChild(g);
  }

  _clear() {
    if (this._cd) { this._cd.stop(); this._cd = null; } // kill its tweens before destroy
    this._revealSeq++; // invalidate any in-flight async _reveal() loop touching this.stage
    this._revealCard = null; this._revealVoteTxt = null; // already destroyed via removeChildren below
    this._revealZasca = null; this._revealVoterStrip = null; this._revealActors = [];
    this.stage.removeChildren().forEach((c) => c.destroy());
  }

  // The enter-flourish (box morph + fake-browser-load reveal, enter()'s
  // enterSequence) mounts full-screen overlays on this.root with zIndex >= 9000
  // and self-destructs after ~1.15s. Defensively tear down any that are somehow
  // still alive so they can NEVER cover the reveal's cards (matches
  // FibbageScene._clearEntryOverlays — same enterSequence mechanism, same risk).
  // Safe: stage/title/bg sit below 9000.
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
    this._cd = makeCountdown("survive_the_internet", { seconds: Number.isFinite(seconds) ? seconds : 12, size: 190 });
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

  onTV(d) {
    if (!d || !d.state) return;
    const track = PHASE_MUSIC[d.state];
    if (track) AudioManager.music(track);
    if (d.state === "answer") this._progress(d, "Escribe algo inocente sobre Pablo…", d.count, d.total);
    else if (d.state === "twist") this._progress(d, "Retorciendo las respuestas en internet…", d.count, d.total);
    else if (d.state === "showcase") this._showcase(d);
    else if (d.state === "vote") this._vote(d);
    else if (d.state === "reveal") this._reveal(d);
  }

  _progress(d, msg, count, total) {
    this._clear();
    const t = label(msg, { size: 44, fill: NEUTRAL.ink, weight: "800" });
    t.x = (DESIGN.w - t.width) / 2; t.y = 360; this.stage.addChild(t);
    const p = label(`${count || 0}/${total || 0}`, { size: 60, fill: T.b, font: T.display });
    p.x = (DESIGN.w - p.width) / 2; p.y = 440; this.stage.addChild(p);
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint("Tus palabras, sacadas de contexto. Que empiece la humillación.");
  }

  async _showcase(d) {
    this._clear();
    this._clearEntryOverlays();
    const mySeq = ++this._revealSeq;
    const alive = () => this._revealSeq === mySeq;
    const items = d.items || [];

    const header = fitHeading("PRIMERO, TODOS LOS ZASCAS", {
      font: T.display, size: 46, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 4,
    }, DESIGN.w - 160);
    header.pivot.set(header.width / 2, 0);
    header.x = DESIGN.w / 2; header.y = 112;
    this.stage.addChild(header);

    const layer = new Container();
    this.stage.addChild(layer);
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint("La votación se abre después de verlos todos.");

    const cw = 820, ch = 440;
    const cardX = (DESIGN.w - cw) / 2;
    const cardY = 360;

    for (let i = 0; i < items.length; i++) {
      if (!alive()) return;
      layer.removeChildren().forEach((c) => c.destroy({ children: true }));
      this._clearEntryOverlays();
      const it = items[i];

      const plate = new Container();
      plate.x = DESIGN.w / 2; plate.y = 210;
      plate.alpha = 0; plate.scale.set(0.88);
      layer.addChild(plate);
      const bg = stickerCard(760, 108, { fill: T.b, radius: 18, outlineW: 5 });
      bg.x = -380; bg.y = 0; plate.addChild(bg);
      const eyebrow = label(`CATEGORÍA ${i + 1}/${items.length}`, { size: 19, fill: NEUTRAL.cream2, weight: "800" });
      eyebrow.x = -340; eyebrow.y = 16; bg.addChild(eyebrow);
      const cat = fitHeading(it.category || it.templateName || "WEB FALSA", {
        font: T.display, size: 42, fill: NEUTRAL.cream,
      }, 670);
      cat.x = -340; cat.y = 42; bg.addChild(cat);
      const plat = label(it.platformLabel || it.templateName || "", { size: 17, fill: NEUTRAL.cream2, weight: "800" });
      if (plat.width > 670) plat.scale.set(670 / plat.width);
      plat.x = -340; plat.y = 84; bg.addChild(plat);

      AudioManager.cue(CUE.WHOOSH);
      await Tweens.to(plate, { alpha: 1 }, { duration: 0.18 }).then();
      await Tweens.to(plate.scale, { x: 1, y: 1 }, { duration: 0.32, ease: "back.out" }).then();
      await Tweens.delay(0.55).then();
      if (!alive()) return;

      const card = await this._fakeSite(it, cw, ch, { hideTwist: false });
      if (!alive()) return;
      card.x = cardX; card.y = cardY; card.alpha = 0; card.scale.set(0.94);
      layer.addChild(card);
      const stamp = fitHeading("ZASCA PUBLICADO", {
        font: T.display, size: 36, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 3,
      }, DESIGN.w - 240);
      stamp.pivot.set(stamp.width / 2, stamp.height / 2);
      stamp.x = DESIGN.w / 2; stamp.y = cardY - 32;
      stamp.alpha = 0; stamp.scale.set(1.35); stamp.rotation = -0.035;
      layer.addChild(stamp);
      await Tweens.to(card, { alpha: 1 }, { duration: 0.18 }).then();
      await Tweens.to(card.scale, { x: 1, y: 1 }, { duration: 0.28, ease: "back.out" }).then();
      Shake.add(SHAKE_TRAUMA_SMALL);
      AudioManager.cue(CUE.ZASCA);
      await Tweens.to(stamp, { alpha: 1 }, { duration: 0.14 }).then();
      await Tweens.to(stamp.scale, { x: 1, y: 1 }, { duration: 0.28, ease: "back.out(2)" }).then();
      await Tweens.delay(2.25).then();
      await Tweens.to(layer, { alpha: 0 }, { duration: 0.18 }).then();
      layer.alpha = 1;
    }

    if (!alive()) return;
    layer.removeChildren().forEach((c) => c.destroy({ children: true }));
    const next = fitHeading("AHORA SE ABRE LA VOTACIÓN", {
      font: T.display, size: 48, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 4,
    }, DESIGN.w - 180);
    next.pivot.set(next.width / 2, next.height / 2);
    next.x = DESIGN.w / 2; next.y = DESIGN.h / 2;
    next.alpha = 0; next.scale.set(0.86);
    layer.addChild(next);
    await Tweens.to(next, { alpha: 1 }, { duration: 0.2 }).then();
    await Tweens.to(next.scale, { x: 1, y: 1 }, { duration: 0.35, ease: "back.out" }).then();
  }

  async _vote(d) {
    this._clear();
    const items = d.items || [];
    const n = items.length;
    const title = fitHeading("AHORA SÍ: VOTA EL MEJOR ZASCA", {
      font: T.display, size: 38, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 3,
    }, DESIGN.w - 180);
    title.pivot.set(title.width / 2, 0); title.x = DESIGN.w / 2; title.y = 118;
    this.stage.addChild(title);
    // Show ALL items (up to a 9-player party) as compact cards in a grid that
    // always fits the screen — players vote on their phones (full text there),
    // the TV just shows every option. Grid columns scale with count: 1-2→that
    // many, 3-4→2 cols, 5-6→3, 7-9→3 (→3 rows). Card size derives from the grid
    // so it never overflows regardless of N.
    const cols = n <= 2 ? Math.max(1, n) : n <= 4 ? 2 : 3;
    const rows = Math.ceil(n / cols);
    const areaX = 60, areaTop = 185, areaW = DESIGN.w - 120, areaBot = DESIGN.h - 150;
    const gap = 28;
    const cw = (areaW - gap * (cols - 1)) / cols;
    const ch = Math.min(430, (areaBot - areaTop - gap * (rows - 1)) / rows);
    for (let i = 0; i < n; i++) {
      const col = i % cols, row = Math.floor(i / cols);
      const card = await this._voteCard(items[i], cw, ch);
      // center each row (last row may have fewer than `cols`)
      const inThisRow = Math.min(cols, n - row * cols);
      const rowW = inThisRow * cw + (inThisRow - 1) * gap;
      const rowOx = (DESIGN.w - rowW) / 2;
      card.x = rowOx + (i - row * cols) * (cw + gap);
      card.y = areaTop + row * (ch + gap);
      this.stage.addChild(card);
    }
    this._spawnCd(d.seconds);
    this._syncCd(d);
    this._hint("Vota la humillación más bestia desde el móvil.");
  }

  // A COMPACT vote card: platform chrome bar + the twist text (auto-fit), sized
  // to whatever the grid gives it. Distinct from _fakeSite's full detailed reveal
  // card — the vote screen needs many small legible cards, not 2 big ones.
  async _voteCard(item, w, h) {
    const c = new Container();
    const plat = PLAT[item.template] || PLAT.review;
    const card = stickerCard(w, h, { fill: NEUTRAL.paper, radius: 14, outlineW: 4 });
    c.addChild(card);
    const barH = Math.min(48, h * 0.18);
    const bar = new Graphics();
    bar.roundRect(0, 0, w, barH, 14).fill({ color: hex(plat.color) });
    bar.rect(0, barH - 14, w, 14).fill({ color: hex(plat.color) });
    card.addChild(bar);
    const site = label(item.category || plat.name, { size: Math.min(22, barH * 0.5), fill: NEUTRAL.cream, font: T.display });
    if (site.width > w - 32) site.scale.set((w - 32) / site.width);
    site.x = 16; site.y = (barH - site.height) / 2; card.addChild(site);
    // the twist text, auto-fit into the remaining card area
    const pad = 16;
    const twist = this._fitWrapped("“" + (item.twistText || "") + "”", {
      size: 28, minSize: 15, fill: NEUTRAL.ink, weight: "800",
      wrapW: w - pad * 2, maxH: h - barH - 48,
    });
    twist.x = pad; twist.y = barH + 12; card.addChild(twist);
    const attr = label("frase de " + (item.author || "Pablo"), { size: 16, fill: "#9a6a3a" });
    attr.x = pad; attr.y = h - attr.height - 12; card.addChild(attr);
    return c;
  }

  // Sequential reveal: rank low→high vote count (tension builds toward the
  // winner), stagger-reveal each item, then a distinct bigger Best Burn beat,
  // then a pity-bonus beat if applicable. Re-entrant guarded: a stale in-flight
  // sequence from a prior payload is cancelled if a newer one arrives (_revealSeq).
  async _reveal(d) {
    this._clear();
    this._clearEntryOverlays(); // ensure no leftover box-morph overlay covers the reveal cards
    const mySeq = ++this._revealSeq;
    const alive = () => this._revealSeq === mySeq;

    // Field is `voteCounts` (server payload, survive_the_internet.js:601), not
    // `voteCount` — the old single-item reveal silently read the wrong key (always
    // undefined) and only ever showed items[0]. Use the real field everywhere here.
    const items = (d.items || []).slice().sort((a, b) => (a.voteCounts || 0) - (b.voteCounts || 0));
    // `scores.bestBurn` (server: survive_the_internet.js:609) is set >0 on exactly
    // the winning item — a reliable id-free match (the client payload strips
    // twistAuthorId, so matching by author+twistText string equality would be
    // fragile if two items ever happened to share both).
    const bestId = d.bestBurn ? items.find((it) => (it.scores?.bestBurn || 0) > 0)?.id ?? null : null;

    const title = fitHeading(
      d.isFinalRound ? "LA PEOR HUMILLACIÓN — RONDA FINAL ×2" : "LA PEOR HUMILLACIÓN",
      { font: T.display, size: d.isFinalRound ? 48 : 56, fill: T.b, shadow: NEUTRAL.ink, shadowOffset: 4 },
      DESIGN.w - 160
    );
    title.pivot.set(title.width / 2, 0); title.x = DESIGN.w / 2; title.y = 72;
    this.stage.addChild(title);

    const cw = 760, ch = 390;
    const cardX = (DESIGN.w - cw) / 2, cardY = 305;
    const voteY = cardY + ch + 26;

    // Beat 1 — per-item TWO-SUB-BEAT stagger (fidelity fix: originally the twist
    // text was baked into the card from the moment it appeared, so "what they
    // actually said" and "what it got twisted into" landed simultaneously — no
    // suspense, no punchline timing). Now:
    //   1a. the ORIGINAL answer card pops in alone — the room reads it, holds.
    //   1b. the card SWAPS to the full twist card + a "¡ZASCA!" text stamp slams
    //       in + a bigger sting — the punchline landing as its own distinct beat.
    //   1c. the vote count ticks up.
    // Skipped items (none voted) still get the full beat so the room sees who
    // whiffed. Holds briefly between items so the room can read each one.
    for (let i = 0; i < items.length; i++) {
      if (!alive()) return; // a newer reveal payload superseded this sequence
      const it = items[i];
      this._clearRevealCard();
      // Re-sweep every iteration, not just once at reveal-start: enterSequence is a
      // TWO-PHASE chain (boxMorphReveal → surviveEnter's fake-browser-chrome), and if
      // the reveal lands between the two phases, phase 2 mounts its OWN overlay AFTER
      // the reveal-start sweep already ran — nothing else would ever clear it.
      this._clearEntryOverlays();

      // 1a — original answer only, pop in, hold for suspense.
      const origCard = await this._fakeSite(it, cw, ch, { hideTwist: true });
      if (!alive()) return;
      origCard.x = cardX; origCard.y = cardY; origCard.alpha = 0; origCard.scale.set(0.9);
      this.stage.addChild(origCard);
      this._revealCard = origCard;
      AudioManager.cue(CUE.WHOOSH);
      await Tweens.to(origCard, { alpha: 1 }, { duration: 0.2 }).then();
      await Tweens.to(origCard.scale, { x: 1, y: 1 }, { duration: 0.3, ease: "back.out" }).then();
      await Tweens.delay(1.25).then(); // suspense hold — room reads the innocent original
      if (!alive()) return;

      // 1b — swap to the full twist card + "¡ZASCA!" punchline stamp. A bigger
      // beat than the old single REVEAL_STING: card punch-scale + stamp slam +
      // trauma, so the twist genuinely LANDS rather than just fading in.
      this._clearRevealCard();
      this._clearEntryOverlays(); // same re-sweep as 1a — see the comment above the loop
      const twistCard = await this._fakeSite(it, cw, ch, { hideTwist: false });
      if (!alive()) return;
      twistCard.x = cardX; twistCard.y = cardY;
      twistCard.alpha = 0; twistCard.scale.set(0.96);
      this.stage.addChild(twistCard);
      this._revealCard = twistCard;
      await Tweens.to(twistCard, { alpha: 1 }, { duration: 0.18 }).then();
      await Tweens.to(twistCard.scale, { x: 1, y: 1 }, { duration: 0.28, ease: "back.out" }).then();
      await this._headlineZascaBeat({ cardY, ch, alive });
      if (!alive()) return;

      await this._showVoters(it, { y: cardY - 35, maxW: cw + 120, alive });
      if (!alive()) return;

      // 1c — vote count ticks up.
      const voteTxt = label("0 votos", { size: 40, fill: NEUTRAL.ink, font: T.display });
      voteTxt.x = (DESIGN.w - voteTxt.width) / 2; voteTxt.y = voteY;
      this.stage.addChild(voteTxt);
      this._revealVoteTxt = voteTxt;
      const count = it.voteCounts || 0;
      const twistPts = it.scores?.twist || 0;
      if (count > 0) {
        await countUp(voteTxt, 0, count).then();
        voteTxt.text = `${count} voto${count === 1 ? "" : "s"} · +${twistPts} para ${it.author || "?"}`;
        voteTxt.x = (DESIGN.w - voteTxt.width) / 2;
        this.ctx.particles?.burst(DESIGN.w / 2, cardY + ch / 2, 18, T.a);
      } else {
        voteTxt.text = "0 votos";
      }
      await Tweens.delay(Math.max(REVEAL_HOLD_SEC, 1.5)).then();
    }
    if (!alive()) return;
    this._clearRevealCard();
    this.stage.removeChildren().forEach((c) => c.destroy({ children: true }));
    this._revealCard = null;
    this._revealVoteTxt = null;
    this._revealActors = [];
    this._clearEntryOverlays(); // same re-sweep as 1a/1b — see the comment above the per-item loop

    // Beat 2 — Best Burn: a separate, bigger treatment (crown beat: confetti +
    // win fanfare + big trauma), distinct from the per-item ticks above.
    if (d.bestBurn) {
      const burnTitle = heading(
        d.isFinalRound ? "¡EL MEJOR ZASCA DE LA RONDA FINAL!" : "¡EL MEJOR ZASCA!",
        { font: T.display, size: 52, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 5 }
      );
      burnTitle.pivot.set(burnTitle.width / 2, 0); burnTitle.x = DESIGN.w / 2; burnTitle.y = 100;
      burnTitle.scale.set(0.8); burnTitle.alpha = 0;
      this.stage.addChild(burnTitle);

      const bestItem = items.find((it) => it.id === bestId) || items[items.length - 1];
      const card = bestItem ? await this._fakeSite(bestItem, 880, 500) : null;
      if (!alive()) return;
      if (card) {
        card.x = (DESIGN.w - 880) / 2; card.y = 190; card.alpha = 0;
        this.stage.addChild(card);
      }
      await Tweens.to(burnTitle, { alpha: 1 }, { duration: 0.2 }).then();
      await Tweens.to(burnTitle.scale, { x: 1, y: 1 }, { duration: 0.4, ease: "back.out(2)" }).then();
      if (card) await Tweens.to(card, { alpha: 1 }, { duration: 0.3 }).then();

      crown({ x: DESIGN.w / 2, y: 300, particles: this.ctx.particles, accent: T.a }); // applies its own big trauma + WIN_FANFARE
      // Final Round's Best Burn gets a SECOND, bigger fanfare layered on top — distinct
      // from the regular WIN_FANFARE crown() already fired, matching the raised stakes.
      if (d.isFinalRound) AudioManager.cue(CUE.DOUBLE_WIN_FANFARE);
      const burnPts = bestItem?.scores?.bestBurn || 0;
      const burnBy = label(`${d.bestBurn.author || "?"} — ${d.bestBurn.votes || 0} votos · +${burnPts}`, {
        size: 38, fill: NEUTRAL.ink, font: T.display,
      });
      burnBy.x = (DESIGN.w - burnBy.width) / 2; burnBy.y = DESIGN.h - 96;
      this.stage.addChild(burnBy);
      await Tweens.delay(Math.max(REVEAL_HOLD_SEC, 2)).then();
      if (!alive()) return;
    }

    // Beat 3 — pity bonus: a smaller follow-up beat naming whoever's ORIGINAL
    // words got buried by the Best Burn (if a human, not Gene). Clears the stage
    // by hand (NOT this._clear(), which bumps _revealSeq and would invalidate
    // this very sequence and abort the beat it's guarding).
    const buriedItem = items.find((it) => it.id === bestId);
    if (buriedItem && buriedItem.originalAuthorId !== "GENE" && buriedItem.scores?.pity > 0) {
      this.stage.removeChildren().forEach((c) => c.destroy());
      this._clearEntryOverlays(); // same re-sweep as 1a/1b/Beat2 — see the comment above the per-item loop
      const pityTitle = heading("PUNTOS DE PENA", { font: T.display, size: 44, fill: T.c, shadow: NEUTRAL.ink, shadowOffset: 4 });
      pityTitle.pivot.set(pityTitle.width / 2, 0); pityTitle.x = DESIGN.w / 2; pityTitle.y = 420; pityTitle.alpha = 0;
      this.stage.addChild(pityTitle);
      const pityPts = buriedItem.scores.pity;
      const pityName = label(`${buriedItem.author || "?"} · +${pityPts}`, { size: 56, fill: NEUTRAL.ink, font: T.display });
      pityName.x = (DESIGN.w - pityName.width) / 2; pityName.y = 500; pityName.alpha = 0;
      this.stage.addChild(pityName);
      await Tweens.to(pityTitle, { alpha: 1 }, { duration: 0.3 }).then();
      await Tweens.to(pityName, { alpha: 1 }, { duration: 0.3 }).then();
      AudioManager.cue(CUE.CROWD_OOH);
      await Tweens.delay(REVEAL_HOLD_SEC).then();
      if (!alive()) return;
    }

    this._hint("");
  }

  async _headlineZascaBeat({ cardY, ch, alive }) {
    const show = new Container();
    show.x = DESIGN.w / 2;
    show.y = cardY - 86;
    show.alpha = 1;
    this.stage.addChild(show);
    this._revealZasca = show;

    const title = fitHeading("ZASCA PUBLICADO", {
      font: T.display, size: 42, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 4,
    }, DESIGN.w - 280);
    title.pivot.set(title.width / 2, title.height / 2);
    title.y = 0; title.alpha = 0; title.scale.set(0.82);
    show.addChild(title);

    const zasca = label("¡ZASCA!", { size: 78, fill: T.b, font: T.display });
    zasca.pivot.set(zasca.width / 2, zasca.height / 2);
    zasca.y = 76; zasca.rotation = -0.08; zasca.scale.set(1.8); zasca.alpha = 0;
    show.addChild(zasca);

    await Tweens.to(title, { alpha: 1 }, { duration: 0.2 }).then();
    await Tweens.to(title.scale, { x: 1, y: 1 }, { duration: 0.35, ease: "back.out(2)" }).then();
    await Tweens.delay(0.18).then();
    if (!alive()) return;

    Shake.add(SHAKE_TRAUMA_SMALL);
    AudioManager.cue(CUE.ZASCA);
    this.ctx.particles?.burst(DESIGN.w / 2, cardY + ch / 2, 30, T.b);
    await Tweens.to(zasca, { alpha: 1 }, { duration: 0.16 }).then();
    await Tweens.to(zasca.scale, { x: 1, y: 1 }, { duration: 0.45, ease: "back.out(2)" }).then();
    await Tweens.delay(0.65).then();
    await Tweens.to(show, { alpha: 0 }, { duration: 0.28 }).then();
    if (this._revealZasca === show) {
      show.destroy({ children: true });
      this._revealZasca = null;
    }
  }

  async _showVoters(item, { y, maxW, alive }) {
    const voters = Array.isArray(item.voters) ? item.voters : [];
    const strip = new Container();
    this.stage.addChild(strip);
    this._revealVoterStrip = strip;
    this._revealActors = [];

    const preamble = fitHeading(
      voters.length ? "A VER QUIÉN HA VOTADO..." : "A VER QUÉ PASA...",
      { font: T.display, size: 30, fill: NEUTRAL.ink, shadow: T.a, shadowOffset: 3 },
      maxW
    );
    preamble.pivot.set(preamble.width / 2, preamble.height / 2);
    preamble.x = DESIGN.w / 2; preamble.y = y - 74; preamble.alpha = 0;
    strip.addChild(preamble);
    await Tweens.to(preamble, { alpha: 1 }, { duration: 0.2 }).then();
    await Tweens.delay(0.25).then();
    if (!alive()) return;

    if (!voters.length) {
      const none = fitHeading("NADIE HA PICADO", { font: T.display, size: 36, fill: T.b }, maxW);
      none.pivot.set(none.width / 2, none.height / 2);
      none.x = DESIGN.w / 2; none.y = y; none.alpha = 0; none.scale.set(0.86);
      strip.addChild(none);
      await Tweens.to(none, { alpha: 1 }, { duration: 0.18 }).then();
      await Tweens.to(none.scale, { x: 1, y: 1 }, { duration: 0.3, ease: "back.out" }).then();
      await Tweens.delay(0.65).then();
      return;
    }
    await Tweens.to(preamble, { alpha: 0 }, { duration: 0.16 }).then();
    if (!alive()) return;

    const scale = voters.length >= 8 ? 0.34 : voters.length >= 6 ? 0.38 : 0.42;
    const spacing = Math.min(104, Math.max(76, maxW / Math.max(1, voters.length)));
    const startX = DESIGN.w / 2 - ((voters.length - 1) * spacing) / 2;
    for (let i = 0; i < voters.length; i++) {
      if (!alive()) return;
      const slot = new Container();
      slot.x = startX + i * spacing;
      slot.y = y;
      slot.alpha = 0;
      slot.scale.set(scale * 0.65);
      const actor = new PlayerCharacter(this._revealPlayer(voters[i]), this.key);
      slot.addChild(actor);
      strip.addChild(slot);
      this._revealActors.push(actor);
      AudioManager.cue(CUE.VOTE_TICK);
      Tweens.to(slot, { alpha: 1 }, { duration: 0.16 });
      await Tweens.to(slot.scale, { x: scale, y: scale }, { duration: 0.32, ease: "back.out" }).then();
      await Tweens.delay(0.16).then();
    }
    await Tweens.delay(0.5).then();
  }

  _revealPlayer(voter) {
    return {
      id: voter?.id || "?",
      name: voter?.name || "?",
      color: voter?.color || "#888888",
      connected: true,
      isPablo: !!voter?.isPablo,
      character: voter?.character || null,
      characterName: voter?.characterName || null,
      sprite: voter?.sprite || null,
      sheet: voter?.sheet || null,
      tint: voter?.tint || null,
    };
  }

  _clearRevealCard() {
    if (this._revealCard) { this._revealCard.destroy(); this._revealCard = null; }
    if (this._revealVoteTxt) { this._revealVoteTxt.destroy(); this._revealVoteTxt = null; }
    if (this._revealZasca) { this._revealZasca.destroy({ children: true }); this._revealZasca = null; }
    if (this._revealVoterStrip) { this._revealVoterStrip.destroy({ children: true }); this._revealVoterStrip = null; }
    this._revealActors = [];
  }

  // A wrapped body-text label whose FONT SIZE shrinks until it fits within
  // maxH (so a long twist/original never overflows its card). Wraps at wrapW.
  _fitWrapped(text, { size = 34, minSize = 20, fill = NEUTRAL.ink, weight = "800", wrapW, maxH, font }) {
    let s = size;
    let t = label(text, { size: s, fill, weight, font });
    t.style.wordWrap = true; t.style.wordWrapWidth = wrapW;
    while (maxH && t.height > maxH && s > minSize) {
      s -= 2;
      t.destroy();
      t = label(text, { size: s, fill, weight, font });
      t.style.wordWrap = true; t.style.wordWrapWidth = wrapW;
    }
    return t;
  }

  // Build a fake-website card for a twisted item — DISTINCT per template so a
  // newspaper looks like a newspaper, a review like a 1-star review, etc. (like
  // the real Jackbox game; the bank's render_fields describe each — the flavor
  // bits are baked in per-template here rather than plumbed through the socket).
  //
  // `hideTwist` (beat 1 of the reveal) shows ONLY the innocent original in the
  // template's "quoted line" slot, no twist yet — the suspense beat. When false,
  // the twist fills the template's headline/caption slot and the original sits in
  // its quoted slot. Every long text is wrapped + auto-shrunk to fit the card
  // (no text-over-text, no overflow off the card bottom).
  async _fakeSite(item, w, h, { hideTwist = false } = {}) {
    const c = new Container();
    const plat = PLAT[item.template] || PLAT.review;
    const card = stickerCard(w, h, { fill: NEUTRAL.paper, radius: 18, outlineW: 5 });
    c.addChild(card);
    // browser chrome bar (common to every template — the "fake website" frame)
    const bar = new Graphics();
    bar.roundRect(0, 0, w, 58, 18).fill({ color: hex(plat.color) });
    bar.rect(0, 36, w, 22).fill({ color: hex(plat.color) });
    card.addChild(bar);
    bar.circle(26, 29, 8).fill({ color: hex(NEUTRAL.paper), alpha: 0.85 });
    bar.circle(50, 29, 8).fill({ color: hex(NEUTRAL.paper), alpha: 0.55 });
    const site = label(plat.name, { size: 24, fill: NEUTRAL.cream, font: T.display });
    site.x = 76; site.y = 16; card.addChild(site);

    const body = new Container(); body.x = 34; body.y = 78; card.addChild(body);
    const bw = w - 68; // inner content width
    const bh = h - 78 - 20; // inner content height (below chrome, above bottom margin)
    const orig = item.originalAnswer || "";
    const twist = item.twistText || "";
    const who = item.author || "Pablo";

    const R = {
      review: () => this._tplReview(body, { bw, bh, orig, twist, who, hideTwist }),
      news: () => this._tplNews(body, { bw, bh, orig, twist, who, hideTwist }),
      checkin: () => this._tplCheckin(body, { bw, bh, orig, twist, who, hideTwist }),
      crowdfunding: () => this._tplCrowdfund(body, { bw, bh, orig, twist, who, hideTwist }),
      photo: () => this._tplPhoto(body, { bw, bh, orig, twist, who, hideTwist, photo: item.photo }),
    };
    await (R[item.template] || R.review)();
    c.body = body;
    return c;
  }

  // ── 1-STAR REVIEW: big red stars, headline=twist, quoted original, reviewer ──
  _tplReview(body, { bw, bh, orig, twist, who, hideTwist }) {
    const stars = label("★★★★★", { size: 40, fill: "#d94a4a", font: T.display });
    // grey out 4 of 5 by overlaying — simpler: show "★☆☆☆☆" style via two labels
    stars.destroy();
    const filled = label("★", { size: 40, fill: "#e0a52e", font: T.display });
    filled.x = 0; filled.y = 0; body.addChild(filled);
    const empty = label("☆☆☆☆", { size: 40, fill: "#c9b79a", font: T.display });
    empty.x = filled.width + 4; empty.y = 0; body.addChild(empty);
    const oneOf = label("1 de 5 · Compra verificada", { size: 20, fill: "#9a6a3a" });
    oneOf.x = 0; oneOf.y = 54; body.addChild(oneOf);
    // headline = the twist (or, in beat 1, a placeholder waiting)
    const headY = 90;
    if (!hideTwist) {
      const head = this._fitWrapped("“" + twist + "”", { size: 34, fill: NEUTRAL.ink, weight: "800", wrapW: bw, maxH: bh * 0.42 });
      head.y = headY; body.addChild(head);
      var afterHead = headY + head.height + 16;
    } else {
      var afterHead = headY;
    }
    // the quoted original — what they "really said", shown as the review's quote block
    const quoteLabel = label(hideTwist ? "Lo que de verdad dijo " + who + ":" : "Lo que prometían:", { size: 20, fill: "#9a6a3a" });
    quoteLabel.y = afterHead; body.addChild(quoteLabel);
    const quote = this._fitWrapped("“" + orig + "”", { size: hideTwist ? 32 : 24, fill: hideTwist ? NEUTRAL.ink : "#b08a5a", weight: "800", wrapW: bw, maxH: bh * 0.35 });
    quote.y = afterHead + quoteLabel.height + 8; body.addChild(quote);
    const rev = label("— " + who + "_galiza_82 · 147 personas lo encontraron útil", { size: 18, fill: "#9a6a3a" });
    rev.y = Math.min(quote.y + quote.height + 14, bh - 24); body.addChild(rev);
  }

  // ── NEWSPAPER: kicker, big headline=twist, pull-quote original, byline ──
  _tplNews(body, { bw, bh, orig, twist, who, hideTwist }) {
    const kicker = label("ÚLTIMA HORA · SUCESOS", { size: 22, fill: "#c2476b", weight: "800", font: T.display });
    kicker.y = 0; body.addChild(kicker);
    const rule = new Graphics(); rule.rect(0, 34, bw, 3).fill({ color: hex("#c2476b") }); body.addChild(rule);
    const headY = 46;
    if (!hideTwist) {
      const head = this._fitWrapped(twist.toUpperCase(), { size: 40, fill: NEUTRAL.ink, weight: "800", wrapW: bw, maxH: bh * 0.45 });
      head.y = headY; body.addChild(head);
      var afterHead = headY + head.height + 14;
    } else {
      const wait = label("(el titular está a punto de publicarse…)", { size: 26, fill: "#9a6a3a", weight: "800" });
      wait.y = headY; body.addChild(wait);
      var afterHead = headY + wait.height + 14;
    }
    const ql = label(hideTwist ? "Declaró de verdad:" : "Declaró:", { size: 20, fill: "#9a6a3a" });
    ql.y = afterHead; body.addChild(ql);
    const pull = this._fitWrapped("«" + orig + "»", { size: hideTwist ? 30 : 24, fill: hideTwist ? NEUTRAL.ink : "#7a5a3a", weight: "800", wrapW: bw, maxH: bh * 0.3 });
    pull.y = afterHead + ql.height + 6; body.addChild(pull);
    const byline = label("declaró " + who + " · Redacción · hace 4 minutos", { size: 18, fill: "#9a6a3a" });
    byline.y = Math.min(pull.y + pull.height + 14, bh - 22); body.addChild(byline);
  }

  // ── CHECK-IN: user, activity=original, 📍location=twist, reactions, comment ──
  _tplCheckin(body, { bw, bh, orig, twist, who, hideTwist }) {
    const u = label(who + " está EN VIVO", { size: 26, fill: NEUTRAL.ink, weight: "800", font: T.display });
    u.y = 0; body.addChild(u);
    const act = label("Haciendo:", { size: 20, fill: "#9a6a3a" });
    act.y = 44; body.addChild(act);
    const activity = this._fitWrapped("“" + orig + "”", { size: hideTwist ? 32 : 26, fill: hideTwist ? NEUTRAL.ink : "#b08a5a", weight: "800", wrapW: bw, maxH: bh * 0.32 });
    activity.y = 70; body.addChild(activity);
    let y = activity.y + activity.height + 18;
    if (!hideTwist) {
      const locLabel = label("📍 Ubicación:", { size: 20, fill: "#3f6db0", weight: "800" });
      locLabel.y = y; body.addChild(locLabel);
      const loc = this._fitWrapped(twist, { size: 30, fill: "#3f6db0", weight: "800", wrapW: bw, maxH: bh * 0.3 });
      loc.y = y + locLabel.height + 6; body.addChild(loc);
      y = loc.y + loc.height + 12;
    }
    const react = label("😬 31 · 💀 19 · 🤡 12", { size: 22, fill: "#9a6a3a" });
    react.y = Math.min(y, bh - 46); body.addChild(react);
    const cmt = label(hideTwist ? "" : "un amigo: tío, vete a casa", { size: 18, fill: "#9a6a3a" });
    cmt.y = Math.min(react.y + react.height + 8, bh - 22); body.addChild(cmt);
  }

  // ── CROWDFUNDING: title=twist, goal=original, progress bar, backers ──
  _tplCrowdfund(body, { bw, bh, orig, twist, who, hideTwist }) {
    if (!hideTwist) {
      const title = this._fitWrapped(twist, { size: 34, fill: NEUTRAL.ink, weight: "800", wrapW: bw, maxH: bh * 0.34 });
      title.y = 0; body.addChild(title);
      var y = title.height + 16;
    } else {
      const w2 = label("Campaña de micromecenazgo de " + who, { size: 28, fill: NEUTRAL.ink, weight: "800" });
      w2.style.wordWrap = true; w2.style.wordWrapWidth = bw; w2.y = 0; body.addChild(w2);
      var y = w2.height + 16;
    }
    const goalLabel = label(hideTwist ? "Para qué pide el dinero de verdad:" : "Meta de la campaña:", { size: 20, fill: "#9a6a3a" });
    goalLabel.y = y; body.addChild(goalLabel);
    const goal = this._fitWrapped(orig, { size: hideTwist ? 30 : 24, fill: hideTwist ? NEUTRAL.ink : "#7a5a3a", weight: "800", wrapW: bw, maxH: bh * 0.3 });
    goal.y = y + goalLabel.height + 6; body.addChild(goal);
    y = goal.y + goal.height + 18;
    // progress bar: 4€ of 8000€ → basically empty
    const barW = bw, barH = 22;
    const track = new Graphics(); track.roundRect(0, y, barW, barH, 11).fill({ color: hex("#e6ddc9") }).stroke({ color: hex(NEUTRAL.ink), width: 2 });
    body.addChild(track);
    const fill = new Graphics(); fill.roundRect(0, y, Math.max(10, barW * 0.02), barH, 11).fill({ color: hex("#3aa0c4") });
    body.addChild(fill);
    const raised = label("Recaudado: 4 € de 8.000 € · 2 mecenas (uno es su madre) · 🔥 quedan 2 días", { size: 17, fill: "#9a6a3a" });
    raised.style.wordWrap = true; raised.style.wordWrapWidth = bw;
    raised.y = Math.min(y + barH + 10, bh - 40); body.addChild(raised);
  }

  // ── PHOTO POST: image, caption=original, "lo que se ve"=twist, likes ──
  async _tplPhoto(body, { bw, bh, orig, twist, who, hideTwist, photo }) {
    let imgBottom = 0;
    if (photo) {
      const tex = await Assets.load(`/assets/survive_memes/${photo}`).catch(() => null);
      if (tex) {
        const sp = new Sprite(tex);
        const maxW = bw, maxH = bh * (hideTwist ? 0.5 : 0.42);
        const sc = Math.min(maxW / tex.width, maxH / tex.height);
        sp.width = tex.width * sc; sp.height = tex.height * sc;
        sp.x = (bw - sp.width) / 2; sp.y = 0; body.addChild(sp);
        imgBottom = sp.height;
      }
    }
    const likes = label("❤️ 3 me gusta · @" + who + "_oficial", { size: 18, fill: "#9a6a3a" });
    likes.y = imgBottom + 8; body.addChild(likes);
    let y = imgBottom + 8 + likes.height + 12;
    const capLbl = label("Pie de foto:", { size: 20, fill: "#9a6a3a" });
    capLbl.y = y; body.addChild(capLbl);
    const cap = this._fitWrapped("“" + orig + "”", { size: 26, fill: hideTwist ? NEUTRAL.ink : "#b08a5a", weight: "800", wrapW: bw, maxH: bh * 0.22 });
    cap.y = y + capLbl.height + 6; body.addChild(cap);
    y = cap.y + cap.height + 12;
    if (!hideTwist) {
      const realLbl = label("Lo que se ve en realidad:", { size: 20, fill: "#c2476b", weight: "800" });
      realLbl.y = Math.min(y, bh - 60); body.addChild(realLbl);
      const real = this._fitWrapped(twist, { size: 28, fill: "#c2476b", weight: "800", wrapW: bw, maxH: bh * 0.22 });
      real.y = Math.min(realLbl.y + realLbl.height + 6, bh - 34); body.addChild(real);
    }
  }

  _hint(text) {
    if (this._hintTxt) { this._hintTxt.destroy(); this._hintTxt = null; }
    if (!text) return;
    this._hintTxt = label(text, { size: 28, fill: NEUTRAL.ink, weight: "800" });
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
    this.title.scale.set(1 + Math.sin(this._t * 1.4) * 0.012);
    this._cd?.update(dt);
    for (const actor of this._revealActors || []) actor.update?.(dt);
  }
}
