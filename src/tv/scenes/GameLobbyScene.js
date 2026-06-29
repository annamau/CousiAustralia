// PER-GAME LOBBY (SCENE.GAME_LOBBY) — the waiting room for the game the host picked.
// Layout (user-specified):
//   • Title ONCE, top-LEFT: just the game's name (fitHeading, game display font/accent)
//     + a small tagline. No mascot, no box cover, no "antes".
//   • RIGHT: a join card — big scannable QR + 4-char code + join URL + "ÚNETE" header.
//   • CENTER (the star): a horizontal centered wrap of the joined players, each shown as
//     their CHOSEN Pablo-dino (live DinoSprite) with their name. The VIP wears a crown.
//     Players who haven't picked yet show a neutral "?" dino.
//   • BOTTOM: readiness prompt — "Faltan N jugadores" vs "<VIP> pulsa EMPEZAR" (+ red
//     flash when the server reports d.blocked, i.e. EMPEZAR was hit too early).
//
// CRITICAL behaviors:
//   1. QR is loaded async (img.decode) so it never renders blank before the bitmap decodes.
//   2. Roster updates DIFF a Map<playerId,PlayerCharacter> — we never rebuild the whole
//      scene on a roster change, so running dino animations are preserved.
//   3. The server-authoritative emote queue: when the payload carries {playerId,emote,seq}
//      with a NEW seq, we play that player's emote once-through and ACK the server with
//      HOST.EMOTE_DONE {seq} so it releases the next queued emote (one-at-a-time).
import { Container, Graphics, Sprite, Assets, Text, TextStyle } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL, THEMES } from "../../shared/theme.js";
import { stickerCard, heading, fitHeading, label } from "../core/ui.js";
import { Tweens } from "../core/tween.js";
import { AudioManager } from "../audio/AudioManager.js";
import { GAME_META } from "../../shared/gameMeta.js";
import { HOST } from "../../shared/protocol.js";
import { PlayerCharacter } from "../core/PlayerCharacter.js";

// right-hand join card geometry
const CARD_W = 380, CARD_X = DESIGN.w - CARD_W - 80, CARD_Y = 150, CARD_H = 560;
const QR_SIZE = 300;
// center roster band — between the left title column and the right join card
const ROSTER_LEFT = 90;
const ROSTER_RIGHT = CARD_X - 60;
const ROSTER_W = ROSTER_RIGHT - ROSTER_LEFT;
const ROSTER_CY = 560;          // vertical center of the player band
const CELL_W = 188, CELL_H = 280; // footprint reserved per player (panel + avatar + name + crown)
const BAND_H = 640;             // vertical extent the scattered crowd may spread over

// deterministic 0..1 hash of a string + salt (stable per player → no re-jitter on updates)
function hash01(str, salt = 0) {
  let h = (salt * 2654435761) >>> 0;
  for (let i = 0; i < str.length; i++) h = (Math.imul(h ^ str.charCodeAt(i), 2654435761)) >>> 0;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967295;
}

