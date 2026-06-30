// CeremonyScene — the end-of-night finale: "MEJOR COUSO DE LA NOCHE". Crowns the
// best Couso on a 3-step podium, plays a per-character WINNER VIDEO (with a graceful
// sprite+crown+confetti fallback), speaks the winner's one-liner, then holds until the
// host advances (HOST.NEXT). (Phase 3)
//
// ENGINE RULE (hard): EVERY animation goes through the custom Tweens engine
// (Tweens.to / Tweens.delay) — NEVER requestAnimationFrame / setTimeout (a backgrounded
// tab throttles rAF and freezes it). EVERY tween/delay is this.track(...)'d so the
// Scene's exit() kills it — an untracked tween leaks past teardown and throws on a dead
// displayObject. Easing keys are lowercase dotted strings ("back.out", "bounce.out", …).
//
// Payload (S2C.TV {scene:"ceremony", data}):
//   { standings: [{ id, name, character, score, isPablo, color, tie }], winnerId }
// Read in BOTH enter(data) AND onTV(data) — the onSettled replay path (after the black
// wipe-in) delivers via onTV, so neither alone is enough. A _renderedKey guard makes the
// build idempotent: the same payload never double-builds; a genuinely new one rebuilds clean.

import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { fitHeading, heading, label, stickerCard } from "../core/ui.js";
import { Tweens } from "../core/tween.js";
import { PlayerCharacter } from "../core/PlayerCharacter.js";
import { characterById } from "../../shared/characters.js";
import { showSpeechBubble } from "../core/SpeechBubble.js";
import { AudioManager } from "../audio/AudioManager.js";
import { HOST, CUE } from "../../shared/protocol.js";

const T = theme("lobby");

// Podium plinth tints (1st gold, 2nd silver, 3rd bronze) + heights (1st tallest).
const PLINTH = [
  { tint: "#f2c14e", h: 300 }, // gold   — rank 1 (center)
  { tint: "#cfd2da", h: 230 }, // silver — rank 2 (left)
  { tint: "#cd8a4b", h: 180 }, // bronze — rank 3 (right)
];
const PLINTH_W = 300;       // each plinth block width
const PLINTH_GAP = 26;      // gap between plinths
const PODIUM_Y = 760;       // y of the plinth TOPS' baseline (cards sit on top, feet here)
const WINNER_SCALE = 1.9;   // hero scale for the #1 card
const GOLD = ["#f2c14e", "#ffd97a", "#e2654e", "#fff0c2"]; // confetti palette

