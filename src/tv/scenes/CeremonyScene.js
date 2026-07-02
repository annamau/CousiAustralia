// CeremonyScene — the end-of-night finale, staged as PIXAR-STYLE MOVIE CREDITS in
// three columns:
//   LEFT   — compact winner declaration ("MEJOR COUSO DE LA NOCHE" + name + character +
//            score) with the full final leaderboard below it, on screen the whole time.
//   MIDDLE — an upward-scrolling film-credits roll (crew credits in roast mode, with the
//            night's award callouts interspersed every few blocks), masked to a band,
//            looping after a pause once it fully clears.
//   RIGHT  — a video queue: the winner's victory clip first (/assets/video/win_{sprite}.mp4),
//            then every LOSER's crying clip (/assets/video/lose_{sprite}.mp4) in standings
//            order, 5s gap between clips, looping from the top when exhausted. All muted —
//            the "credits" music track is the only audio.
//
// ENGINE RULE (hard): EVERY animation goes through the custom Tweens engine
// (Tweens.to / Tweens.delay) — NEVER requestAnimationFrame / setTimeout (a backgrounded
// tab throttles rAF and freezes it). EVERY tween/delay is this.track(...)'d so the
// Scene's exit() kills it. The credits SCROLL itself is plain per-frame motion driven
// from update(dt) (a constant px/sec climb), the natural fit for an open-ended scroll.
// VISIBILITY GOTCHA (bit us before): nothing starts at alpha=0 with a long-delayed
// fade-in — the enter()/onTV() double-render path can strand delayed tweens. Everything
// spawns VISIBLE.
//
// Payload (S2C.TV {scene:"ceremony", data}):
//   { standings: [{ id, name, character, score, isPablo, color, tie }], winnerId,
//     awards: [{ key, title, subtitle, winnerId, winnerName, value, kind }],
//     nightStats: [{ id, name, stats: {statKey: number} }] | null }   ← raw night digest;
//     rendered as "métrica de la noche" one-liners interleaved through the roll.
// Read in BOTH enter(data) AND onTV(data) — the onSettled replay path (after the black
// wipe-in) delivers via onTV, so neither alone is enough. A _renderedKey guard makes the
// build idempotent: the same payload never double-builds; a genuinely new one rebuilds clean.

import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL } from "../../shared/theme.js";
import { fitHeading, heading, label } from "../core/ui.js";
import { Tweens } from "../core/tween.js";
import { characterById } from "../../shared/characters.js";
import { showSpeechBubble } from "../core/SpeechBubble.js";
import { AudioManager } from "../audio/AudioManager.js";
import { HOST, CUE } from "../../shared/protocol.js";

const T = theme("lobby");
const GOLD = "#f2c14e";

// ── layout (1920×1080 design space) ──────────────────────────────────────────
const LEFT_X = 50, LEFT_W = 520;                       // winner + leaderboard column
const CRED_X = 640, CRED_W = 620;                      // credits roll column
const CRED_TOP = 60, CRED_BOTTOM = 1020;               // masked scroll band
const VID_X = 1330, VID_W = 540, VID_TOP = 140, VID_H = 680; // video queue box

const SCROLL_SPEED = 52;   // px/sec — steady readable film-credits climb
const CREDITS_LOOP_PAUSE = 3;  // s of black between roll loops
const QUEUE_GAP = 5;       // s between video clips (also the skip delay on a 404)
const CREDITS_SONG_S = 171.9;  // Credits v1.mp3 — one full roll pass should cover it
const STAT_COLOR = "#7fd8c8";  // cool teal for the "métrica de la noche" one-liners

