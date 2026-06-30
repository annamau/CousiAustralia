// LOBBY = the GAME BOARD. Left panel (title + selected-game info + ⚙ settings) and a
// RIGHT vertical carousel of the 6 game cards (auto-shrink titles so they always fit).
// Click a card → it loads into the left panel (name + desc + music preview + sneak-peek
// + JUGAR). JUGAR → host pick_game → engine morphs into the game. No QR/roster here.
import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL, THEMES } from "../../shared/theme.js";
import { stickerCard, heading, fitHeading, label } from "../core/ui.js";
import { Tweens } from "../core/tween.js";
import { AudioManager } from "../audio/AudioManager.js";
import { GameBox } from "../core/GameBox.js";
import { GAME_META, BOARD_ORDER, CHORUS_WINDOWS } from "../../shared/gameMeta.js";
import { HOST } from "../../shared/protocol.js";
import { makeJugarButton } from "../core/JugarButton.js";

const T = theme("lobby");
const N = BOARD_ORDER.length;       // 6 games
// One-line wordmark across the top now frees vertical room — lay the board out
// relative to DESIGN.h so the panel + carousel fill the screen (no big gutters).
const TITLE_Y = 40;                  // wordmark top
const TITLE_H = 150;                 // reserved band for title + underline
const CONTENT_TOP = TITLE_Y + TITLE_H + 28; // everything below the title starts here
const CONTENT_BOT = DESIGN.h - 48;   // bottom margin
const REEL_CY = (CONTENT_TOP + CONTENT_BOT) / 2; // vertical center of the board area

const LEFT_X = 56;                    // left panel x
const LEFT_W = 760;                   // left panel width
const PANEL_H = CONTENT_BOT - CONTENT_TOP; // left panel fills the content band

const BOX = 480;                     // square box size (fits the content band w/ peeks)
const BOX_X = DESIGN.w - 440;        // carousel center x (boxes centered here)
const BOX_GAP = 560;                 // vertical spacing between boxes (selected→peek)
const DOTS_X = Math.min(DESIGN.w - 44, BOX_X + BOX / 2 + 56); // breadcrumbs RIGHT of boxes

// MARCADOR ribbon (cumulative night standings) — docked in the TOP-RIGHT band, ABOVE
// the carousel mask (which starts at CONTENT_TOP-10). The wordmark is capped to the
// left of BOX_X-BOX/2-30, so this corner (x≥1210, y 40→CONTENT_TOP) is otherwise empty.
const SB_LEFT = BOX_X - BOX / 2 - 30;     // align with the carousel mask's left gridline
const SB_RIGHT = DESIGN.w - 40;
const SB_W = SB_RIGHT - SB_LEFT;
const SB_TOP = TITLE_Y;
const SB_H = CONTENT_TOP - SB_TOP - 16;   // stop short of the carousel mask top
const SB_MAX = 8;                          // cap visible players (party size); 2 rows × 4

// hex string -> {r,g,b}, and lerp+back, for the whole-screen bg morph
function toRGB(h) { const n = parseInt(h.replace("#", ""), 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }; }
function rgbHex(c) { return (Math.round(c.r) << 16) | (Math.round(c.g) << 8) | Math.round(c.b); }
function mix(a, b, t) { return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t }; }

export class LobbyScene extends Scene {
  constructor(ctx) {
    super(ctx);
    // P2b: LobbyScene is now the BOARD only (registered at SCENE.GAME_SELECT).
    // The join screen (SCENE.LOBBY) is JoinLobbyScene. Key must match the phase
    // the SceneManager routes here, or onSettled/lastTV replay + P3's board-driven
    // navigation (which reads sm.current.key) mis-target.
    this.key = "game_select";
    this._t = 0;
    this._selected = BOARD_ORDER[0];
    this._bg();
    this._titleBar();
    this._leftPanel();
    this._carousel();
    this._settings(); // hidden ⚙ overlay
    this._loadGame(this._selected);
  }

  async enter() { AudioManager.hubMusic(); }

