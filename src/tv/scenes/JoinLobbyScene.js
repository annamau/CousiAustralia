// JOIN LOBBY SCENE (SCENE.LOBBY = "lobby").
// The post-trailer JOIN screen players land on before the host opens the board.
// Shown during PHASE.LOBBY. Layout (10-foot UI):
//
//   ┌──────────────────────────────────────────────────────────────────┐
//   │  WORDMARK (fitHeading, full top band)                           │
//   ├────────────────────────────────┬───────────────────────────────┤
//   │  RANKING PANEL (left column)   │  QR CARD (right column)        │
//   │  cumulative night standings    │  code + scannable QR + url     │
//   │  {name, score, color, isPablo} │                                │
//   │                                │                                │
//   ├────────────────────────────────┴───────────────────────────────┤
//   │              ROSTER (dino cards, diffed, centered band)         │
//   │  players join with their chosen Couso dino (PlayerCharacter)    │
//   └──────────────────────────────────────────────────────────────────┘
//
// CRITICAL ENGINE RULES followed here:
//   - ALL animation via Tweens.to / Tweens.delay; every tween is this.track(…).
//   - No requestAnimationFrame, no setTimeout anywhere in this file.
//   - No <video> element is created here; no exit() teardown needed for video.
//   - this.track() is inherited from Scene; Scene.exit() kills every tracked tween
//     and destroys root, so we don't need a custom exit().
//
// Setter API (called by main.js applyTV / onWelcome / onRoster):
//   setQR(dataUrl)          — async-load QR bitmap (img.decode guard, same as GameLobbyScene)
//   setCode(code)           — update 4-char room code display
//   setRoster(players)      — diff the player roster (running spawn anims preserved)
//   setStandings(standings) — refresh the ranking panel (called when data.standings present)

import { Container, Graphics, Sprite, Assets, Text, TextStyle } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { fitHeading, heading, label } from "../core/ui.js";
import { Tweens } from "../core/tween.js";
import { AudioManager } from "../audio/AudioManager.js";
import { PlayerCharacter } from "../core/PlayerCharacter.js";
import { CousoLineQueue } from "../core/CousoLineQueue.js";

// ── Geometry ──────────────────────────────────────────────────────────────────

const T = theme("lobby");

// Title band
const TITLE_Y = 32;
const TITLE_H = 110;          // reserved vertical space for the wordmark

// Content area (below title)
const CONTENT_TOP = TITLE_Y + TITLE_H + 20;
const CONTENT_BOT = DESIGN.h - 36;

// Left column: ranking panel
const RANK_LEFT = 56;
const RANK_W = 440;

// Right column: QR card
const QR_CARD_W = 380;
const QR_SIZE = 270;
const QR_CARD_H = 510;
const QR_CARD_X = DESIGN.w - QR_CARD_W - 60;
const QR_CARD_Y = CONTENT_TOP + 4;

// Roster band (between left and right columns)
const ROSTER_LEFT = RANK_LEFT + RANK_W + 40;
const ROSTER_RIGHT = QR_CARD_X - 40;
const ROSTER_W = ROSTER_RIGHT - ROSTER_LEFT;
const ROSTER_CY = (CONTENT_TOP + CONTENT_BOT) / 2 + 20;
const CELL_W = 188;
const CELL_H = 280;
const BAND_H = 600;

// ── Deterministic hash (same as GameLobbyScene's scatter — no re-jitter) ─────
function hash01(str, salt = 0) {
  let h = (salt * 2654435761) >>> 0;
  for (let i = 0; i < str.length; i++) h = (Math.imul(h ^ str.charCodeAt(i), 2654435761)) >>> 0;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967295;
}

// ── Crown glyph (no emoji — copied from ScoreboardScene._crownGlyph) ─────────
function crownGlyph() {
  const c = new Graphics();
  const gold = hex("#f2c14e"), goldDk = hex("#caa033"), ink = hex(NEUTRAL.ink);
  c.moveTo(-22, 4).lineTo(-22, -12).lineTo(-11, -2).lineTo(0, -18)
   .lineTo(11, -2).lineTo(22, -12).lineTo(22, 4).closePath()
   .fill({ color: gold }).stroke({ color: ink, width: 3 });
  c.rect(-22, 0, 44, 5).fill({ color: goldDk }).stroke({ color: ink, width: 3 });
  c.circle(-11, -2, 2.5).fill({ color: hex("#e2654e") });
  c.circle(0, -14, 3).fill({ color: hex("#e2654e") });
  c.circle(11, -2, 2.5).fill({ color: hex("#e2654e") });
  return c;
}

// ── Scene ─────────────────────────────────────────────────────────────────────