// ── "métrica de la noche" roast templates (one per recorded stat key) ─────────
// Unknown/future keys are skipped silently; a 0/undefined value skips the line.
const plural = (v, one, many) => (v === 1 ? one : many);
const STAT_TPL = {
  lieFools: (n, v) => `${n} coló sus mentiras ${v} ${plural(v, "vez", "veces")}`,
  truthFinds: (n, v) => `${n} cazó la verdad ${v} ${plural(v, "vez", "veces")}`,
  trampas: (n, v) => `${n} picó en ${v} ${plural(v, "trampa", "trampas")}`,
  perfectOrders: (n, v) => `${n} clavó ${v} ${plural(v, "orden perfecto", "órdenes perfectos")}`,
  orderError: (n, v) => `${n} descolocó ${v} ${plural(v, "bloque", "bloques")} en total`,
  worstOrderError: (n, v) => `el mayor desastre ordenando: ${n} (${v} ${plural(v, "bloque", "bloques")} mal de una)`,
  roundsAdvanced: (n, v) => `${n} avanzó ${v} ${plural(v, "ronda", "rondas")} en el cuadro`,
  betWinnings: (n, v) => `${n} se embolsó ${v} ${plural(v, "moneda", "monedas")} apostando`,
  firstRoundOuts: (n, v) => `${n} cayó a la primera ${v} ${plural(v, "vez", "veces")}`,
  twistVotes: (n, v) => `las perrerías de ${n} se llevaron ${v} ${plural(v, "voto", "votos")}`,
  gotBuried: (n, v) => `a ${n} le enterraron su inocencia ${v} ${plural(v, "vez", "veces")}`,
  splitDistance: (n, v) => `${n} partió la sala quedándose a ${v} ${plural(v, "punto", "puntos")} del empate`,
  landslidePct: (n, v) => `el mayor consenso contra alguien: ${v}% (gracias, ${n})`,
  shirtVotes: (n, v) => `los dibujos de ${n} arrasaron con ${v} ${plural(v, "voto", "votos")}`,
  sloganVotes: (n, v) => `los eslóganes de ${n} sumaron ${v} ${plural(v, "voto", "votos")}`,
  zeroVoteShirts: (n, v) => `${n} fabricó ${v} ${plural(v, "camiseta", "camisetas")} que no votó NADIE`,
};

// FNV-1a — the deterministic "shuffle" key for stat lines (NO Math.random: the
// render must stay idempotent under the _renderedKey guard).
const fnv = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