export class CeremonyScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "ceremony";
    this._t = 0;
    this._renderedKey = null; // payload signature already built (idempotency guard)
    this._video = null;       // HTMLVideoElement (winner clip) — cleaned up in exit()
    this._videoSprite = null; // its Pixi sprite
    this._winnerCard = null;  // the #1 PlayerCharacter (bob loop driven in update)
    this._cards = [];         // every PlayerCharacter on screen (for per-frame update)
    this._awardsPanel = null; // the night-awards container (flanking the podium)

    // dark dramatic bg + faint accent dots (matches the other scenes' grammar).
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    for (let i = 0; i < 44; i++) {
      const x = (i * 137.5) % DESIGN.w, y = ((i * 89) % (DESIGN.h - 80)) + 40, r = 6 + (i % 3) * 6;
      g.circle(x, y, r).fill({ color: hex([T.a, T.b, T.c][i % 3]), alpha: 0.08 });
    }
    this.root.addChild(g);

    // layered containers (back→front): podium plinths, cards, the winner-video hero, fx/title.
    this.podiumLayer = new Container(); this.root.addChild(this.podiumLayer);
    this.cardLayer = new Container(); this.root.addChild(this.cardLayer);
    this.heroLayer = new Container(); this.heroLayer.zIndex = 50; this.root.addChild(this.heroLayer);
    this.fxLayer = new Container(); this.fxLayer.zIndex = 100; this.root.addChild(this.fxLayer);
  }

  // BOTH paths read the payload. enter() covers the immediate handoff; onTV() covers the
  // onSettled replay after the black wipe-in (GAME_SCENES excludes us, so we DO get it).
  async enter(data) {
    // P4: the credits/ceremony bed is the "Couso Show" lobby song (the warm lo-fi theme),
    // per the D1 music decision — not the old procedural "portal" bed. voice() ducks it
    // under the winner's one-liner; the winner video has its own audio over the top.
    AudioManager.music("lobby");
    this._render(data);
  }

  onTV(data) { this._render(data); }

  // ── BUILD (idempotent) ───────────────────────────────────────────────────────
  _render(data) {
    if (!data || !Array.isArray(data.standings)) return;
    // signature so the same payload never double-builds, but a new one rebuilds cleanly.
    const key = JSON.stringify({
      s: data.standings.map((p) => [p.id, p.score]), w: data.winnerId,
      a: Array.isArray(data.awards) ? data.awards.map((x) => x && x.key) : null,
    });
    if (key === this._renderedKey) return;
    this._renderedKey = key;

    // clean any prior build (re-render with a different payload) before drawing fresh.
    this._teardownVisual();

    const standings = data.standings;
    const winnerId = data.winnerId || null;
    // shape a standings row into the roster-player shape PlayerCharacter expects, deriving
    // the persona `sprite` from the character id (the card needs sprite to draw the art).
    const shape = (p) => {
      const persona = p.character ? characterById(p.character) : null;
      return {
        id: p.id, name: p.name, character: p.character || null,
        sprite: persona ? persona.sprite : null,
        color: p.color || (persona && persona.color) || "#888888",
        isPablo: !!p.isPablo, connected: true,
      };
    };

    // 1) TITLE — wipe-in (~0.4s). fitHeading keeps it within DESIGN.w.
    this._title = fitHeading("MEJOR COUSO DE LA NOCHE",
      { font: "Lilita One", size: 96, fill: T.a, shadow: T.b, shadowOffset: 6 }, DESIGN.w - 160, 44);
    this._title.pivot.set(this._title.width / 2, 0);
    this._title.x = DESIGN.w / 2; this._title.y = 56;
    this._title.alpha = 0; this._title.scale.set(0.8);
    this.fxLayer.addChild(this._title);
    this.track(Tweens.to(this._title, { alpha: 1 }, { duration: 0.4 }));
    this.track(Tweens.to(this._title.scale, { x: 1, y: 1 }, { duration: 0.4, ease: "back.out" }));

    // empty-room guard: nothing to crown. Show a gentle note and still hold for the host.
    if (!standings.length) {
      const note = label("Sin jugadores esta noche…", { size: 44, fill: NEUTRAL.cream2 });
      note.anchor?.set?.(0.5);
      note.x = DESIGN.w / 2; note.y = DESIGN.h / 2;
      this.fxLayer.addChild(note);
      this._addHostHint();
      this._armSafetyFallback();
      return;
    }

    const top3 = standings.slice(0, 3).map(shape);
    const rest = standings.slice(3, 9).map(shape); // 4th..9th → compact strip (≤6 fits 1920)
    const winner = standings.find((p) => p.id === winnerId) || standings[0];

    // 2) PODIUM rise — 3rd→2nd→1st, staggered. Plinth order on screen: [2nd, 1st, 3rd]
    //    (center is tallest). We map rank→x so the winner sits center-stage.
    const totalW = PLINTH_W * 3 + PLINTH_GAP * 2;
    const leftX = (DESIGN.w - totalW) / 2;
    // screen slots left→right: rank2, rank1, rank3
    const slotX = [leftX + PLINTH_W / 2, leftX + PLINTH_W + PLINTH_GAP + PLINTH_W / 2, leftX + (PLINTH_W + PLINTH_GAP) * 2 + PLINTH_W / 2];
    const rankToSlot = { 0: 1, 1: 0, 2: 2 }; // rank index → screen slot index

    // reveal order = 3rd, then 2nd, then 1st (dramatic build to the winner).
    const revealOrder = [2, 1, 0].filter((r) => r < top3.length);
    revealOrder.forEach((rank, i) => {
      const cx = slotX[rankToSlot[rank]];
      const plinth = PLINTH[rank];
      const delay = 0.45 + i * 0.25; // staggered after the title wipe
      const isWinner = top3[rank].id === winner.id;

      // plinth block — rounded Graphics, rises from below with a back.out overshoot.
      const block = this._plinth(plinth, rank);
      block.x = cx; block.y = PODIUM_Y + plinth.h; // start sunk below its resting baseline
      this.podiumLayer.addChild(block);
      this.track(Tweens.to(block, { y: PODIUM_Y }, { duration: 0.45, delay, ease: "back.out" }));

      // the player card sits on the plinth top. PlayerCharacter has feet at y=0.
      const card = new PlayerCharacter(top3[rank]);
      card.x = cx; card.y = PODIUM_Y - plinth.h; // feet on the plinth top edge
      card.alpha = 0;
      this.cardLayer.addChild(card);
      this._cards.push(card);
      this.track(Tweens.to(card, { alpha: 1 }, { duration: 0.3, delay: delay + 0.1 }));

      if (isWinner) {
        this._winnerCard = card;
        this._winnerHomeY = card.y;
        // hand the winner reveal to its own beat AFTER the podium settles. Track the
        // DELAY tween itself (it has .kill()) so exit() truly cancels it — .then() returns
        // an un-killable Promise, so tracking that alone wouldn't stop the underlying timer.
        this.track(Tweens.delay(delay + 0.55)).then(() => this._revealWinner(winner));
      } else {
        // a small pop for the non-winners as they land.
        this.track(Tweens.to(card.scale, { x: 1.04, y: 1.04 }, { duration: 0.3, delay: delay + 0.2, ease: "back.out" }));
      }
    });

    // 5) COMPACT STRIP — 4th+ as mini name-pills below the podium (fits DESIGN.w).
    if (rest.length) this._buildStrip(standings.slice(3, 9));

    // 5b) NIGHT AWARDS — the funny "premios" flanking the podium (all-at-once reveal).
    this._renderAwards(data.awards || []);

    // 6) host hint + the single generous SAFETY fallback (the host's N is the real exit).
    this._addHostHint();
    this._armSafetyFallback();
  }

  // ── WINNER REVEAL (the hero moment) ───────────────────────────────────────────
  // Reached via a tracked delay's .then(); a killed delay still resolves its promise, so
  // we re-check liveness here (root + card) before touching any displayObject.
  _revealWinner(winnerRow) {
    if (this.root.destroyed) return;
    const card = this._winnerCard;
    if (!card || card.destroyed) return;

    // FORCE a crown on the winner regardless of isPablo (PlayerCharacter only auto-crowns
    // the VIP; the night's champion always wears one here).
    this._crownWinner(card);

    // scale up ~1.9× with an elastic pop, then a gentle perpetual bob (driven in update()).
    this.track(Tweens.to(card.scale, { x: WINNER_SCALE, y: WINNER_SCALE }, { duration: 0.6, ease: "elastic.out" }));
    // celebrate STILL on the AVATAR (PlayerCharacter has no setAnim; the avatar `_dino`
    // — a CousoSprite/DinoSprite — does). Guard: a placeholder may not be animatable.
    card._dino?.setAnim?.("kick"); // the MOTION is the scale tween above + the bob loop
    this._bob = true;

    // GOLD confetti from the winner's chest height.
    const burstY = (this._winnerHomeY ?? card.y) - 130;
    if (this.ctx?.particles?.burst) this.ctx.particles.burst(card.x, burstY, 90, GOLD);
    AudioManager.cue(CUE.WIN_FANFARE);

    // 3c) WINNER VIDEO hook — try the per-character clip; fall back to the sprite reveal.
    this._tryWinnerVideo(winnerRow);

    // 4) ONE-LINER — duck bgm + play the voice OGG if present (else silent-duck), and pop
    //    the shared speech bubble with the persona's line. SpeechBubble is REUSED, not edited.
    const persona = winnerRow.character ? characterById(winnerRow.character) : null;
    AudioManager.voice(winnerRow.character || null);
    // track the delay TWEEN (killable); guard the callback since a killed delay resolves.
    this.track(Tweens.delay(0.5)).then(() => {
      if (this.root.destroyed) return;
      showSpeechBubble({
        text: (persona && persona.oneliner) || "¡El mejor Couso de la noche, cabrones!",
        name: winnerRow.name || "",
        layer: this.fxLayer,
        track: (t) => this.track(t),
      });
    });
  }

  // ── WINNER VIDEO (drop-in per-character victory clip) ─────────────────────────
  // PATH CONVENTION (documented + single): the SPRITE id drives the filename, matching
  // the rest of the art pipeline (CousoSprite loads {sprite}.png):
  //     /assets/video/win_{sprite}.mp4         e.g. win_comunista.mp4
  // Loaded via a muted, inline HTMLVideoElement (autoplay-safe) wrapped in a Pixi
  // Texture (Texture.from(videoEl) → VideoSource in Pixi 8). On canplay/loadeddata we
  // show + play it (visual only — NO audio through the <video>; the one-liner/music ride
  // AudioManager). On error/absence (true today — no win_*.mp4 exist yet) we DON'T show
  // it; the sprite+crown+confetti reveal above is the live behavior. Dropping a file in
  // makes it play automatically with ZERO code change.
  _tryWinnerVideo(winnerRow) {
    const persona = winnerRow.character ? characterById(winnerRow.character) : null;
    const sprite = persona && persona.sprite;
    if (!sprite) return; // no persona → nothing to look up; sprite reveal stands

    const src = `/assets/video/win_${sprite}.mp4`;
    const vid = document.createElement("video");
    vid.muted = true;          // REQUIRED: muted autoplay + no audio bus collision
    vid.defaultMuted = true;
    vid.playsInline = true;
    vid.setAttribute("playsinline", "");
    vid.preload = "auto";
    vid.loop = false;
    vid.crossOrigin = "anonymous";
    this._video = vid; // tracked for exit() cleanup BEFORE we attach src (so a fast error still cleans up)

    const onReady = () => {
      // guard: scene may have torn down, or a re-render may have replaced this element.
      if (this._video !== vid || this.root.destroyed) return;
      try {
        const tex = Texture.from(vid);
        const spr = new Sprite(tex);
        spr.anchor.set(0.5, 1);
        // hero region: centered, ~900px wide, sitting above the podium so it reads as the
        // champion's "victory screen". Scale from the video's intrinsic size.
        const targetW = 900;
        const vw = vid.videoWidth || targetW, vh = vid.videoHeight || (targetW * 9 / 16);
        spr.scale.set(targetW / vw);
        spr.x = DESIGN.w / 2;
        spr.y = PODIUM_Y - 40; // bottom edge just above the plinth tops
        spr.alpha = 0;
        this.heroLayer.addChild(spr);
        this._videoSprite = spr;
        vid.play().catch(() => {}); // muted → allowed; swallow the rare reject
        this.track(Tweens.to(spr, { alpha: 1 }, { duration: 0.4 }));
      } catch {
        // texture creation failed for any reason → silently keep the sprite reveal.
        this._destroyVideo();
      }
    };
    // file ABSENT (the live case now) → fall through to the sprite reveal, no video shown.
    const onError = () => { if (this._video === vid) this._destroyVideo(); };

    vid.addEventListener("loadeddata", onReady, { once: true });
    vid.addEventListener("canplay", onReady, { once: true });
    vid.addEventListener("error", onError, { once: true });
    vid.src = src;
    // some browsers need an explicit load() to start fetching a detached element.
    try { vid.load(); } catch {}
  }

  _destroyVideo() {
    if (this._videoSprite) { try { this._videoSprite.destroy(); } catch {} this._videoSprite = null; }
    if (this._video) {
      const v = this._video; this._video = null;
      try { v.pause(); } catch {}
      try { v.removeAttribute("src"); v.srcObject = null; v.load(); } catch {}
    }
  }

  // ── PIECES ────────────────────────────────────────────────────────────────────
  _plinth({ tint, h }, rank) {
    const c = new Container();
    const w = PLINTH_W;
    const g = new Graphics();
    // drop shadow
    g.roundRect(-w / 2 + 6, -h + 8, w, h, 18).fill({ color: hex(NEUTRAL.ink), alpha: 0.35 });
    // body
    g.roundRect(-w / 2, -h, w, h, 18).fill({ color: hex(tint) }).stroke({ color: hex(NEUTRAL.ink), width: 6 });
    // a lighter top face band so it reads as a 3D step
    g.roundRect(-w / 2 + 6, -h + 6, w - 12, 40, 12).fill({ color: hex("#ffffff"), alpha: 0.22 });
    c.addChild(g);
    // rank numeral (1/2/3) on the plinth face
    const num = heading(String(rank + 1), { font: "Lilita One", size: 96, fill: NEUTRAL.ink, shadow: "#ffffff", shadowOffset: 3 });
    num.pivot.set(num.width / 2, num.height / 2);
    num.x = 0; num.y = -h / 2 + 18;
    num.alpha = 0.85;
    c.addChild(num);
    return c;
  }

  // 4th+ standings as a centered row of compact name-pills (≤6 → fits DESIGN.w=1920).
  _buildStrip(rows) {
    const strip = new Container();
    const n = rows.length;
    // size each pill so the whole row + gaps fits within a safe margin.
    const margin = 120, gap = 22;
    const maxRowW = DESIGN.w - margin * 2;
    const pillW = Math.min(300, Math.floor((maxRowW - gap * (n - 1)) / n));
    const pillH = 70;
    const rowW = pillW * n + gap * (n - 1);
    let x = (DESIGN.w - rowW) / 2;
    rows.forEach((p, i) => {
      const rank = 4 + i; // 4th, 5th, …
      const color = p.color || (characterById(p.character)?.color) || "#888888";
      const pill = new Container();
      const g = new Graphics();
      g.roundRect(0, 0, pillW, pillH, pillH / 2).fill({ color: hex(NEUTRAL.inkSoft) }).stroke({ color: hex(color), width: 4 });
      g.circle(28, pillH / 2, 9).fill({ color: hex(color) }); // color dot
      pill.addChild(g);
      const nm = label(`${rank}. ${p.name}`, { size: 26, fill: NEUTRAL.cream });
      nm.x = 50; nm.y = (pillH - nm.height) / 2; pill.addChild(nm);
      const sc = label(String(p.score ?? 0), { size: 26, fill: T.a, font: "Lilita One" });
      sc.anchor?.set?.(1, 0); sc.x = pillW - 22; sc.y = (pillH - sc.height) / 2; pill.addChild(sc);
      pill.x = x; pill.y = 0;
      // start visible (never stuck invisible on the enter()+onTV() double-render); a short
      // staggered scale-pop is the only flourish.
      pill.alpha = 1; pill.scale?.set?.(0.9);
      strip.addChild(pill);
      this.track(Tweens.to(pill.scale, { x: 1, y: 1 }, { duration: 0.25, delay: 0.6 + i * 0.06, ease: "back.out" }));
      x += pillW + gap;
    });
    strip.y = PODIUM_Y + 70;
    this.cardLayer.addChild(strip);
    this._strip = strip;
  }

  // ── NIGHT AWARDS (the "premios") ───────────────────────────────────────────────
  // The server hands us `awards: [{ key, title, subtitle, winnerId, winnerName, value, kind }]`.
  // We render them as small sticker-cards flanking the centered podium — ALL AT ONCE (one
  // tracked fade/scale of the whole panel), so the funny prizes read at a glance while the
  // champion stays the hero. The champion award (key:"champion") is ALREADY the podium hero,
  // so we drop it here to avoid a duplicate. kind colour-codes the outline/title:
  //   good / crown → warm gold (T.a)   |   bad (roast) → coral (T.b).
  // Layout: two gutter columns — LEFT (outside the podium's left edge) and RIGHT (outside its
  // right edge). The podium + 1.9× winner card + 900px video all live in the centre band, so
  // the side gutters stay clear. Up to 16 awards fit (8 per column); if more arrive we keep
  // the most "fun" ones (bad/roast + crown runner-up first) and the row height auto-shrinks
  // so the column never overflows DESIGN.h.
  _renderAwards(awards) {
    if (!Array.isArray(awards) || !awards.length) return;

    // drop the champion card (it IS the podium hero) and anything malformed.
    let list = awards.filter((a) => a && a.title && a.key !== "champion");
    if (!list.length) return;

    // priority when we have to cut: roast (bad) first, then crown (runner-up/farolillo),
    // then the good ones — the bad/roast prizes are the funniest payoff of the night.
    const rank = (a) => (a.kind === "bad" ? 0 : a.kind === "crown" ? 1 : 2);
    list = list.slice().sort((x, y) => rank(x) - rank(y));

    const MAX = 16;                  // hard cap (8 per column)
    if (list.length > MAX) list = list.slice(0, MAX);

    // split into two balanced columns: left gets the first half, right the rest.
    const perCol = Math.ceil(list.length / 2);
    const cols = [list.slice(0, perCol), list.slice(perCol)];

    // gutter geometry — the centre podium spans ~x:484→1436, so the gutters are the margins.
    const COL_W = 410;
    const colX = [40, DESIGN.w - 40 - COL_W];   // left gutter, right gutter
    const headY = 150;                          // section heading baseline (below the title)
    const rowsTop = headY + 64;                 // first card top
    const bottomMargin = 60;
    const band = DESIGN.h - rowsTop - bottomMargin;

    // row height adapts to the fuller column so it never overflows the band.
    const maxRows = Math.max(cols[0].length, cols[1].length);
    const rowGap = 12;
    let rowH = Math.floor((band - rowGap * (maxRows - 1)) / maxRows);
    rowH = Math.max(76, Math.min(110, rowH));   // clamp to a readable range
    const compact = rowH < 92;                  // shrink fonts when packed tight

    const panel = new Container();
    // Start VISIBLE — the awards must never get stuck invisible if an entrance tween is
    // interrupted by the enter()+onTV() double-render. A short scale-pop is the only
    // flourish (begins slightly scaled, settles to 1; alpha stays 1 the whole time).
    panel.alpha = 1;
    panel.scale.set(0.98);

    cols.forEach((col, ci) => {
      if (!col.length) return;
      const x = colX[ci];
      // a small section heading over each populated column.
      const h = heading("PREMIOS", { font: "Lilita One", size: 34, fill: T.a, shadow: T.b, shadowOffset: 3 });
      h.x = x + 6; h.y = headY;
      panel.addChild(h);

      col.forEach((a, i) => {
        const card = this._awardCard(a, COL_W, rowH, compact);
        card.x = x;
        card.y = rowsTop + i * (rowH + rowGap);
        panel.addChild(card);
      });
    });

    this.fxLayer.addChild(panel);
    this._awardsPanel = panel;
    // ALL-AT-ONCE reveal: a short scale-pop only (panel is already alpha 1, so even if
    // this tween is interrupted the awards stay visible). Settles after the podium rises.
    this.track(Tweens.to(panel.scale, { x: 1, y: 1 }, { duration: 0.4, delay: 0.8, ease: "back.out" }));
  }

  // One award sticker-card: bold title, prominent winner name, small subtitle, optional value.
  // Outline + title colour by kind (good/crown → gold T.a, bad/roast → coral T.b).
  _awardCard(a, w, h, compact) {
    const bad = a.kind === "bad";
    const accent = bad ? T.b : T.a;            // coral roast vs warm gold
    const card = stickerCard(w, h, {
      fill: T.surface, outline: accent, outlineW: 4, radius: 14, shadow: 6,
    });
    const padX = 16;
    const innerW = w - padX * 2;

    // TITLE (the prize) — bold, accent-coloured, clipped to one line.
    const title = fitHeading(String(a.title), { font: "Lilita One", size: compact ? 24 : 28, fill: accent, shadow: NEUTRAL.ink, shadowOffset: 2 }, innerW, 16);
    title.x = padX; title.y = compact ? 8 : 10;
    card.addChild(title);

    // WINNER name — the prominent payoff line, in cream.
    const who = label(String(a.winnerName || "—"), { size: compact ? 26 : 30, fill: NEUTRAL.cream, weight: "800" });
    this._clipText(who, innerW);
    who.x = padX; who.y = (compact ? 32 : 38);
    card.addChild(who);

    // SUBTITLE (the game/context) + optional VALUE on one small row at the bottom.
    const subParts = [];
    if (a.subtitle) subParts.push(String(a.subtitle));
    const sub = label(subParts.join("") || "", { size: compact ? 16 : 18, fill: NEUTRAL.cream2, weight: "700" });
    this._clipText(sub, innerW);
    sub.x = padX; sub.y = h - (compact ? 22 : 26);
    if (subParts.length) card.addChild(sub);

    // VALUE pill (only when present) — right-aligned on the title row, accent-tinted.
    if (a.value != null && String(a.value).length) {
      const v = label(String(a.value), { size: compact ? 15 : 17, fill: NEUTRAL.ink, weight: "800" });
      const vw = Math.min(v.width + 18, innerW * 0.55);
      const vh = compact ? 22 : 26;
      const pill = new Graphics();
      pill.roundRect(0, 0, vw, vh, vh / 2).fill({ color: hex(accent) }).stroke({ color: hex(NEUTRAL.ink), width: 2 });
      pill.x = w - padX - vw; pill.y = h - vh - 8;
      card.addChild(pill);
      v.x = pill.x + (vw - Math.min(v.width, vw - 12)) / 2; v.y = pill.y + (vh - v.height) / 2;
      // hard-clip an over-long value to the pill width.
      this._clipText(v, vw - 12);
      card.addChild(v);
    }

    return card;
  }

  // Trim a Text to fit maxW by lopping characters + an ellipsis (no wrapping). Cheap + safe.
  _clipText(t, maxW) {
    if (!t || t.width <= maxW) return;
    const full = t.text;
    let lo = 0, hi = full.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      t.text = full.slice(0, mid) + "…";
      if (t.width <= maxW) lo = mid; else hi = mid - 1;
    }
    t.text = full.slice(0, lo) + (lo < full.length ? "…" : "");
  }

  // A gold crown forced above the winner card (PlayerCharacter auto-crowns only the VIP).
  // Drawn at the card's local space, scaled to read at the winner's ~1.9× scale.
  _crownWinner(card) {
    if (card._ceremonyCrown) return;
    const c = new Graphics();
    const gold = hex("#f2c14e"), goldDk = hex("#caa033"), ink = hex(NEUTRAL.ink);
    c.moveTo(-30, 4).lineTo(-30, -18).lineTo(-15, -3).lineTo(0, -24)
     .lineTo(15, -3).lineTo(30, -18).lineTo(30, 4).closePath()
     .fill({ color: gold }).stroke({ color: ink, width: 3 });
    c.rect(-30, 0, 60, 8).fill({ color: goldDk }).stroke({ color: ink, width: 3 });
    c.circle(-15, -3, 3).fill({ color: hex("#e2654e") });
    c.circle(0, -19, 3.5).fill({ color: hex("#e2654e") });
    c.circle(15, -3, 3).fill({ color: hex("#e2654e") });
    c.y = -236; // above the card's head (panel top is ~ -212)
    c.alpha = 0; c.scale.set(0.5);
    card._ceremonyCrown = c;
    card.addChild(c);
    this.track(Tweens.to(c, { alpha: 1 }, { duration: 0.3, delay: 0.2 }));
    this.track(Tweens.to(c.scale, { x: 1, y: 1 }, { duration: 0.5, delay: 0.2, ease: "back.out" }));
  }

  _addHostHint() {
    if (this._hint) return;
    const hint = label("pulsa N para continuar", { size: 30, fill: NEUTRAL.cream2 });
    hint.anchor?.set?.(0.5);
    hint.x = DESIGN.w / 2; hint.y = DESIGN.h - 40;
    hint.alpha = 0;
    this.fxLayer.addChild(hint);
    this._hint = hint;
    this.track(Tweens.to(hint, { alpha: 0.85 }, { duration: 0.6, delay: 1.8 }));
  }

  // ONE generous SAFETY fallback so a never-pressed host can't strand the night forever.
  // It only needs to EXIST — the server drives the real phase change on HOST.NEXT (the
  // host pressing N), so this is purely a backstop. It nudges the server toward the board.
  _armSafetyFallback() {
    if (this._safetyArmed) return;
    this._safetyArmed = true;
    // track the delay TWEEN itself (killable) so exit() cancels the 60s backstop; guard
    // the callback because a killed delay still resolves its promise.
    this.track(Tweens.delay(60)).then(() => {
      if (this.root.destroyed) return;
      // a soft nudge — if the host never advanced, ask the server to move on. Harmless if
      // the server ignores it (terminal phase); the host's N remains the canonical exit.
      try { this.ctx?.send?.(HOST.NEXT, {}); } catch {}
    });
  }

  // ── PER-FRAME ─────────────────────────────────────────────────────────────────
  update(dt) {
    this._t += dt;
    if (this._title) this._title.scale.set(1 + Math.sin(this._t * 1.2) * 0.012);
    // gentle winner bob (the perpetual celebrate loop), layered on top of the 1.9× scale.
    if (this._bob && this._winnerCard && !this._winnerCard.destroyed) {
      this._winnerCard.y = (this._winnerHomeY ?? this._winnerCard.y) + Math.sin(this._t * 2.4) * 10;
    }
    for (const c of this._cards) c.update?.(dt);
  }

  // tear down ONLY the built visuals (kept separate from exit so a re-render can rebuild).
  _teardownVisual() {
    this._destroyVideo();
    this._bob = false;
    this._winnerCard = null;
    this._cards = [];
    this.podiumLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.cardLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.heroLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.fxLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this._title = null; this._hint = null; this._strip = null; this._awardsPanel = null;
  }

  // exit() kills tracked tweens (base) + destroys the root. We ALSO stop & detach the
  // winner <video> so the HTMLVideoElement never leaks past teardown.
  async exit() {
    this._destroyVideo();
    await super.exit();
  }
}
