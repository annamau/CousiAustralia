// PER-GAME LOBBY (SCENE.GAME_LOBBY) — entered when a board game is picked. Shows
// THIS game's own world: title + tagline + how-to, a QR/code to join this game, the
// roster of who's in (with their picked Pablo-dino), and a "VIP pulsa EMPEZAR" prompt.
// The VIP starts round 1 from their phone. Themed per game.
import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { DESIGN } from "../core/App.js";
import { Scene } from "../core/Scene.js";
import { theme, hex, NEUTRAL, THEMES } from "../../shared/theme.js";
import { stickerCard, heading, fitHeading, label, playerPill } from "../core/ui.js";
import { Tweens } from "../core/tween.js";
import { AudioManager } from "../audio/AudioManager.js";
import { GameBox } from "../core/GameBox.js";
import { GAME_META } from "../../shared/gameMeta.js";

export class GameLobbyScene extends Scene {
  constructor(ctx) {
    super(ctx);
    this.key = "game_lobby";
    this._t = 0;
    this._game = null;
    this._bgG = new Graphics(); this.root.addChild(this._bgG);
    this._content = new Container(); this.root.addChild(this._content);
  }

  async enter() {}

  onTV(d) {
    if (!d) return;
    this._last = d;
    this._build(d);
  }

  _build(d) {
    const gid = d.game; if (!gid) return;
    const changed = gid !== this._game;
    this._game = gid;
    const gt = THEMES[gid] || theme("lobby");
    const meta = GAME_META[gid] || { name: gid, original: "", desc: "" };

    if (changed) {
      AudioManager.music(gid);
      this._bgG.clear();
      this._bgG.rect(0, 0, DESIGN.w, DESIGN.h).fill({ color: hex(gt.bg) });
      for (let i = 0; i < 40; i++) {
        const x = (i * 137.5) % DESIGN.w, y = ((i * 89) % (DESIGN.h - 60)) + 30, r = 5 + (i % 3) * 5;
        this._bgG.circle(x, y, r).fill({ color: hex([gt.a, gt.b, gt.c][i % 3]), alpha: 0.08 });
      }
    }

    this._content.removeChildren().forEach((c) => c.destroy({ children: true }));

    // LEFT: the game's box cover + title + how-to
    const box = new GameBox(gid, 360);
    box.x = 90; box.y = 150; this._content.addChild(box);
    this._box = box;

    const title = fitHeading(meta.name, { font: gt.display, size: 78, fill: gt.a, shadow: NEUTRAL.ink, shadowOffset: 5 }, 620);
    title.x = 510; title.y = 150; this._content.addChild(title);
    const tag = label(meta.tagline || meta.desc || "", { size: 30, fill: gt.c, weight: "800" });
    tag.x = 512; tag.y = 150 + (title._fitSize || 78) + 12; this._content.addChild(tag);

    // how-to card
    const how = stickerCard(620, 250, { fill: gt.surface, radius: 20, outlineW: 6 });
    how.x = 510; how.y = tag.y + 60; this._content.addChild(how);
    const howT = label("CÓMO SE JUEGA", { size: 26, fill: gt.a, font: gt.display }); howT.x = 540; howT.y = how.y + 24; this._content.addChild(howT);
    const desc = label(meta.desc || "", { size: 30, fill: gt.text, weight: "800" });
    desc.style.wordWrap = true; desc.style.wordWrapWidth = 560; desc.style.lineHeight = 40;
    desc.x = 540; desc.y = how.y + 66; this._content.addChild(desc);

    // RIGHT: join card (QR + code) + roster
    this._joinCard(d, gt);
    this._roster(d, gt);

    // bottom: readiness prompt — either "need more players" or "VIP pulsa EMPEZAR"
    const vipName = (d.players || []).find((p) => p.id === d.vip)?.name || "el VIP";
    const enough = d.enough !== false; // default true if server didn't say
    const need = Math.max(0, (d.minPlayers || 3) - (d.connected ?? (d.players || []).length));
    const msg = enough
      ? `${vipName} pulsa EMPEZAR para arrancar`
      : `Faltan ${need} ${need === 1 ? "jugador" : "jugadores"} — uníos con el QR`;
    const prompt = heading(msg, { font: gt.display, size: 40, fill: enough ? gt.b : NEUTRAL.cream, shadow: NEUTRAL.ink, shadowOffset: 3 });
    prompt.pivot.set(prompt.width / 2, 0); prompt.x = DESIGN.w / 2; prompt.y = DESIGN.h - 90;
    this._content.addChild(prompt);
    this._prompt = prompt;
    this._promptEnough = enough;
    // if the VIP hit EMPEZAR too early, flash a red pill behind the prompt to explain
    if (d.blocked) {
      const flash = new Graphics();
      flash.roundRect(-prompt.width / 2 - 30, -14, prompt.width + 60, 76, 18).fill({ color: hex("#e2654e"), alpha: 0 });
      flash.x = prompt.x; flash.y = prompt.y;
      this._content.addChildAt(flash, this._content.getChildIndex(prompt));
      this.track(Tweens.to(flash, { alpha: 0.5 }, { duration: 0.12, ease: "power2.out" })
        .then(() => this.track(Tweens.to(flash, { alpha: 0 }, { duration: 0.5, ease: "power2.in", onComplete: () => flash.destroy() }))));
    }
  }