export class CeremonyScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "ceremony";
    this._t = 0;
    this._renderedKey = null; // payload signature already built (idempotency guard)
    this._video = null;       // CURRENT queue HTMLVideoElement — cleaned up in exit()
    this._videoSprite = null; // its Pixi sprite (right-column box)
    this._queue = [];         // [{ name, charName, src }] — winner first, then losers
    this._queueGen = 0;       // generation token: stale ended/error/ready handlers no-op
    this._scrolling = false;  // true while the credits column climbs

    // pitch-black backdrop.
    const g = new Graphics();
    g.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(NEUTRAL.ink) });
    this.root.addChild(g);

    // layered containers (back→front): left panel, credits roll, video queue, fx/hint.
    this.panelLayer = new Container(); this.root.addChild(this.panelLayer);
    this.creditsLayer = new Container(); this.root.addChild(this.creditsLayer);
    this.videoLayer = new Container(); this.root.addChild(this.videoLayer);
    this.fxLayer = new Container(); this.fxLayer.zIndex = 100; this.root.addChild(this.fxLayer);
  }

  // BOTH paths read the payload. enter() covers the immediate handoff; onTV() covers the
  // onSettled replay after the black wipe-in (GAME_SCENES excludes us, so we DO get it).
  async enter(data) {
    // dedicated end-credits track (Credits v1.mp3, registered in AudioManager as "credits").
    AudioManager.music("credits");
    this._render(data);
  }

  onTV(data) { this._render(data); }

  // ── BUILD (idempotent) ───────────────────────────────────────────────────────
  _render(data) {
    if (!data || !Array.isArray(data.standings)) return;
    const key = JSON.stringify({
      s: data.standings.map((p) => [p.id, p.score]), w: data.winnerId,
      a: Array.isArray(data.awards) ? data.awards.map((x) => x && x.key) : null,
      n: Array.isArray(data.nightStats) ? data.nightStats.map((p) => p && [p.id, p.stats]) : null,
    });
    if (key === this._renderedKey) return;
    this._renderedKey = key;

    this._teardownVisual();

    const standings = data.standings;
    const winnerId = data.winnerId || null;
    const winner = standings.find((p) => p.id === winnerId) || standings[0] || null;

    if (!winner) {
      const note = label("Sin jugadores esta noche…", { size: 44, fill: NEUTRAL.cream2 });
      note.anchor?.set?.(0.5);
      note.x = DESIGN.w / 2; note.y = DESIGN.h / 2;
      this.fxLayer.addChild(note);
      this._addHostHint();
      this._armSafetyFallback();
      return;
    }

    AudioManager.cue(CUE.WIN_FANFARE);
    this._buildWinnerPanel(standings, winner);
    this._buildCredits(data.awards || [], data.nightStats || null);
    this._buildVideoQueue(standings, winner);

    // winner one-liner, ducked under the credits music, a beat after the roll starts.
    // KEPT: it's a single 3-4s voice line at the top of a multi-minute sequence — it
    // doesn't fight the music bed any more than in-game voice lines do.
    const persona = winner.character ? characterById(winner.character) : null;
    AudioManager.voice(winner.character || null);
    this.track(Tweens.delay(0.8)).then(() => {
      if (this.root.destroyed) return;
      showSpeechBubble({
        text: (persona && persona.oneliner) || "¡El mejor Couso de la noche, cabrones!",
        name: winner.name || "",
        layer: this.fxLayer,
        track: (t) => this.track(t),
      });
    });

    this._addHostHint();
    this._armSafetyFallback();
  }

  // ── LEFT: winner declaration + full final leaderboard (always on screen) ──────
  _buildWinnerPanel(standings, winner) {
    const col = new Container();
    col.x = LEFT_X;
    let y = 90;

    const persona = winner.character ? characterById(winner.character) : null;

    const title = fitHeading("MEJOR COUSO DE LA NOCHE", { font: "Lilita One", size: 44, fill: T.a, shadow: T.b, shadowOffset: 4 }, LEFT_W, 26);
    title.pivot.set(title.width / 2, 0); title.x = LEFT_W / 2; title.y = y; col.addChild(title);
    y += title.height + 26;

    const champName = fitHeading((winner.isPablo ? "★ " : "") + (winner.name || "—"), { font: "Lilita One", size: 62, fill: GOLD, shadow: NEUTRAL.ink, shadowOffset: 5 }, LEFT_W, 34);
    champName.pivot.set(champName.width / 2, 0); champName.x = LEFT_W / 2; champName.y = y; col.addChild(champName);
    y += champName.height + 12;

    if (persona && persona.name) {
      const charLine = label(persona.name, { size: 28, fill: NEUTRAL.cream2, weight: "800" });
      charLine.pivot.set(charLine.width / 2, 0); charLine.x = LEFT_W / 2; charLine.y = y; col.addChild(charLine);
      y += charLine.height + 10;
    }

    const scoreLine = heading(`${winner.score ?? 0} puntos`, { font: "Lilita One", size: 36, fill: NEUTRAL.cream, shadowOffset: 2 });
    scoreLine.pivot.set(scoreLine.width / 2, 0); scoreLine.x = LEFT_W / 2; scoreLine.y = y; col.addChild(scoreLine);
    y += scoreLine.height + 44;

    // subtle scale-pop flourish on the champion name (visible from frame one — no fades).
    champName.scale.set(0.85);
    this.track(Tweens.to(champName.scale, { x: 1, y: 1 }, { duration: 0.6, ease: "back.out" }));

    // divider
    const div = new Graphics();
    div.rect(0, 0, LEFT_W, 3).fill({ color: hex(T.a), alpha: 0.6 });
    div.y = y; col.addChild(div);
    y += 34;

    // — full final leaderboard, ranked —
    const head = heading("CLASIFICACIÓN FINAL", { font: "Lilita One", size: 30, fill: T.a, shadow: T.b, shadowOffset: 2 });
    head.pivot.set(head.width / 2, 0); head.x = LEFT_W / 2; head.y = y; col.addChild(head);
    y += head.height + 24;

    const rowH = standings.length > 8 ? 44 : 52;
    standings.forEach((p, i) => {
      const row = new Container();
      const rank = label(`${i + 1}.`, { font: "Lilita One", size: 28, fill: i === 0 ? GOLD : NEUTRAL.cream2, weight: "400" });
      rank.x = 0; row.addChild(rank);
      const nm = label((p.isPablo ? "★ " : "") + (p.name || "—"), { size: 28, fill: i === 0 ? GOLD : NEUTRAL.cream, weight: "800" });
      nm.x = 54; row.addChild(nm);
      const sc = label(String(p.score ?? 0), { font: "Lilita One", size: 28, fill: T.a, weight: "400" });
      sc.anchor?.set?.(1, 0); sc.x = LEFT_W; row.addChild(sc);
      row.y = y; col.addChild(row);
      y += rowH;
    });

    this.panelLayer.addChild(col);
  }

  // ── MIDDLE: upward-scrolling film credits (roast crew + awards + night stats) ──
  // ONE tall column, masked to the CRED_TOP..CRED_BOTTOM band, climbing at a constant
  // px/sec from update(dt). When it fully clears the top, a short pause, then it loops.
  // Built in TWO passes: pass 1 makes every block its own Container (local y from 0);
  // pass 2 lays them out — and if the natural content is SHORTER than one full song-
  // length pass, stretches the inter-block gaps uniformly so one pass ≈ CREDITS_SONG_S.
  _buildCredits(awards, nightStats) {
    // mask — a plain rect in the display list (Pixi masks must be rendered).
    const maskG = new Graphics();
    maskG.rect(CRED_X, CRED_TOP, CRED_W, CRED_BOTTOM - CRED_TOP).fill({ color: 0xffffff });
    this.creditsLayer.addChild(maskG);

    const col = new Container();
    col.x = CRED_X;
    col.mask = maskG;

    // — PASS 1: build blocks — each entry { node, h, gap } (gap = natural trailing space).
    const blocks = [];
    const add = (node, h, gap) => blocks.push({ node, h, gap });
    // centers a display in a block container at local y; returns the new local bottom.
    const centerIn = (c, disp, yy) => {
      disp.pivot.set(disp.width / 2, 0); disp.x = CRED_W / 2; disp.y = yy; c.addChild(disp);
      return yy + disp.height;
    };

    // a classic small-caps-category / big-name credit block.
    const block = (category, name) => {
      const c = new Container();
      const cat = label(category.toUpperCase(), { font: "Lilita One", size: 24, fill: NEUTRAL.cream2, weight: "400" });
      let by = centerIn(c, cat, 0) + 8;
      const nm = fitHeading(name, { font: "Lilita One", size: 40, fill: NEUTRAL.cream, shadow: NEUTRAL.ink, shadowOffset: 3 }, CRED_W, 24);
      by = centerIn(c, nm, by);
      add(c, by, 56);
    };

    // a night-award callout — visually distinct (accent color, value line) from the crew.
    const awardBlock = (a) => {
      const c = new Container();
      const star = label("— PREMIO DE LA NOCHE —", { font: "Lilita One", size: 22, fill: T.b, weight: "400" });
      let by = centerIn(c, star, 0) + 8;
      const t = fitHeading(String(a.title || ""), { font: "Lilita One", size: 36, fill: T.a, shadow: T.b, shadowOffset: 3 }, CRED_W, 22);
      by = centerIn(c, t, by) + 8;
      const valueStr = a.value != null && String(a.value).length ? `  ·  ${a.value}` : "";
      const w = label(`${a.winnerName || "—"}${valueStr}`, { size: 30, fill: GOLD, weight: "800" });
      by = centerIn(c, w, by);
      add(c, by, 56);
    };

    // a "métrica de la noche" one-liner — smaller + cool teal, distinct from BOTH the
    // crew blocks and the award callouts. Spawns fully visible (no alpha-0 fades).
    const statBlock = (text) => {
      const c = new Container();
      const t = label(text, { size: 26, fill: STAT_COLOR, weight: "800" });
      t.pivot.set(t.width / 2, 0); // pivot BEFORE any scale (pivot is in local coords)
      if (t.width > CRED_W) t.scale.set(CRED_W / t.width);
      t.x = CRED_W / 2; t.y = 0; c.addChild(t);
      add(c, t.height, 26);
    };

    // — main title card —
    {
      const c = new Container();
      const title = fitHeading("THE F.A.B.I.O OF ONE PABLO", { font: "Lilita One", size: 52, fill: T.a, shadow: T.b, shadowOffset: 4 }, CRED_W, 28);
      let by = centerIn(c, title, 0) + 6;
      const sub = heading("THE GAME", { font: "Lilita One", size: 34, fill: NEUTRAL.cream, shadowOffset: 2 });
      by = centerIn(c, sub, by);
      add(c, by, 80);
    }

    // the crew, film-order, roast mode.
    const CREW = [
      ["Dirección", "Naves"],
      ["Idea Original", "Varo"],
      ["Juego", "Naves"],
      ["Mente Creativa", "Varo"],
      ["Música", "Varo y Naves"],
      ["Head of QA", "Naves"],
      ["Groserías", "Varo"],
      ["Guion (mentiras incluidas)", "Varo"],
      ["Casting de Cousos", "Varo"],
      ["Efectos Especiales", "El cuñao de Naves"],
      ["Dobles de Acción", "Los propios Cousos, sin seguro"],
      ["Catering", "Un cubata y medio"],
      ["Departamento Legal", "Nadie (que nos demanden)"],
      ["Traducción al gallego", "Non fixo falta"],
      ["Agradecimientos", "Pablo Couso, por irse"],
    ];

    // intersperse: 2-3 night-stat one-liners after every crew block (deterministically
    // pre-shuffled — see _nightStatLines), plus a real night-award callout after every
    // 3 crew blocks (champion is already the left panel — skip it here). Both pools
    // skip gracefully when empty → the roll renders exactly as before.
    const pool = (Array.isArray(awards) ? awards : []).filter((a) => a && a.title && a.key !== "champion");
    const statTexts = this._nightStatLines(nightStats);
    let ai = 0, si = 0;
    CREW.forEach(([cat, name], i) => {
      block(cat, name);
      const take = 2 + (i % 2); // 2,3,2,3… stat lines between crew blocks
      for (let k = 0; k < take && si < statTexts.length; k++) statBlock(statTexts[si++]);
      if ((i + 1) % 3 === 0 && ai < pool.length) awardBlock(pool[ai++]);
    });
    // leftovers roll after the crew, before the sign-off.
    while (ai < pool.length) awardBlock(pool[ai++]);
    while (si < statTexts.length) statBlock(statTexts[si++]);

    // — sign-off —
    {
      const c = new Container();
      const signoff = heading("GRACIAS POR JUGAR", { font: "Lilita One", size: 46, fill: NEUTRAL.cream, shadowOffset: 3 });
      let by = centerIn(c, signoff, 0) + 20;
      const fin = heading("FIN", { font: "Lilita One", size: 60, fill: T.a, shadow: T.b, shadowOffset: 4 });
      by = centerIn(c, fin, by);
      add(c, by, 60);
    }

    // — PASS 2: layout + the COVERAGE RULE. One pass travels (contentH + band) px at
    // SCROLL_SPEED; if that's shorter than the credits song, stretch every inter-block
    // gap uniformly so one pass ≈ CREDITS_SONG_S. Longer than the song is fine (it loops).
    const band = CRED_BOTTOM - CRED_TOP;
    const natural = blocks.reduce((s, b) => s + b.h + b.gap, 0);
    const targetH = Math.max(0, CREDITS_SONG_S * SCROLL_SPEED - band);
    const extra = natural < targetH && blocks.length ? (targetH - natural) / blocks.length : 0;
    let y = 0;
    for (const b of blocks) {
      b.node.y = y;
      col.addChild(b.node);
      y += b.h + b.gap + extra;
    }

    col.y = CRED_BOTTOM; // start just below the visible band
    this.creditsLayer.addChild(col);
    this._creditsCol = col;
    this._creditsTotalH = y;
    this._loopPending = false;
    this._scrolling = true;
  }

  // Flatten data.nightStats into roast one-liner strings, deterministically shuffled
  // (FNV-1a of name|key — NO Math.random; the _renderedKey guard needs an idempotent
  // render) so lines read varied instead of grouped by player. Unknown keys and
  // 0/undefined values are skipped silently.
  _nightStatLines(nightStats) {
    if (!Array.isArray(nightStats) || !nightStats.length) return [];
    const entries = [];
    for (const p of nightStats) {
      const name = p && p.name;
      if (!name || !p.stats) continue;
      for (const [k, v] of Object.entries(p.stats)) {
        const tpl = STAT_TPL[k];
        if (!tpl || typeof v !== "number" || Number.isNaN(v) || v <= 0) continue;
        entries.push({ name, key: k, text: tpl(name, v) });
      }
    }
    entries.sort((a, b) =>
      fnv(`${a.name}|${a.key}`) - fnv(`${b.name}|${b.key}`) ||
      (`${a.name}|${a.key}` < `${b.name}|${b.key}` ? -1 : 1));
    return entries.map((e) => e.text);
  }

  // ── RIGHT: the video queue (winner victory, then every loser crying) ──────────
  // File conventions (sprite id drives the filename, like the rest of the art pipeline):
  //     winner → /assets/video/win_{sprite}.mp4
  //     losers → /assets/video/lose_{sprite}.mp4      (standings order, 2nd place first)
  // All MUTED (credits music is the only audio). Each clip plays ONCE; `ended` (or
  // `error` — a 404 never wedges the queue) arms a tracked Tweens.delay(QUEUE_GAP), then
  // the next clip starts. The queue loops from the top when exhausted.
  _buildVideoQueue(standings, winner) {
    // frame + name plate live once; the video sprite swaps inside per clip.
    const frame = new Graphics();
    frame.roundRect(VID_X - 8, VID_TOP - 8, VID_W + 16, VID_H + 16, 18)
      .stroke({ width: 4, color: hex(T.a), alpha: 0.7 });
    this.videoLayer.addChild(frame);

    this._queue = [];
    const push = (p, prefix) => {
      const persona = p.character ? characterById(p.character) : null;
      if (!persona || !persona.sprite) return;
      this._queue.push({
        name: p.name || "—",
        charName: persona.name || "",
        src: `/assets/video/${prefix}_${persona.sprite}.mp4`,
      });
    };
    push(winner, "win");
    for (const p of standings) if (p !== winner) push(p, "lose"); // standings order: 2nd → last

    if (!this._queue.length) return;
    this._playQueueItem(0);
  }

  _playQueueItem(idx) {
    if (this.root.destroyed || !this._queue.length) return;
    const item = this._queue[idx % this._queue.length];
    const gen = ++this._queueGen; // invalidates every handler of the previous clip
    this._destroyVideo();
    this._setVideoLabel(item);

    const vid = document.createElement("video");
    vid.muted = true;
    vid.defaultMuted = true;
    vid.playsInline = true;
    vid.setAttribute("playsinline", "");
    vid.preload = "auto";
    vid.loop = false; // one pass per clip; the QUEUE loops, not the clip
    vid.crossOrigin = "anonymous";
    this._video = vid;

    // single advance path for both `ended` and `error` — the tracked delay IS the 5s gap.
    let advanced = false;
    const advance = () => {
      if (advanced || this._queueGen !== gen || this.root.destroyed) return;
      advanced = true;
      this.track(Tweens.delay(QUEUE_GAP)).then(() => {
        if (this.root.destroyed || this._queueGen !== gen) return;
        this._playQueueItem(idx + 1);
      });
    };

    let readyDone = false;
    const onReady = () => {
      if (readyDone || this._queueGen !== gen || this.root.destroyed) return;
      readyDone = true;
      try {
        const tex = Texture.from(vid);
        const spr = new Sprite(tex);
        spr.anchor.set(0.5);
        const vw = vid.videoWidth || VID_W, vh = vid.videoHeight || VID_H;
        // CONTAIN-fit inside the right-column box (portrait phone clips stay whole).
        const s = Math.min(VID_W / vw, VID_H / vh);
        spr.scale.set(s);
        spr.x = VID_X + VID_W / 2; spr.y = VID_TOP + VID_H / 2;
        this.videoLayer.addChild(spr);
        this._videoSprite = spr;
        // gentle scale-pop in (starts visible — no alpha-0 fades, per the scene gotcha).
        spr.scale.set(s * 0.92);
        this.track(Tweens.to(spr.scale, { x: s, y: s }, { duration: 0.35, ease: "back.out" }));
        vid.play().catch(() => {});
      } catch {
        advance(); // texture failure = same skip path as a 404
      }
    };

    vid.addEventListener("loadeddata", onReady, { once: true });
    vid.addEventListener("canplay", onReady, { once: true });
    vid.addEventListener("ended", advance, { once: true });
    vid.addEventListener("error", advance, { once: true });
    vid.src = item.src;
    try { vid.load(); } catch {}
    // Kick playback IMMEDIATELY (muted+playsinline ⇒ autoplay-allowed): waiting for
    // loadeddata before the first play() lets Chrome wedge a detached video at
    // readyState 0 forever (hit live on the ceremony's FIRST clip — the queue never
    // started until a manual load()/play() nudge). play() forces the resource fetch;
    // onReady still builds the sprite when frames exist.
    vid.play().catch(() => {});
    // Watchdog: if the clip STILL hasn't loaded a frame after 8s (readyState 0 and no
    // error event fired), retry the load/play once, then let the normal error/ended
    // paths take it from there. Tracked, generation-guarded — never fires into a
    // stale clip or a dead scene.
    this.track(Tweens.delay(8)).then(() => {
      if (this._queueGen !== gen || this.root.destroyed || readyDone) return;
      if (vid.readyState === 0 && !vid.error) { try { vid.load(); } catch {} vid.play().catch(() => {}); }
    });
  }

  // name + character plate under the video box (rebuilt per clip).
  _setVideoLabel(item) {
    if (this._videoLabel) { try { this._videoLabel.destroy({ children: true }); } catch {} this._videoLabel = null; }
    const wrap = new Container();
    const nm = fitHeading(item.name, { font: "Lilita One", size: 40, fill: NEUTRAL.cream, shadow: NEUTRAL.ink, shadowOffset: 3 }, VID_W, 24);
    nm.pivot.set(nm.width / 2, 0); nm.x = VID_X + VID_W / 2; nm.y = VID_TOP + VID_H + 26; wrap.addChild(nm);
    if (item.charName) {
      const ch = label(item.charName, { size: 26, fill: NEUTRAL.cream2, weight: "800" });
      ch.pivot.set(ch.width / 2, 0); ch.x = VID_X + VID_W / 2; ch.y = nm.y + nm.height + 8; wrap.addChild(ch);
    }
    this.videoLayer.addChild(wrap);
    this._videoLabel = wrap;
  }

  _destroyVideo() {
    if (this._videoSprite) { try { this._videoSprite.destroy(); } catch {} this._videoSprite = null; }
    if (this._video) {
      const v = this._video; this._video = null;
      try { v.pause(); } catch {}
      try { v.removeAttribute("src"); v.srcObject = null; v.load(); } catch {}
    }
  }

  _addHostHint() {
    if (this._hint) return;
    const hint = label("pulsa N para continuar", { size: 30, fill: NEUTRAL.cream2 });
    hint.anchor?.set?.(0.5);
    hint.x = DESIGN.w / 2; hint.y = DESIGN.h - 30;
    hint.alpha = 0.7; // visible from frame one — no delayed fade-in (scene gotcha)
    this.fxLayer.addChild(hint);
    this._hint = hint;
  }

  // ONE generous SAFETY fallback so a never-pressed host can't strand the night forever.
  // The server drives the real phase change on HOST.NEXT; this is purely a backstop.
  // 5 minutes — the credits + video queue are MEANT to run long; don't cut them short.
  _armSafetyFallback() {
    if (this._safetyArmed) return;
    this._safetyArmed = true;
    this.track(Tweens.delay(300)).then(() => {
      if (this.root.destroyed) return;
      try { this.ctx?.send?.(HOST.NEXT, {}); } catch {}
    });
  }

  // ── PER-FRAME ─────────────────────────────────────────────────────────────────
  update(dt) {
    this._t += dt;
    if (this._scrolling && this._creditsCol && !this._creditsCol.destroyed) {
      this._creditsCol.y -= SCROLL_SPEED * dt;
      // fully cleared the top of the band → pause, then loop the roll from the bottom.
      if (this._creditsCol.y + this._creditsTotalH < CRED_TOP && !this._loopPending) {
        this._scrolling = false;
        this._loopPending = true;
        this.track(Tweens.delay(CREDITS_LOOP_PAUSE)).then(() => {
          if (this.root.destroyed || !this._creditsCol || this._creditsCol.destroyed) return;
          this._creditsCol.y = CRED_BOTTOM;
          this._loopPending = false;
          this._scrolling = true;
        });
      }
    }
  }

  // tear down ONLY the built visuals (kept separate from exit so a re-render can rebuild).
  _teardownVisual() {
    this._queueGen++; // invalidate any in-flight queue handlers/delays
    this._destroyVideo();
    this._queue = [];
    this._scrolling = false;
    this._loopPending = false;
    this._creditsCol = null;
    this._creditsTotalH = 0;
    this._videoLabel = null; // destroyed with videoLayer below
    this.panelLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.creditsLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.videoLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.fxLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this._hint = null;
  }

  // exit() kills tracked tweens (base) + destroys the root. We ALSO stop & detach the
  // current queue <video> so the HTMLVideoElement never leaks past teardown.
  async exit() {
    this._queueGen++; // no queue handler may fire into a dead scene
    this._destroyVideo();
    await super.exit();
  }

  // Esc pause menu: freeze/resume the current queue video too (not just music + timers).
  onPause(paused) {
    if (!this._video) return;
    try { if (paused) this._video.pause(); else this._video.play().catch(() => {}); } catch {}
  }
}