export class JoinLobbyScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "lobby";
    this._t = 0;

    // Containers (add in z-order)
    this._bgG = new Graphics(); this.root.addChild(this._bgG);
    this._chrome = new Container(); this.root.addChild(this._chrome);   // static chrome (built once)
    this._rankBox = new Container(); this.root.addChild(this._rankBox); // ranking panel (diffed)
    this._roster = new Container(); this.root.addChild(this._roster);   // player dino cards (diffed)
    this._promptC = new Container(); this.root.addChild(this._promptC); // Couso speech bubbles (top)

    // "QUE DIGA ALGO" voice lines: a player tapped it on the phone's character-select,
    // which the player sees while THIS (main lobby) scene is live — so the couso_line
    // cue must be handled here. (Was previously only handled in GameLobbyScene.)
    this._cousoLines = new CousoLineQueue({
      layer: this._promptC,
      track: (t) => this.track(t),
      send: (action, payload) => this.ctx?.send?.(action, payload),
    });

    // Player card map (diffed on setRoster)
    this._cards = new Map();   // playerId → PlayerCharacter

    // QR state
    this._qrSprite = null;
    this._qrSrc = null;
    this._codeTxt = null;
    this._urlTxt = null;

    // Ranking state
    this._standings = [];

    this._buildBg();
    this._buildChrome();
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  async enter() {
    // Lobby song — the "Couso Show" warm lo-fi bed (P1 resolved this to the real .m4a).
    // NOT hubMusic (that's the board's procedural music).
    AudioManager.music("lobby");

    // Animate wordmark in on entry
    if (this._title) {
      this._title.alpha = 0;
      this._title.y = TITLE_Y - 18;
      this.track(Tweens.to(this._title, { alpha: 1 }, { duration: 0.4, ease: "power2.out" }));
      this.track(Tweens.to(this._title, { y: TITLE_Y }, { duration: 0.45, ease: "back.out" }));
    }
    // QR card slides in from right
    if (this._qrCardC) {
      this._qrCardC.x = DESIGN.w + 40;
      this.track(Tweens.to(this._qrCardC, { x: 0 }, { duration: 0.5, ease: "back.out", delay: 0.1 }));
    }
    // Ranking panel fades in
    if (this._rankBox) {
      this._rankBox.alpha = 0;
      this.track(Tweens.to(this._rankBox, { alpha: 1 }, { duration: 0.5, delay: 0.2 }));
    }
  }

  // ── Background ────────────────────────────────────────────────────────────

  _buildBg() {
    this._bgG.clear();
    this._bgG.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(T.bg) });
    // faint accent dots (static decoration, same pattern as GameLobbyScene)
    for (let i = 0; i < 50; i++) {
      const x = (i * 137.5) % DESIGN.w;
      const y = ((i * 89) % (DESIGN.h - 60)) + 30;
      const r = 5 + (i % 3) * 5;
      this._bgG.circle(x, y, r).fill({ color: hex([T.a, T.b, T.c][i % 3]), alpha: 0.09 });
    }
  }

  // ── Static chrome (wordmark + QR card) — built once in constructor ────────

  _buildChrome() {
    this._chrome.removeChildren().forEach((c) => c.destroy({ children: true }));

    // WORDMARK — "The F.A.B.I.O of one Pablo: The Game" across the top.
    // fitHeading auto-shrinks to fit the available width minus QR column.
    const titleMaxW = QR_CARD_X - RANK_LEFT - 40;
    this._title = fitHeading(
      "The F.A.B.I.O of one Pablo: The Game",
      { font: "Lilita One", size: 110, fill: T.a, shadow: T.b, shadowOffset: 5, letterSpacing: 2 },
      titleMaxW, 36,
    );
    this._title.x = RANK_LEFT; this._title.y = TITLE_Y;
    this._chrome.addChild(this._title);

    // Accent underline under the wordmark
    const glyphW = this._title._main ? this._title._main.width : this._title.width;
    const bar = new Graphics();
    bar.roundRect(RANK_LEFT + 4, TITLE_Y + (this._title._fitSize || 110) * 0.96 + 4, glyphW - 8, 12, 6)
      .fill({ color: hex(T.c) });
    this._chrome.addChild(bar);

    // QR card (right column). Wrapped in a zero-offset container so the enter()
    // slide-in can tween the whole card's x without touching DESIGN.w constants.
    this._qrCardC = new Container();
    this._chrome.addChild(this._qrCardC);
    this._buildQRCard();
  }

  // ── QR join card (right column) ───────────────────────────────────────────

  _buildQRCard() {
    const card = new Container();
    // sticker card background
    const sh = new Graphics();
    sh.roundRect(QR_CARD_X + 8, QR_CARD_Y + 8, QR_CARD_W, QR_CARD_H, 22)
      .fill({ color: hex(NEUTRAL.ink), alpha: 0.32 });
    const bg = new Graphics();
    bg.roundRect(QR_CARD_X, QR_CARD_Y, QR_CARD_W, QR_CARD_H, 22)
      .fill({ color: hex(NEUTRAL.paper) })
      .stroke({ color: hex(NEUTRAL.ink), width: 6 });
    card.addChild(sh, bg);

    // "ÚNETE" header
    const head = heading("ÚNETE", { font: "Lilita One", size: 36, fill: T.b });
    head.x = QR_CARD_X + (QR_CARD_W - head.width) / 2;
    head.y = QR_CARD_Y + 20;
    card.addChild(head);

    // QR frame (white + ink outline) — sprite texture set async once decoded
    const qrX = QR_CARD_X + (QR_CARD_W - QR_SIZE) / 2;
    const qrY = QR_CARD_Y + 72;
    const qrFrame = new Graphics();
    qrFrame.roundRect(qrX - 10, qrY - 10, QR_SIZE + 20, QR_SIZE + 20, 14)
      .fill({ color: hex("#ffffff") }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
    card.addChild(qrFrame);
    this._qrSprite = new Sprite();
    this._qrSprite.width = this._qrSprite.height = QR_SIZE;
    this._qrSprite.x = qrX; this._qrSprite.y = qrY;
    card.addChild(this._qrSprite);

    // Room code (monospace, big)
    this._codeTxt = heading("----", {
      font: "Space Mono", size: 60, fill: NEUTRAL.ink, shadow: T.a, shadowOffset: 3,
    });
    this._codeTxt.pivot.set(this._codeTxt.width / 2, 0);
    this._codeTxt.x = QR_CARD_X + QR_CARD_W / 2;
    this._codeTxt.y = QR_CARD_Y + 72 + QR_SIZE + 22;
    card.addChild(this._codeTxt);

    // Join URL (small, below code)
    this._urlTxt = label("", { size: 22, fill: "#8a7a5a" });
    this._urlTxt.x = QR_CARD_X + (QR_CARD_W - this._urlTxt.width) / 2;
    this._urlTxt.y = this._codeTxt.y + 74;
    card.addChild(this._urlTxt);

    this._qrCardC.addChild(card);
  }

  // ── QR loader (mirrors GameLobbyScene._loadQR exactly) ───────────────────

  _loadQR(dataUrl) {
    if (!dataUrl || !this._qrSprite) return;
    if (this._qrSrc === dataUrl) return;
    this._qrSrc = dataUrl;
    const img = new Image();
    img.src = dataUrl;
    const decoded = img.decode ? img.decode() : Promise.resolve();
    decoded
      .then(() => Assets.load(dataUrl))
      .then((tex) => {
        if (this._qrSrc !== dataUrl || !this._qrSprite || this._qrSprite.destroyed) return;
        tex.source.scaleMode = "nearest";
        this._qrSprite.texture = tex;
        this._qrSprite.width = this._qrSprite.height = QR_SIZE;
      })
      .catch(() => { /* leave the white frame on decode failure */ });
  }

  // ── Ranking panel (left column) ───────────────────────────────────────────
  // Renders cumulative night standings. On first night all scores are 0 — that's
  // fine; the panel still shows names. Between games scores fill in.
  // Row grammar mirrors ScoreboardScene._row (crowned leader, big type ≥24pt).

  _buildRankPanel(standings) {
    // Kill any in-flight row-stagger tweens BEFORE destroying the rows, so a rapid
    // second setStandings() (two server pushes within the ~0.3s entrance) can't drive
    // a tween onto an already-destroyed Container (which would throw on onUpdate).
    // We keep the tween HANDLES (Tweens.to returns an object with .kill()).
    if (this._rankTweens) for (const tw of this._rankTweens) tw?.kill?.();
    this._rankTweens = [];
    this._rankBox.removeChildren().forEach((c) => c.destroy({ children: true }));
    if (!standings || !standings.length) {
      // No games played yet — a fresh lobby. Don't say "Esperando resultados…" (implies a
      // round is running); say the marcador will fill in once they play.
      const wait = label("El marcador aparecerá aquí tras la primera partida", { size: 24, fill: NEUTRAL.cream2, weight: "400" });
      wait.style.wordWrap = true; wait.style.wordWrapWidth = RANK_W;
      wait.x = RANK_LEFT; wait.y = CONTENT_TOP + 80;
      this._rankBox.addChild(wait);
      return;
    }

    // Panel heading
    const panelHead = fitHeading("MARCADOR", {
      font: "Lilita One", size: 48, fill: T.a, shadow: T.b, shadowOffset: 3,
    }, RANK_W, 22);
    panelHead.x = RANK_LEFT; panelHead.y = CONTENT_TOP;
    this._rankBox.addChild(panelHead);

    // Accent underline
    const headW = panelHead._main ? panelHead._main.width : panelHead.width;
    const panelBar = new Graphics();
    panelBar.roundRect(RANK_LEFT + 2, CONTENT_TOP + (panelHead._fitSize || 48) * 0.96 + 4, headW - 4, 8, 4)
      .fill({ color: hex(T.c) });
    this._rankBox.addChild(panelBar);

    const ROW_H = 72;
    const ROW_W = RANK_W;
    const rowsTop = CONTENT_TOP + (panelHead._fitSize || 48) + 22;

    standings.forEach((r, i) => {
      const isLeader = i === 0;
      const row = new Container();
      row.x = RANK_LEFT; row.y = rowsTop + i * ROW_H;

      // Row background — leader gets a gold border
      const rowBg = new Graphics();
      rowBg.roundRect(0, 0, ROW_W, 60, 12)
        .fill({ color: hex(T.surface) })
        .stroke({ color: isLeader ? hex("#f2c14e") : hex(NEUTRAL.ink), width: isLeader ? 5 : 3 });
      // Color spine on the left
      const spine = new Graphics();
      spine.roundRect(0, 0, 10, 60, 5).fill({ color: hex(r.color || T.a) });
      row.addChild(rowBg, spine);

      // Leader crown
      let nameX = 28;
      if (isLeader) {
        const crown = crownGlyph();
        crown.x = 54; crown.y = 30;
        row.addChild(crown);
        nameX = 86;
      }

      // Name (★ for Pablo)
      const nameStr = (r.isPablo ? "★ " : "") + (r.name || "?");
      const nameTxt = label(nameStr, { size: 28, fill: NEUTRAL.cream, weight: "800" });
      nameTxt.x = nameX; nameTxt.y = (60 - nameTxt.height) / 2;
      row.addChild(nameTxt);

      // Score (right-aligned) — show "—" when all zeros (first night)
      const allZero = standings.every((s) => !(s.score));
      const scoreStr = allZero ? "—" : String(r.score || 0);
      const scoreTxt = label(scoreStr, { size: 32, fill: T.a, font: "Lilita One" });
      scoreTxt.anchor?.set?.(1, 0.5);
      scoreTxt.x = ROW_W - 20; scoreTxt.y = 30;
      row.addChild(scoreTxt);

      // Entry animation: fade + slide from left (staggered). Keep the handle so a
      // rebuild (rapid re-push) can kill it before destroying the row.
      row.alpha = 0; row.x = RANK_LEFT - 30;
      const tw = this.track(Tweens.to(row, { alpha: 1, x: RANK_LEFT }, { duration: 0.3, ease: "power2.out", delay: i * 0.06 }));
      this._rankBox.addChild(row);
      this._rankTweens.push(tw);
    });
  }

  // ── Roster diff (same pattern as GameLobbyScene._syncRoster) ─────────────

  _syncRoster(players) {
    const arr = players || [];
    const seen = new Set();

    arr.forEach((p) => {
      seen.add(p.id);
      let card = this._cards.get(p.id);
      if (!card) {
        card = new PlayerCharacter(p, null); // no per-game style in the join lobby
        this._cards.set(p.id, card);
        this._roster.addChild(card);
        if (!p.sprite) {
          // Generic pop entrance for players without a Couso persona yet
          card.scale.set(0.2); card.alpha = 0;
          this.track(Tweens.to(card, { alpha: 1 }, { duration: 0.2 }));
          this.track(Tweens.to(card.scale, { x: 1, y: 1 }, { duration: 0.4, ease: "back.out" }));
        }
        this.ctx.particles?.burst?.(card.x, card.y - 60, 14, [T.a, T.b]);
      } else {
        card.apply(p);
      }
    });

    // Remove leavers
    for (const [id, card] of this._cards) {
      if (!seen.has(id)) {
        this._cards.delete(id);
        this.track(Tweens.to(card, { alpha: 0 }, {
          duration: 0.2,
          onComplete: () => card.destroy({ children: true }),
        }));
        this.track(Tweens.to(card.scale, { x: 0.2, y: 0.2 }, { duration: 0.2 }));
      }
    }

    this._layoutRoster(arr);
  }

  // Organic scatter layout (deterministic jitter — same algorithm as GameLobbyScene)
  _layoutRoster(players) {
    const ids = players.map((p) => p.id).filter((id) => this._cards.has(id));
    const n = ids.length;
    if (!n) return;

    const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * (ROSTER_W / (CELL_H * 1.1))))));
    const rows = Math.ceil(n / cols);
    const colStep = ROSTER_W / cols;
    const rowStep = Math.min(CELL_H * 0.92, BAND_H / Math.max(1, rows));
    const gridH = rows * rowStep;

    ids.forEach((id, i) => {
      const card = this._cards.get(id);
      const col = i % cols;
      const row = Math.floor(i / cols);
      const inThisRow = (row === rows - 1) ? (n - row * cols) : cols;
      const rowW = inThisRow * colStep;
      const rowStartX = ROSTER_LEFT + (ROSTER_W - rowW) / 2 + colStep / 2;

      const jx = hash01(id, 17) * 2 - 1;
      const jy = hash01(id, 53) * 2 - 1;
      const tx = rowStartX + col * colStep + jx * (colStep * 0.26);
      const baseY = ROSTER_CY - gridH / 2 + rowStep * 0.5 + 70;
      const ty = baseY + row * rowStep + jy * (rowStep * 0.22);

      card._homeX = tx; card._homeY = ty;

      if (card.x === 0 && card.y === 0) {
        card.x = tx; card.y = ty;
      } else {
        if (card._hop) { card._hop.kill?.(); card._hop = null; }
        this.track(Tweens.to(card, { x: tx, y: ty }, { duration: 0.4, ease: "power2.out" }));
      }
    });

    // Depth-sort: lower y (closer to bottom) draws on top
    const sorted = ids.slice().sort((a, b) =>
      (this._cards.get(a)._homeY) - (this._cards.get(b)._homeY),
    );
    sorted.forEach((id, z) => {
      const c = this._cards.get(id);
      if (c.parent === this._roster) this._roster.setChildIndex(c, z);
    });
  }

  // ── Public setters (called by main.js applyTV / onWelcome / onRoster) ────

  setQR(qr) { this._loadQR(qr); }

  setCode(code) {
    if (!this._codeTxt || !code) return;
    // _codeTxt is a heading() CONTAINER ({_main, _shadow} Text children) — setting
    // `.text` on the container does nothing visible (the old "----" stays on the two
    // child Texts). Update BOTH child Texts, then re-center on the new glyph width.
    if (this._codeTxt._main) this._codeTxt._main.text = code;
    if (this._codeTxt._shadow) this._codeTxt._shadow.text = code;
    if (!this._codeTxt._main) this._codeTxt.text = code; // fallback if it's a plain Text
    this._codeTxt.pivot.set(this._codeTxt.width / 2, 0);
  }

  setRoster(players) { this._syncRoster(players); }

  setStandings(standings) {
    this._standings = standings || [];
    this._buildRankPanel(this._standings);
  }

  // main.js calls setQR/setCode/setRoster via onWelcome too (d.snapshot?.roster.players,
  // d.roomCode). Support setUrl for completeness if the server ever sends it.
  setUrl(url) {
    if (!this._urlTxt || !url) return;
    this._urlTxt.text = url;
    this._urlTxt.x = QR_CARD_X + (QR_CARD_W - this._urlTxt.width) / 2;
  }

  // ── Scene callbacks ───────────────────────────────────────────────────────

  onTV(d) {
    if (!d) return;
    if (d.qr) this.setQR(d.qr);
    if (d.code) this.setCode(d.code);
    if (d.url) this.setUrl(d.url);
    if (d.players) this.setRoster(d.players);
    if (d.standings) this.setStandings(d.standings);
  }

  onPhase() {}

  // Couso voice lines (the phone's "QUE DIGA ALGO" button → SAY_PHRASE → couso_line cue).
  onCue(cue, args) {
    if (cue === "sfx") { AudioManager.cue(args?.name); return; }
    if (cue === "voice") { AudioManager.voice(args?.alias); return; }
    if (cue === "couso_line") { this._cousoLines.push(args || {}); return; }
  }

  update(dt) {
    this._t += dt;
    // Animate all dino cards
    for (const card of this._cards.values()) card.update(dt);
    // Gentle title bob
    if (this._title) this._title.scale.set(1 + Math.sin(this._t * 1.1) * 0.008);
  }

  // exit() — super.exit() kills every tracked tween and destroys root. We also drop any
  // pending/live Couso speech bubble so a re-entered scene starts clean and the killed
  // bubble never fires a stale onDone/CUE_DONE.
  async exit() {
    this._cousoLines?.destroy();
    await super.exit();
  }
}