  _joinCard(d, gt) {
    const cw = 380, cx = DESIGN.w - cw - 80, cy = 150;
    const card = stickerCard(cw, 470, { fill: NEUTRAL.paper, radius: 22, outlineW: 6 });
    card.x = cx; card.y = cy; this._content.addChild(card);
    const t = label("ÚNETE A ESTE JUEGO", { size: 26, fill: hex(gt.a) ? gt.a : NEUTRAL.ink, font: gt.display });
    t.x = cx + (cw - t.width) / 2; t.y = cy + 22; this._content.addChild(t);
    // QR
    if (d.qr) {
      const tex = Texture.from(this._img(d.qr));
      const sp = new Sprite(tex); sp.width = sp.height = 280;
      sp.x = cx + (cw - 280) / 2; sp.y = cy + 70; this._content.addChild(sp);
    }
    // code
    const code = heading(d.code || "----", { font: "Space Mono", size: 64, fill: NEUTRAL.ink, shadow: gt.a, shadowOffset: 3 });
    code.pivot.set(code.width / 2, 0); code.x = cx + cw / 2; code.y = cy + 370; this._content.addChild(code);
    const url = label(d.url || "", { size: 20, fill: "#8a7a5a" });
    url.x = cx + (cw - url.width) / 2; url.y = cy + 440; this._content.addChild(url);
  }

  _img(dataUrl) {
    if (!this._qrImg || this._qrImg.src !== dataUrl) { this._qrImg = new Image(); this._qrImg.src = dataUrl; }
    return this._qrImg;
  }

  _roster(d, gt) {
    const players = d.players || [];
    const rx = DESIGN.w - 380 - 80, ry = 640;
    const head = label(`JUGADORES (${players.length})`, { size: 26, fill: gt.text, font: gt.display });
    head.x = rx; head.y = ry; this._content.addChild(head);
    let py = ry + 44, px = rx;
    players.forEach((p, i) => {
      const pill = playerPill(p.name, p.character ? `#${(p.tint || "ffffff")}` : (p.color || "#888"), { connected: p.connected !== false, isPablo: p.isPablo });
      pill.x = px; pill.y = py; this._content.addChild(pill);
      px += pill._w + 14;
      if (px > DESIGN.w - 120) { px = rx; py += pill._h + 12; }
    });
  }

  setRoster(players) { if (this._last) { this._last = { ...this._last, players }; this._build(this._last); } }
  setQR() {} setCode() {}

  onCue() {}
  onPhase() {}
  update(dt) {
    this._t += dt;
    this._box?.update?.(dt);
    if (this._prompt) this._prompt.alpha = 0.7 + Math.sin(this._t * 3) * 0.3;
  }
}
