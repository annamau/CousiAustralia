// Shared Pixi UI primitives in the Jackbox-style grammar (docs/DESIGN_SYSTEM.md):
// flat fills, thick ink outlines, offset drop-shadows ("sticker" look). NO neon glow.
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { NEUTRAL, hex } from "../../shared/theme.js";

const INK = hex(NEUTRAL.ink);

/** A flat "sticker" card: surface fill, thick ink outline, offset drop-shadow. */
export function stickerCard(w, h, {
  fill = "#3a2b4d", outline = NEUTRAL.ink, radius = 18,
  outlineW = 5, shadow = 8, shadowAlpha = 0.35,
} = {}) {
  const c = new Container();
  const sh = new Graphics();
  sh.roundRect(shadow, shadow, w, h, radius).fill({ color: INK, alpha: shadowAlpha });
  const card = new Graphics();
  card.roundRect(0, 0, w, h, radius).fill({ color: hex(fill) }).stroke({ color: hex(outline), width: outlineW });
  c.addChild(sh, card);
  c._card = card;
  return c;
}

/** Display heading with an offset shadow in an accent (printed-poster feel). */
export function heading(text, {
  font = "Lilita One", size = 92, fill = NEUTRAL.cream, shadow = "#1c1a26",
  shadowOffset = 4, letterSpacing = 1, weight = "400",
} = {}) {
  const c = new Container();
  const styleBase = { fontFamily: font, fontSize: size, fontWeight: weight, letterSpacing };
  const sh = new Text({ text, style: new TextStyle({ ...styleBase, fill: hex(shadow) }) });
  sh.x = shadowOffset; sh.y = shadowOffset;
  const main = new Text({ text, style: new TextStyle({ ...styleBase, fill: hex(fill) }) });
  c.addChild(sh, main);
  c._main = main; c._shadow = sh;
  return c;
}

/** A heading that auto-shrinks so its width never exceeds maxW (single line). */
export function fitHeading(text, opts = {}, maxW = 400, minSize = 28) {
  let size = opts.size || 64;
  let h = heading(text, { ...opts, size });
  while (h.width > maxW && size > minSize) {
    size -= 4;
    h.destroy({ children: true });
    h = heading(text, { ...opts, size });
  }
  h._fitSize = size;
  return h;
}

/** A single Text anchored at its true center — for perfectly centered button labels. */
export function centeredLabel(text, { font = "Nunito", size = 40, fill = NEUTRAL.ink, weight = "400" } = {}) {
  const t = new Text({ text, style: new TextStyle({ fontFamily: font, fontSize: size, fontWeight: weight, fill: hex(fill) }) });
  t.anchor.set(0.5);
  return t;
}

/** Plain label text (body font). */
export function label(text, { font = "Nunito", size = 30, fill = NEUTRAL.cream, weight = "800" } = {}) {
  return new Text({ text, style: new TextStyle({ fontFamily: font, fontSize: size, fontWeight: weight, fill: hex(fill) }) });
}

/** A rounded player pill: color fill, ink outline, cream text. */
export function playerPill(name, color, { connected = true, isPablo = false } = {}) {
  const c = new Container();
  const padX = 22, h = 64;
  const txt = new Text({
    text: (isPablo ? "★ " : "") + name,
    style: new TextStyle({ fontFamily: "Nunito", fontSize: 32, fontWeight: "800", fill: hex(NEUTRAL.cream) }),
  });
  const w = txt.width + padX * 2 + 30;
  const g = new Graphics();
  g.roundRect(0, 0, w, h, h / 2).fill({ color: hex(color), alpha: connected ? 1 : 0.4 }).stroke({ color: INK, width: 4 });
  g.circle(padX + 8, h / 2, 9).fill({ color: hex(NEUTRAL.cream), alpha: connected ? 1 : 0.5 });
  txt.x = padX + 28; txt.y = (h - txt.height) / 2;
  c.addChild(g, txt);
  c._w = w; c._h = h;
  return c;
}