  _bg() {
    // a solid color rect we recolor on game change (whole-screen morph) + a dot layer
    this.bgRect = new Graphics();
    this._bgRGB = toRGB(THEMES[this._selected]?.bg || T.bg);
    this.bgRect.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: rgbHex(this._bgRGB) });
    this.root.addChild(this.bgRect);
    const g = new Graphics();
    for (let i = 0; i < 50; i++) {
      const x = (i * 137.5) % DESIGN.w, y = ((i * 89) % (DESIGN.h - 60)) + 30, r = 5 + (i % 3) * 5;
      g.circle(x, y, r).fill({ color: hex([T.a, T.b, T.c][i % 3]), alpha: 0.09 });
    }
    this.root.addChild(g);
  }

  _morphBg(gid) {
    const target = toRGB(THEMES[gid]?.bg || T.bg);
    const from = { ...this._bgRGB };
    this.track(Tweens.to({ k: 0 }, { k: 1 }, {
      duration: 0.5, ease: "power2.out",
      onUpdate: (e) => {
        this._bgRGB = mix(from, target, e);
        this.bgRect.clear();
        this.bgRect.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: rgbHex(this._bgRGB) });
      },
    }));
  }

  _titleBar() {
    // one-line wide wordmark. fitHeading auto-shrinks it to span the left region
    // without overlapping the box column on the right; bar matches width.
    const MAXW = (BOX_X - BOX / 2 - 30) - LEFT_X - 24; // stop before the carousel mask
    this.title = fitHeading("The F.A.B.I.O of one Pablo: The Game",
      { font: "Lilita One", size: 132, fill: T.a, shadow: T.b, shadowOffset: 6, letterSpacing: 2 },
      MAXW, 40);
    this.title.x = LEFT_X; this.title.y = TITLE_Y; this.root.addChild(this.title);
    // accent underline sized to the fitted GLYPH width (the _main text, not the
    // shadow-padded container) so it tracks the visible letters tightly.
    const glyphW = this.title._main ? this.title._main.width : this.title.width;
    const bar = new Graphics();
    bar.roundRect(LEFT_X + 4, TITLE_Y + (this.title._fitSize || 132) * 0.96 + 8, glyphW - 8, 14, 7).fill({ color: hex(T.c) });
    this.root.addChild(bar);
    // Settings cog — moved to the BOTTOM-right corner so the top-right band is free
    // for the MARCADOR ribbon (built in _scoreboard()). Clear of the carousel boxes
    // (centered at BOX_X, bottom peek ends well above DESIGN.h) and the dots column.
    this._cog = this._cogButton();
    this._cog.x = DESIGN.w - 80; this._cog.y = DESIGN.h - 64;
    this.root.addChild(this._cog);
    // MARCADOR scoreboard ribbon (top-right, above the carousel). Additive overlay
    // that consumes the GAME_SELECT payload's `standings` in onTV().
    this._scoreboard();
  }

  _leftPanel() {
    this.panel = new Container();
    this.panel.x = LEFT_X; this.panel.y = CONTENT_TOP;
    this.root.addChild(this.panel);
  }

  // ── MARCADOR scoreboard (top-right ribbon) ────────────────────────────────
  // Cumulative night standings, fed by data.standings in onTV(). The corner band
  // is wide-but-short, so players render as compact chips in a 2-row × 4-col grid
  // (leader top-left, gold) rather than a tall vertical list. Adapted from the
  // ranking rows that used to live in JoinLobbyScene (now the marcador's home).
  _scoreboard() {
    this._sbBox = new Container();
    this.root.addChild(this._sbBox);

    // Static frame + "MARCADOR" tab (built once; only the rows re-render).
    const frame = new Graphics();
    frame.roundRect(SB_LEFT, SB_TOP, SB_W, SB_H, 18)
      .fill({ color: hex(T.surface), alpha: 0.55 })
      .stroke({ color: hex(T.a), width: 4 });
    this._sbBox.addChild(frame);

    const tab = heading("MARCADOR", { font: "Lilita One", size: 30, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 3 });
    tab.x = SB_LEFT + 18; tab.y = SB_TOP + 10;
    this._sbBox.addChild(tab);
    this._sbTabBottom = SB_TOP + 10 + (tab.height || 34);

    // Rows live in their own child layer so a re-push just clears+rebuilds them.
    this._sbRows = new Container();
    this._sbBox.addChild(this._sbRows);
    this._sbTweens = [];

    this._renderStandings(this._lastStandings || []);
  }

  // Render (or re-render) the standings chips. standings rows are the server's
  // _buildStandings shape: {id, name, score, color, isPablo}, already sorted desc.
  _renderStandings(standings) {
    if (!this._sbRows) return;
    // Kill any in-flight chip tweens BEFORE destroying their targets (a rapid second
    // push within the stagger could otherwise drive a tween onto a dead Container).
    if (this._sbTweens) for (const tw of this._sbTweens) tw?.kill?.();
    this._sbTweens = [];
    this._sbRows.removeChildren().forEach((c) => c.destroy({ children: true }));

    const rows = (standings || []).slice(0, SB_MAX);
    const padX = 18;
    const rowsTop = this._sbTabBottom + 6;
    const gridBot = SB_TOP + SB_H - 12;

    if (!rows.length) {
      // First visit to the board (before any game) — empty standings. Show a tasteful
      // hint instead of a blank panel.
      const hint = label("Aún sin puntos · el marcador se llena al jugar", { size: 22, fill: NEUTRAL.cream2, weight: "600" });
      hint.style.wordWrap = true; hint.style.wordWrapWidth = SB_W - padX * 2;
      hint.x = SB_LEFT + padX; hint.y = rowsTop + 4;
      this._sbRows.addChild(hint);
      return;
    }

    // 2-col grid (fill top→bottom per column). With ≤4 players use a single column
    // of wider chips; otherwise two columns. Leader (idx 0) is top-left.
    const cols = rows.length > 4 ? 2 : 1;
    const perCol = Math.ceil(rows.length / cols);
    const colGap = 14;
    const chipW = (SB_W - padX * 2 - colGap * (cols - 1)) / cols;
    const rowGap = 8;
    const chipH = Math.min(46, (gridBot - rowsTop - rowGap * (perCol - 1)) / perCol);

    // Hide the leader's score until at least one game has scored (avoids a wall of 0s).
    const allZero = rows.every((r) => !(r.score));

    rows.forEach((r, i) => {
      const col = Math.floor(i / perCol);
      const rowInCol = i % perCol;
      const cx = SB_LEFT + padX + col * (chipW + colGap);
      const cy = rowsTop + rowInCol * (chipH + rowGap);
      const isLeader = i === 0;

      const chip = new Container();
      chip.x = cx; chip.y = cy;

      const bg = new Graphics();
      bg.roundRect(0, 0, chipW, chipH, 10)
        .fill({ color: hex(T.bg), alpha: 0.7 })
        .stroke({ color: isLeader ? hex("#f2c14e") : hex(NEUTRAL.ink), width: isLeader ? 4 : 2 });
      chip.addChild(bg);

      // rank number
      const rank = label("#" + (i + 1), { size: 22, fill: isLeader ? "#f2c14e" : NEUTRAL.cream2, font: "Lilita One" });
      rank.x = 12; rank.y = (chipH - rank.height) / 2;
      chip.addChild(rank);

      // color dot
      const dot = new Graphics();
      const dotX = 12 + (rank.width || 24) + 12;
      dot.circle(dotX + 8, chipH / 2, 9).fill({ color: hex(r.color || T.a) }).stroke({ color: hex(NEUTRAL.ink), width: 2 });
      chip.addChild(dot);

      // score in a FIXED right-hand lane (right-aligned within it) so the name's clip
      // is consistent regardless of digit count and never collides with the number.
      const SCORE_LANE = 78;
      const scoreStr = allZero ? "—" : String(r.score || 0);
      const scoreTxt = label(scoreStr, { size: 26, fill: T.a, font: "Lilita One" });
      scoreTxt.anchor?.set?.(1, 0.5);
      scoreTxt.x = chipW - 12; scoreTxt.y = chipH / 2;
      chip.addChild(scoreTxt);

      // name (★ for Pablo), hard-clipped to the lane between the dot and the score lane
      const nameX = dotX + 24;
      const nameRight = chipW - SCORE_LANE; // names never enter the score lane
      const nameMaxW = nameRight - nameX;
      const nameStr = (r.isPablo ? "★ " : "") + (r.name || "?");
      const nameTxt = label(nameStr, { size: 24, fill: NEUTRAL.cream, weight: "800" });
      nameTxt.x = nameX; nameTxt.y = (chipH - nameTxt.height) / 2;
      if (nameMaxW > 24) {
        const m = new Graphics();
        m.rect(nameX, 0, nameMaxW, chipH).fill(0xffffff);
        chip.addChild(m); nameTxt.mask = m;
      }
      chip.addChild(nameTxt);

      // staggered fade/slide-in (keep handles so a rebuild can kill them first)
      chip.alpha = 0; chip.x = cx - 18;
      const tw = this.track(Tweens.to(chip, { alpha: 1, x: cx }, { duration: 0.28, ease: "power2.out", delay: i * 0.05 }));
      this._sbRows.addChild(chip);
      this._sbTweens.push(tw);
    });
  }

  _loadGame(gid) {
    this._selected = gid;
    const meta = GAME_META[gid], gt = THEMES[gid] || T;
    // P4: loop just this game's CHORUS while it's highlighted on the board (the hook),
    // not the whole ~2.5-min song. The window is a {start,end} pair from gameMeta.
    AudioManager.music(gid, CHORUS_WINDOWS[gid]);
    this.panel.removeChildren().forEach((c) => c.destroy());

    // The card is WIDE — it spans from the left margin to a margin short of the carousel
    // so the outline ENCLOSES every inner component (title, desc, the wide preview, JUGAR).
    // Title/desc still wrap at the original narrower column for readability.
    const PEEK_X = 44;
    const PEEK_RIGHT = (BOX_X - BOX / 2 - 30) - 40 - LEFT_X; // stop ~40px short of the boxes
    const pw = PEEK_RIGHT + 44;          // card right edge = preview right edge + padding
    const ph = PANEL_H;
    const textW = LEFT_W;                 // title/desc wrap within the original column width
    const card = stickerCard(pw, ph, { fill: gt.bg, radius: 26, outlineW: 7 });
    this.panel.addChild(card);
    const nm = fitHeading(meta.name, { font: gt.display, size: 88, fill: gt.a, shadow: NEUTRAL.ink, shadowOffset: 5 }, textW - 80);
    nm.x = 44; nm.y = 36; card.addChild(nm);
    // (no "antes <original>" line — removed per LOBBY rework §2)
    const desc = label(meta.desc, { size: 34, fill: gt.text, weight: "800" });
    desc.style.wordWrap = true; desc.style.wordWrapWidth = textW - 88; desc.style.lineHeight = 46;
    desc.x = 44; desc.y = 36 + (nm._fitSize || 88) + 28; card.addChild(desc);
    // sneak-peek band — a WIDE horizontal area inside the widened card. Holds the looping
    // game-PREVIEW video (preview_{gid}.mp4) when present, else the placeholder filmstrip.
    // Taller than before so the video is actually watchable; sits between the desc and JUGAR.
    const peekW = PEEK_RIGHT - PEEK_X;
    const peekY = Math.min(ph - 360, desc.y + desc.height + 28);
    const peekH = (ph - 132) - peekY - 24; // fill down to ~the JUGAR row, with a margin
    const peek = this._sneakPeek(gt, peekW, peekH);
    peek.x = PEEK_X; peek.y = peekY; card.addChild(peek);
    this._previewPlaceholder = peek; // the video hides this filmstrip once it loads
    // try the looping preview video on top of the filmstrip (falls back to it if absent).
    this._loadPreviewVideo(gid, card, PEEK_X, peekY, peekW, peekH, gt);
    // JUGAR — per-game press effect (see JugarButton.js)
    const btn = makeJugarButton(gt, {
      track: (t) => this.track(t),
      particles: this.ctx.particles,
      onFire: (g) => this.ctx.send?.(HOST.PICK_GAME, { game: g }),
      gid,
    });
    btn.x = (textW - 320) / 2; btn.y = ph - 132; card.addChild(btn); // centered under the text column

    // morph-in pop
    card.alpha = 0; card.scale.set(0.96);
    this.track(Tweens.to(card, { alpha: 1 }, { duration: 0.18 }));
    this.track(Tweens.to(card.scale, { x: 1, y: 1 }, { duration: 0.28, ease: "back.out" }));
    // the breakout preview strip fades in alongside the card
    peek.alpha = 0;
    this.track(Tweens.to(peek, { alpha: 1 }, { duration: 0.22, delay: 0.04 }));

    // roll the box reel to this game + morph the whole-screen bg + dots
    const idx = BOARD_ORDER.indexOf(gid);
    if (this._boxes) this._layoutReel(idx);
    if (this.bgRect) this._morphBg(gid);
    if (this._dotG) this._drawDots(idx);
  }

  _sneakPeek(gt, w, h) {
    const c = new Container();
    const frame = new Graphics();
    frame.roundRect(0, 0, w, h, 14).fill({ color: hex(gt.surface) }).stroke({ color: hex(NEUTRAL.ink), width: 4 });
    c.addChild(frame);
    // Filmstrip tiles. The strip is now a WIDE horizontal band, so scale the tile
    // count with width (~150px per tile) instead of a fixed 4 — keeps the preview
    // reading as a row of frames rather than a few stretched blocks.
    const pad = 24, gap = 16;
    const tiles = Math.max(4, Math.round((w - pad * 2 + gap) / 166));
    const tw = (w - pad * 2 - gap * (tiles - 1)) / tiles;
    for (let i = 0; i < tiles; i++) {
      const g = new Graphics();
      g.roundRect(pad + i * (tw + gap), 24, tw, h - 48, 10).fill({ color: hex([gt.a, gt.b, gt.c][i % 3]), alpha: 0.85 }).stroke({ color: hex(NEUTRAL.ink), width: 3 });
      c.addChild(g);
    }
    const lbl = label("vista previa", { size: 20, fill: gt.c });
    lbl.x = w - lbl.width - 14; lbl.y = h - 28; c.addChild(lbl);
    return c;
  }

  // Looping game-preview video for the selected card. Tries /assets/video/preview_{gid}.mp4
  // (muted + loop); on ready it covers the peek band (cropped via a mask) and hides the
  // placeholder filmstrip. On error/absence the filmstrip stays. The detached <video> is
  // torn down on game change + scene exit (Pixi destroys the sprite, not the element).
  // Video texture pattern mirrors CeremonyScene/IntroScene. (region is card-local x/y.)
  _loadPreviewVideo(gid, card, x, y, w, h, gt) {
    this._destroyPreviewVideo(); // a new selection replaces the previous preview
    const vid = document.createElement("video");
    vid.muted = true; vid.defaultMuted = true;     // board has its own music; no audio bus collision
    vid.playsInline = true; vid.setAttribute("playsinline", "");
    vid.loop = true; vid.preload = "auto"; vid.crossOrigin = "anonymous";
    this._previewVideo = vid;
    this._previewGid = gid;

    const onReady = () => {
      if (this._previewVideo !== vid || this.root.destroyed) return;
      if (this._previewSprite) return;
      try {
        const tex = Texture.from(vid);
        const spr = new Sprite(tex);
        // COVER-fit into the band (fill + crop), then mask to the rounded band rect.
        const vw = vid.videoWidth || 16, vh = vid.videoHeight || 9;
        const s = Math.max(w / vw, h / vh);
        spr.width = vw * s; spr.height = vh * s;
        spr.x = x + (w - spr.width) / 2; spr.y = y + (h - spr.height) / 2;
        const mask = new Graphics();
        mask.roundRect(x, y, w, h, 14).fill({ color: 0xffffff });
        spr.mask = mask;
        const frame = new Graphics(); // re-draw the ink border on top so it frames the video
        frame.roundRect(x, y, w, h, 14).stroke({ color: hex(NEUTRAL.ink), width: 4 });
        spr.alpha = 0;
        card.addChild(mask, spr, frame);
        this._previewSprite = spr; this._previewMask = mask; this._previewFrame = frame;
        // hide the placeholder filmstrip under it
        if (this._previewPlaceholder) this._previewPlaceholder.visible = false;
        vid.play().catch(() => {});
        this.track(Tweens.to(spr, { alpha: 1 }, { duration: 0.25 }));
      } catch { this._destroyPreviewVideo(); }
    };
    const onError = () => { if (this._previewVideo === vid) this._destroyPreviewVideo(); };
    vid.addEventListener("loadeddata", onReady, { once: true });
    vid.addEventListener("canplay", onReady, { once: true });
    vid.addEventListener("error", onError, { once: true });
    vid.src = `/assets/video/preview_${gid}.mp4`;
    try { vid.load(); } catch {}
  }

  _destroyPreviewVideo() {
    if (this._previewSprite) { try { this._previewSprite.destroy(); } catch {} this._previewSprite = null; }
    if (this._previewMask) { try { this._previewMask.destroy(); } catch {} this._previewMask = null; }
    if (this._previewFrame) { try { this._previewFrame.destroy(); } catch {} this._previewFrame = null; }
    if (this._previewVideo) {
      const v = this._previewVideo; this._previewVideo = null;
      try { v.pause(); } catch {}
      try { v.removeAttribute("src"); v.srcObject = null; v.load(); } catch {}
    }
  }

  async exit() {
    this._destroyPreviewVideo();
    await super.exit();
  }

  _carousel() {
    // a vertical reel of square board-boxes centered at BOX_X; the selected one is big
    // & centered, neighbors peek above/below. Scroll/click rolls the reel. The reel is
    // an ENDLESS wheel: boxes are positioned by shortest signed ring-distance (§4).
    this.reel = new Container();
    this.reel.x = BOX_X; this.reel.y = REEL_CY;
    this.root.addChild(this.reel);
    // clip the reel to the content band so peek boxes never bleed into the title above
    const mask = new Graphics();
    mask.rect(BOX_X - BOX / 2 - 30, CONTENT_TOP - 10, BOX + 60, CONTENT_BOT - CONTENT_TOP + 20).fill(0xffffff);
    this.root.addChild(mask);
    this.reel.mask = mask;
    this._boxes = [];
    BOARD_ORDER.forEach((gid, i) => {
      const box = new GameBox(gid, BOX);
      box.pivot.set(BOX / 2, BOX / 2); // center the box on its position
      box._slot = i;
      box.eventMode = "static"; box.cursor = "pointer";
      // P3 BUG 1 FIX: tapping a box is an explicit pick (same as JUGAR). Send
      // HOST.PICK_GAME so the server owns the selection; do NOT call _loadGame
      // locally (would desync room.boardIndex from the TV visible state).
      box.on("pointertap", () => this.ctx.send?.(HOST.PICK_GAME, { game: gid }));
      this.reel.addChild(box);
      this._boxes.push({ gid, box });
    });
    this._layoutReel(BOARD_ORDER.indexOf(this._selected), true);

    // ▲▼ buttons + scroll wheel to roll
    this._arrow("up", -1, -(BOX_GAP / 2 + 40));
    this._arrow("down", 1, BOX_GAP / 2 + 40);
    this.root.eventMode = "static";
    this.root.on("wheel", (e) => {
      const dir = (e.deltaY || e.nativeEvent?.deltaY || 0) > 0 ? 1 : -1;
      this._roll(dir);
    });

    // breadcrumb dots (RIGHT of the boxes now — §5)
    this.dots = new Container();
    this.dots.x = DOTS_X; this.dots.y = REEL_CY - (N - 1) * 34 / 2;
    this.root.addChild(this.dots);
    this._dotG = [];
    BOARD_ORDER.forEach((gid, i) => {
      const d = new Graphics(); d.y = i * 34;
      this.dots.addChild(d); this._dotG.push(d);
    });
    this._drawDots(BOARD_ORDER.indexOf(this._selected));
  }

  _arrow(name, dir, y) {
    const c = new Container(); c.x = BOX_X; c.y = REEL_CY + y;
    const g = new Graphics();
    g.roundRect(-44, -32, 88, 64, 14).fill({ color: hex(T.surface) }).stroke({ color: hex(T.a), width: 4 });
    const tri = new Graphics();
    if (dir < 0) tri.moveTo(0, -12).lineTo(-16, 10).lineTo(16, 10).closePath().fill({ color: hex(T.a) });
    else tri.moveTo(0, 12).lineTo(-16, -10).lineTo(16, -10).closePath().fill({ color: hex(T.a) });
    c.addChild(g, tri);
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointertap", () => this._roll(dir));
    this.root.addChild(c);
  }

  _roll(dir) {
    // P3 BUG 1 FIX: the server owns the highlight index. Send a nav intent;
    // the server's selectedIndex push (via onTV) drives the carousel.
    // Do NOT move _selected locally — that would desync room.boardIndex from
    // the TV, making BOARD_PICK fire the wrong game.
    // dir<0 = _arrow("up",-1,...) = scroll up; dir>0 = scroll down.
    this.ctx.send?.(HOST.BOARD_NAV, { dir: dir < 0 ? "up" : "down" });
  }

  // Endless-wheel layout: each box sits at its SHORTEST signed distance from the
  // selected index around the ring of N. So the box just "before" the selected one
  // (which may be the last game) peeks ABOVE at the seam, and the one "after" peeks
  // BELOW — the wheel has no start/end. selected = big+center; ±1 neighbors peek.
  _layoutReel(selIdx, instant = false) {
    this._boxes.forEach(({ box }, i) => {
      let rel = i - selIdx;                 // raw offset
      // wrap into [-N/2, N/2] → shortest way around the ring (e.g. with N=6, rel 5→-1)
      rel = ((rel % N) + N) % N;
      if (rel > N / 2) rel -= N;            // 5→-1, 4→-2, ... so wrapped neighbor peeks
      const targetY = rel * BOX_GAP;
      const sel = rel === 0;
      const targetScale = sel ? 1 : 0.62;
      const targetAlpha = Math.abs(rel) <= 1 ? (sel ? 1 : 0.5) : 0; // only neighbors peek
      if (instant) {
        box.y = targetY; box.scale.set(targetScale); box.alpha = targetAlpha;
      } else {
        // seam fix: a box entering the visible band (e.g. wrapping from below to the
        // top peek) is hidden, so snap it just beyond the entry edge first — it pops
        // in from the right side instead of streaking across the whole reel.
        if (box.alpha < 0.05 && targetAlpha > 0) box.y = Math.sign(rel || 1) * BOX_GAP * 2;
        this.track(Tweens.to(box, { y: targetY, alpha: targetAlpha }, { duration: 0.45, ease: "back.out" }));
        this.track(Tweens.to(box.scale, { x: targetScale, y: targetScale }, { duration: 0.45, ease: "back.out" }));
      }
      box.zIndex = sel ? 10 : 1;
    });
    this.reel.sortableChildren = true;
  }

  _drawDots(selIdx) {
    this._dotG.forEach((d, i) => {
      d.clear();
      const sel = i === selIdx;
      d.circle(0, 0, sel ? 11 : 7).fill({ color: hex(sel ? THEMES[BOARD_ORDER[i]].a : NEUTRAL.cream2), alpha: sel ? 1 : 0.5 });
    });
  }

  _cogButton() {
    const c = new Container();
    const g = new Graphics();
    g.circle(0, 0, 30).fill({ color: hex(T.surface) }).stroke({ color: hex(T.a), width: 4 });
    // simple gear teeth
    for (let a = 0; a < 8; a++) { const ang = (a / 8) * Math.PI * 2; g.rect(Math.cos(ang) * 28 - 4, Math.sin(ang) * 28 - 4, 8, 8).fill({ color: hex(T.a) }); }
    g.circle(0, 0, 12).fill({ color: hex(T.bg) });
    c.addChild(g);
    c.eventMode = "static"; c.cursor = "pointer";
    c.on("pointertap", () => this._toggleSettings());
    return c;
  }

  _settings() {
    this.settingsLayer = new Container();
    this.settingsLayer.visible = false;
    this.root.addChild(this.settingsLayer);
    const dim = new Graphics(); dim.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(NEUTRAL.ink), alpha: 0.6 });
    dim.eventMode = "static"; dim.on("pointertap", () => this._toggleSettings());
    this.settingsLayer.addChild(dim);
    const pw = 700, ph = 560;
    const card = stickerCard(pw, ph, { fill: T.surface, radius: 26, outlineW: 7 });
    card.x = (DESIGN.w - pw) / 2; card.y = (DESIGN.h - ph) / 2;
    this.settingsLayer.addChild(card);
    const tl = heading("AJUSTES", { font: "Lilita One", size: 64, fill: T.a, shadow: NEUTRAL.ink, shadowOffset: 4 });
    tl.x = 40; tl.y = 30; card.addChild(tl);
    // sliders
    this._musicSlider = this._slider(card, 130, "Música", AudioManager.getMusicVolume(), (v) => AudioManager.setMusicVolume(v));
    this._sfxSlider = this._slider(card, 230, "Efectos", AudioManager.getSfxVolume(), (v) => AudioManager.setSfxVolume(v));
    // fullscreen toggle
    const fs = this._textButton(card, 40, 330, "Pantalla completa (F)", () => { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el); });
    // player count (updated via setRoster)
    this._playersTxt = label("Jugadores: 0", { size: 34, fill: NEUTRAL.cream }); this._playersTxt.x = 40; this._playersTxt.y = 420; card.addChild(this._playersTxt);
    // credits
    const cr = label("Créditos: fuentes OFL (Google Fonts) · dinos por ArksDigital (CC-BY) · SFX/música CC0", { size: 20, fill: NEUTRAL.cream2 });
    cr.style.wordWrap = true; cr.style.wordWrapWidth = pw - 80; cr.x = 40; cr.y = 470; card.addChild(cr);
  }

  _slider(card, y, name, value, onChange) {
    const x = 40, w = 560, h = 22;
    const lbl = label(name, { size: 30, fill: NEUTRAL.cream }); lbl.x = x; lbl.y = y - 40; card.addChild(lbl);
    const track = new Graphics(); track.roundRect(x, y, w, h, h / 2).fill({ color: hex(NEUTRAL.ink), alpha: 0.4 }).stroke({ color: hex(NEUTRAL.ink), width: 3 }); card.addChild(track);
    const fill = new Graphics(); card.addChild(fill);
    const knob = new Graphics(); knob.circle(0, 0, 22).fill({ color: hex(T.a) }).stroke({ color: hex(NEUTRAL.ink), width: 4 }); knob.y = y + h / 2; card.addChild(knob);
    const draw = (v) => { fill.clear(); fill.roundRect(x, y, Math.max(h, w * v), h, h / 2).fill({ color: hex(T.a) }); knob.x = x + w * v; };
    draw(value);
    const set = (gx) => { const local = card.toLocal({ x: gx, y: 0 }); let v = (local.x - x) / w; v = Math.max(0, Math.min(1, v)); draw(v); onChange(v); };
    let drag = false;
    knob.eventMode = "static"; track.eventMode = "static"; knob.cursor = "pointer";
    track.on("pointertap", (e) => set(e.global.x));
    knob.on("pointerdown", () => { drag = true; });
    this.root.eventMode = "static";
    this.root.on("globalpointermove", (e) => { if (drag) set(e.global.x); });
    this.root.on("pointerup", () => { drag = false; });
    return { draw };
  }

  _textButton(card, x, y, text, onTap) {
    const c = new Container(); c.x = x; c.y = y;
    const t = label(text, { size: 30, fill: T.c, font: "Lilita One" }); c.addChild(t);
    c.eventMode = "static"; c.cursor = "pointer"; c.on("pointertap", onTap);
    card.addChild(c); return c;
  }

  _toggleSettings() {
    this.settingsLayer.visible = !this.settingsLayer.visible;
  }
  openSettings() { this.settingsLayer.visible = true; }

  // server still broadcasts roster; show the count in settings
  setRoster(players) {
    this._roster = players || [];
    if (this._playersTxt) this._playersTxt.text = "Jugadores: " + this._roster.filter((p) => p.connected !== false).length;
  }
  setCode() {} setQR() {}

  /** Receive the GAME_SELECT TV payload from the server (via main.js applyTV → sm.onTV).
   *  P3: consume selectedIndex to drive the board highlight from the server's boardIndex. */
  onTV(data) {
    if (data && typeof data.selectedIndex === "number") {
      const idx = data.selectedIndex;
      if (idx >= 0 && idx < N && BOARD_ORDER[idx] !== this._selected) {
        this._loadGame(BOARD_ORDER[idx]);
      }
    }
    if (data && data.players) this.setRoster(data.players);
    // P3 BUG 2 FIX: do NOT call setRoster(standings) — standings fields differ
    // (no `connected` field) and would overwrite the roster + miscount players.
    // standings drives the MARCADOR ribbon ONLY (kept separate from the roster).
    if (data && Array.isArray(data.standings)) this.setStandings(data.standings);
  }

  /** Update the MARCADOR ribbon. standings = server _buildStandings shape
   *  ({id, name, score, color, isPablo}, sorted score desc). Stored so a later
   *  re-entry / replay re-renders without a fresh payload. */
  setStandings(standings) {
    this._lastStandings = standings || [];
    this._renderStandings(this._lastStandings);
  }

  update(dt) {
    this._t += dt;
    const s = 1 + Math.sin(this._t * 1.3) * 0.01;
    this.title.scale.set(s);
    if (this._cog) this._cog.rotation += dt * 0.4;
    // animate the selected box's dino (and peeking neighbors)
    if (this._boxes) for (const { box } of this._boxes) if (box.alpha > 0.1) box.update(dt);
  }
}