export class GameLobbyScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "game_lobby";
    this._t = 0;
    this._game = null;
    this._last = null;
    this._cards = new Map();   // playerId -> PlayerCharacter
    this._lastEmoteSeq = -1;   // highest emote seq we've already played/ACKed

    this._bgG = new Graphics(); this.root.addChild(this._bgG);
    this._chrome = new Container(); this.root.addChild(this._chrome);     // built-once UI
    this._roster = new Container(); this.root.addChild(this._roster);     // diffed players
    this._promptC = new Container(); this.root.addChild(this._promptC);   // bottom prompt
    this._qrImg = null;
  }

  async enter() {}

  // ── SERVER PAYLOAD ENTRY ────────────────────────────────────────────────────
  onTV(d) {
    if (!d) return;
    this._last = d;
    const gid = d.game;
    if (gid && gid !== this._game) {
      this._game = gid;
      AudioManager.music(gid);
      this._buildChrome(d);   // title/tagline/bg/QR card — ONCE per game (not per roster)
    } else if (gid) {
      this._updateJoin(d);    // QR/code/url can arrive after the first chrome build
    }
    this._syncRoster(d);
    this._updatePrompt(d);
    this._maybeEmote(d);
  }

  // roster-only updates (s2c/roster) arrive without the rest of the payload — keep the
  // last full payload's fields and just diff the players.
  setRoster(players) {
    if (!this._last) { this._last = { players }; this._syncRoster(this._last); return; }
    this._last = { ...this._last, players };
    this._syncRoster(this._last);
    this._updatePrompt(this._last);
  }
  setQR(qr) { if (this._last) { this._last = { ...this._last, qr }; this._updateJoin(this._last); } }
  setCode(code) { if (this._last) { this._last = { ...this._last, code }; this._updateJoin(this._last); } }

  // ── BUILT-ONCE CHROME (title, background, join card) ────────────────────────
  _buildChrome(d) {
    const gid = d.game;
    const gt = THEMES[gid] || theme("lobby");
    const meta = GAME_META[gid] || { name: gid, tagline: "" };

    // background: solid world color + faint accent dots (static; never rebuilt on roster)
    this._bgG.clear();
    this._bgG.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(gt.bg) });
    for (let i = 0; i < 44; i++) {
      const x = (i * 137.5) % DESIGN.w, y = ((i * 89) % (DESIGN.h - 60)) + 30, r = 5 + (i % 3) * 5;
      this._bgG.circle(x, y, r).fill({ color: hex([gt.a, gt.b, gt.c][i % 3]), alpha: 0.08 });
    }

    // chrome rebuild (only happens on a game change, which is effectively once per lobby)
    this._chrome.removeChildren().forEach((c) => c.destroy({ children: true }));

    // TOP-LEFT title — just the game name, game display font + accent, with a tagline.
    const title = fitHeading(meta.name,
      { font: gt.display, size: 96, fill: gt.a, shadow: NEUTRAL.ink, shadowOffset: 6, letterSpacing: 1 },
      ROSTER_W, 48);
    title.x = ROSTER_LEFT; title.y = 70;
    this._chrome.addChild(title);
    if (meta.tagline) {
      const tag = label(meta.tagline, { size: 30, fill: gt.c, weight: "800" });
      tag.x = ROSTER_LEFT + 4; tag.y = 70 + (title._fitSize || 96) + 14;
      this._chrome.addChild(tag);
    }

    // RIGHT join card (built once; QR populated async)
    this._buildJoinCard(d, gt);
  }

  _buildJoinCard(d, gt) {
    const card = stickerCard(CARD_W, CARD_H, { fill: NEUTRAL.paper, radius: 22, outlineW: 6 });
    card.x = CARD_X; card.y = CARD_Y; this._chrome.addChild(card);

    const head = label("ÚNETE", { size: 34, fill: gt.b, font: gt.display });
    head.x = CARD_X + (CARD_W - head.width) / 2; head.y = CARD_Y + 24; this._chrome.addChild(head);

    // QR — a sticker frame + a Sprite whose texture is set ONLY after the bitmap decodes
    // (the old code did Texture.from(new Image()) which renders blank pre-decode).
    const qrFrame = new Graphics();
    qrFrame.roundRect(CARD_X + (CARD_W - QR_SIZE) / 2 - 10, CARD_Y + 78, QR_SIZE + 20, QR_SIZE + 20, 14)
      .fill({ color: hex("#ffffff") }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
    this._chrome.addChild(qrFrame);
    this._qrSprite = new Sprite();
    this._qrSprite.width = this._qrSprite.height = QR_SIZE;
    this._qrSprite.x = CARD_X + (CARD_W - QR_SIZE) / 2; this._qrSprite.y = CARD_Y + 88;
    this._chrome.addChild(this._qrSprite);

    // 4-char room code (monospace, big)
    this._codeTxt = heading(d.code || "----", { font: "Space Mono", size: 64, fill: NEUTRAL.ink, shadow: gt.a, shadowOffset: 3 });
    this._codeTxt.pivot.set(this._codeTxt.width / 2, 0);
    this._codeTxt.x = CARD_X + CARD_W / 2; this._codeTxt.y = CARD_Y + 420;
    this._chrome.addChild(this._codeTxt);

    // join URL
    this._urlTxt = label(d.url || "", { size: 22, fill: "#8a7a5a" });
    this._urlTxt.x = CARD_X + (CARD_W - this._urlTxt.width) / 2; this._urlTxt.y = CARD_Y + 500;
    this._chrome.addChild(this._urlTxt);

    this._loadQR(d.qr);
  }

  // refresh code/url/QR on a later payload without rebuilding the card
  _updateJoin(d) {
    if (!this._codeTxt) return; // chrome not built yet (shouldn't happen)
    if (d.code && this._codeTxt.text !== d.code) {
      this._codeTxt.text = d.code;
      this._codeTxt.pivot.set(this._codeTxt.width / 2, 0);
    }
    if (d.url && this._urlTxt.text !== d.url) {
      this._urlTxt.text = d.url;
      this._urlTxt.x = CARD_X + (CARD_W - this._urlTxt.width) / 2;
    }
    if (d.qr) this._loadQR(d.qr);
  }

  // QR FIX: decode the data URL fully before assigning the sprite texture, so the QR
  // never flashes blank. img.decode() resolves once the bitmap is ready; we guard
  // against a stale src so rapid re-pushes (same QR) don't reload.
  _loadQR(dataUrl) {
    if (!dataUrl || !this._qrSprite) return;
    if (this._qrSrc === dataUrl) return; // already loaded this exact QR
    this._qrSrc = dataUrl;
    const img = new Image();
    img.src = dataUrl;
    const decoded = img.decode ? img.decode() : Promise.resolve();
    decoded
      .then(() => Assets.load(dataUrl))
      .then((tex) => {
        // ignore if a newer QR superseded this one mid-decode, or scene torn down
        if (this._qrSrc !== dataUrl || !this._qrSprite || this._qrSprite.destroyed) return;
        tex.source.scaleMode = "nearest"; // crisp QR modules
        this._qrSprite.texture = tex;
        this._qrSprite.width = this._qrSprite.height = QR_SIZE;
      })
      .catch(() => { /* leave the white frame if decode fails */ });
  }

  // ── ROSTER DIFF (add / update / remove — never a full rebuild) ───────────────
  _syncRoster(d) {
    const players = d.players || [];
    const seen = new Set();

    // ADD new + UPDATE existing
    players.forEach((p) => {
      seen.add(p.id);
      let card = this._cards.get(p.id);
      if (!card) {
        card = new PlayerCharacter(p, this._game); // pass game id → per-game style sprite variant
        this._cards.set(p.id, card);
        this._roster.addChild(card);
        // entrance: a Couso persona runs its own spawn animation (fired inside the card
        // when its avatar is built) — don't double-animate it with the generic pop.
        if (!p.sprite) {
          card.scale.set(0.2); card.alpha = 0;
          this.track(Tweens.to(card, { alpha: 1 }, { duration: 0.2 }));
          this.track(Tweens.to(card.scale, { x: 1, y: 1 }, { duration: 0.4, ease: "back.out" }));
        }
        this.ctx.particles?.burst?.(card.x, card.y - 60, 14,
          [THEMES[this._game]?.a || "#f2b138", THEMES[this._game]?.b || "#e2654e"]);
      } else {
        card.apply(p); // diff: rebuild dino only on a real character change, toggle crown
      }
    });

    // REMOVE leavers
    for (const [id, card] of this._cards) {
      if (!seen.has(id)) {
        this._cards.delete(id);
        this.track(Tweens.to(card, { alpha: 0 }, { duration: 0.2, onComplete: () => card.destroy({ children: true }) }));
        this.track(Tweens.to(card.scale, { x: 0.2, y: 0.2 }, { duration: 0.2 }));
      }
    }

    this._layoutRoster(players);
  }

  // Organic SCATTER: players stand around the lobby like a crowd, not a spreadsheet.
  // A loose grid anchors them (so they spread out), then each gets a DETERMINISTIC
  // per-player jitter (seeded from its id → stable across roster updates, no re-jitter),
  // a slight rotation, and the band is depth-sorted by y (lower = drawn in front) so any
  // overlap reads as depth. Feet sit at each card's y.
  _layoutRoster(players) {
    const ids = players.map((p) => p.id).filter((id) => this._cards.has(id));
    const n = ids.length;
    if (!n) return;

    // anchor grid: enough columns to spread across the band, ~rectangular
    const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * (ROSTER_W / (CELL_H * 1.1))))));
    const rows = Math.ceil(n / cols);
    const colStep = ROSTER_W / cols;
    const rowStep = Math.min(CELL_H * 0.92, (BAND_H) / Math.max(1, rows)); // vertical spread, capped
    const gridH = rows * rowStep;

    ids.forEach((id, i) => {
      const card = this._cards.get(id);
      const col = i % cols;
      const row = Math.floor(i / cols);
      const inThisRow = (row === rows - 1) ? (n - row * cols) : cols; // last row may be short → re-center it
      const rowW = inThisRow * colStep;
      const rowStartX = ROSTER_LEFT + (ROSTER_W - rowW) / 2 + colStep / 2;

      // deterministic jitter from the player id (two decorrelated hashes → -1..1)
      const jx = (hash01(id, 17) * 2 - 1);
      const jy = (hash01(id, 53) * 2 - 1);
      const tx = rowStartX + col * colStep + jx * (colStep * 0.26);
      // baseline of the whole crowd, plus row offset, plus jitter; feet at this y
      const baseY = ROSTER_CY - gridH / 2 + rowStep * 0.5 + 70;
      const ty = baseY + row * rowStep + jy * (rowStep * 0.22);

      card._homeX = tx; card._homeY = ty;
      // (no card rotation here — the persona spawn animations own card.rotation and
      //  settle it to 0; a layout lean would fight them. The scatter + depth-sort give
      //  the crowd feel on their own.)

      if (card.x === 0 && card.y === 0) { card.x = tx; card.y = ty; }
      else {
        if (card._hop) { card._hop.kill?.(); card._hop = null; }
        this.track(Tweens.to(card, { x: tx, y: ty }, { duration: 0.4, ease: "power2.out" }));
      }
    });

    // depth sort: lower on screen (bigger y) draws on top, so overlaps look like a crowd
    const ordered = ids.slice().sort((a, b) => (this._cards.get(a)._homeY) - (this._cards.get(b)._homeY));
    ordered.forEach((id, z) => { const c = this._cards.get(id); if (c.parent === this._roster) this._roster.setChildIndex(c, z); });
  }

  // ── EMOTE QUEUE (server-authoritative, one-at-a-time) ───────────────────────
  // The payload's data.emote is the QUEUE HEAD {playerId,emote,seq}. We play it once,
  // then ACK with HOST.EMOTE_DONE {seq}; the server dequeues iff seq===head.seq and
  // re-pushes the next head (or null). We track _lastEmoteSeq so a re-pushed SAME head
  // (same seq) is never replayed/ACKed twice.
  _maybeEmote(d) {
    const e = d.emote;
    if (!e || typeof e.seq !== "number") return;
    if (e.seq <= this._lastEmoteSeq) return;   // stale / already handled this head
    const card = this._cards.get(e.playerId);
    if (!card) {                                // emoter not in roster — ACK so queue advances
      this._lastEmoteSeq = e.seq;
      this.ctx.send?.(HOST.EMOTE_DONE, { seq: e.seq });
      return;
    }
    this._lastEmoteSeq = e.seq;
    // a little hop while it emotes, for extra pop (tracked so _layoutRoster can kill it)
    const homeY = card._homeY ?? card.y;
    card._hop = this.track(Tweens.to(card, { y: homeY - 24 }, { duration: 0.18, ease: "power2.out" })
      .then(() => { card._hop = this.track(Tweens.to(card, { y: card._homeY ?? homeY }, { duration: 0.32, ease: "bounce.out" })); }));
    card.playEmote(e.emote, () => {
      // ACK the exact seq the TV just finished — server releases the next head (or null)
      this.ctx.send?.(HOST.EMOTE_DONE, { seq: e.seq });
    });
  }

  // ── BOTTOM READINESS PROMPT ─────────────────────────────────────────────────
  _updatePrompt(d) {
    const gt = THEMES[this._game] || theme("lobby");
    const players = d.players || [];
    const vipName = players.find((p) => p.id === d.vip)?.name || "el VIP";
    const enough = d.enough !== false;
    const need = Math.max(0, (d.minPlayers || 3) - (d.connected ?? players.filter((p) => p.connected !== false).length));
    const msg = enough
      ? `${vipName} pulsa EMPEZAR para arrancar`
      : `Faltan ${need} ${need === 1 ? "jugador" : "jugadores"} — uníos con el QR`;

    this._promptC.removeChildren().forEach((c) => c.destroy({ children: true }));

    const prompt = heading(msg, {
      font: gt.display, size: 44,
      fill: enough ? gt.b : NEUTRAL.cream, shadow: NEUTRAL.ink, shadowOffset: 3,
    });
    prompt.pivot.set(prompt.width / 2, 0);
    prompt.x = DESIGN.w / 2; prompt.y = DESIGN.h - 110;
    this._promptC.addChild(prompt);
    this._prompt = prompt;

    // red flash behind the prompt when EMPEZAR was blocked by min players (commit 613e82f)
    if (d.blocked) {
      const flash = new Graphics();
      flash.roundRect(-prompt.width / 2 - 30, -14, prompt.width + 60, 80, 18).fill({ color: hex("#e2654e"), alpha: 0 });
      flash.x = prompt.x; flash.y = prompt.y;
      this._promptC.addChildAt(flash, 0);
      this.track(Tweens.to(flash, { alpha: 0.5 }, { duration: 0.12, ease: "power2.out" })
        .then(() => this.track(Tweens.to(flash, { alpha: 0 }, { duration: 0.5, ease: "power2.in", onComplete: () => flash.destroy() }))));
    }
  }

  onCue(cue, args) {
    if (cue === "sfx") { AudioManager.cue(args?.name); return; }
    if (cue === "voice") { AudioManager.voice(args?.alias); return; }
    // a player tapped "say my phrase" → speak the persona's one-liner + speech bubble
    if (cue === "couso_line") {
      AudioManager.voice(args?.character || null);          // plays cloned-voice OGG if present, else ducks
      this._speechBubble(args?.text || "", args?.name || "", args?.character || null);
      return;
    }
  }

  // A Couso one-liner bubble: pops above the speaking persona's card (or screen center
  // if it can't be located), holds, then fades. Purely cosmetic feedback for SAY_PHRASE.
  _speechBubble(text, name, characterId) {
    if (!text) return;
    if (this._bubble) { this._bubble.destroy({ children: true }); this._bubble = null; }
    // find the speaking player's card by character id (so the bubble points at them)
    let anchor = null;
    for (const card of this._cards.values()) {
      if (card._character === characterId) { anchor = card; break; }
    }
    const W = 560;
    let tailY = 150;
    const bub = new Container();
    const body = stickerCard(W, 150, { fill: NEUTRAL.paper, radius: 22, outlineW: 6 });
    bub.addChild(body);
    const who = label((name || "").toUpperCase(), { size: 22, fill: hex("#e2654e"), font: "Lilita One" });
    who.x = 26; who.y = 16; bub.addChild(who);
    const line = new Text({
      text: `"${text}"`,
      style: new TextStyle({ fontFamily: "Nunito", fontSize: 27, fontWeight: "800", fill: hex(NEUTRAL.ink), wordWrap: true, wordWrapWidth: W - 52, lineHeight: 32 }),
    });
    line.x = 26; line.y = 50; bub.addChild(line);
    // grow the bubble body if the wrapped text is tall
    const bodyH = Math.max(150, 60 + line.height + 24);
    if (bodyH > 150) { body.destroy(); const nb = stickerCard(W, bodyH, { fill: NEUTRAL.paper, radius: 22, outlineW: 6 }); bub.addChildAt(nb, 0); tailY = bodyH; }
    // tail (sits at the bottom edge of the — possibly grown — bubble)
    const tail = new Graphics();
    tail.moveTo(W / 2 - 18, tailY).lineTo(W / 2 + 18, tailY).lineTo(W / 2, tailY + 28).closePath()
      .fill({ color: hex(NEUTRAL.paper) }).stroke({ color: hex(NEUTRAL.ink), width: 6 });
    bub.addChild(tail);

    // position: above the anchor card if found, else top-center of the roster band
    const ax = anchor ? anchor.x : (ROSTER_LEFT + ROSTER_W / 2);
    const ay = anchor ? (anchor._homeY ?? anchor.y) : ROSTER_CY;
    bub.x = Math.max(ROSTER_LEFT, Math.min(ROSTER_RIGHT - W, ax - W / 2));
    bub.y = ay - 320;
    bub.alpha = 0; bub.scale.set(0.7);
    this._promptC.addChild(bub);
    this._bubble = bub;

    this.track(Tweens.to(bub, { alpha: 1 }, { duration: 0.18 }));
    this.track(Tweens.to(bub.scale, { x: 1, y: 1 }, { duration: 0.32, ease: "back.out" }));
    // auto-dismiss after ~3.4s — a PURE delay timer (not an alpha tween, which would
    // fight the pop-in above and drag the bubble's alpha up over 3.4s).
    this.track(Tweens.delay(3.4).then(() => {
        if (this._bubble !== bub) return;
        this.track(Tweens.to(bub, { alpha: 0 }, { duration: 0.4, onComplete: () => { bub.destroy({ children: true }); if (this._bubble === bub) this._bubble = null; } }));
        this.track(Tweens.to(bub.scale, { x: 0.85, y: 0.85 }, { duration: 0.4 }));
    }));
  }

  onPhase() {}

  update(dt) {
    this._t += dt;
    // pump every visible player dino
    for (const card of this._cards.values()) card.update(dt);
    // readiness prompt pulse
    if (this._prompt) this._prompt.alpha = 0.7 + Math.sin(this._t * 3) * 0.3;
  }
}
