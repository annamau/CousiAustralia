// The "many Pablos" roster — every player is a different Pablo-dino.
// 4 ArksDigital dino sheets × recolor tints = up to 8 distinct characters.
// Shared by server (selection/no-dupes) and both clients (render/pick).
// Sprites: public/assets/characters/dino_{sheet}.png — 576×24, 24 frames of 24×24.

export const DINO_SHEETS = ["doux", "mort", "tard", "vita"]; // green/red/yellow/blue bases

// Frame ranges within the 24-frame strip (ArksDigital layout).
export const DINO_ANIM = {
  idle: [0, 1, 2],
  move: [3, 4, 5, 6, 7, 8, 9],
  kick: [10, 11, 12, 13],
  hurt: [14, 15, 16],
  crouch: [17, 18, 19, 20, 21, 22, 23],
};
export const DINO_FRAME = 24; // px (square)
export const DINO_FRAMES = 24; // count

// The 8 selectable characters — each a (sheet, tint, name) "Pablo at a life stage".
// Tint multiplies the sprite; 0xffffff = the sheet's native color. Names are the
// roast bit: Pablos through the ages. (Spanish, no emoji.)
export const CHARACTERS = [
  { id: "pablo_bebe", name: "Pablo Bebé", sheet: "doux", tint: "#ffffff" },
  { id: "pablo_quinta", name: "Pablo de la Quinta", sheet: "mort", tint: "#ffffff" },
  { id: "pablo_universi", name: "Pablo Universitario", sheet: "tard", tint: "#ffffff" },
  { id: "pablo_galan", name: "Pablo Galán", sheet: "vita", tint: "#ffffff" },
  { id: "pablo_resaca", name: "Pablo de Resaca", sheet: "doux", tint: "#a6c8ff" },
  { id: "pablo_jefe", name: "Pablo Jefe", sheet: "mort", tint: "#ffd27a" },
  { id: "pablo_australia", name: "Pablo en Australia", sheet: "tard", tint: "#9be8a0" },
  { id: "pablo_viejo", name: "Pablo del Futuro", sheet: "vita", tint: "#d8b6ff" },
];

export function characterById(id) {
  return CHARACTERS.find((c) => c.id === id) || null;
}

// The pill/UI color for a character (derived from its tint, falling back to a per-sheet hue).
export const SHEET_HUE = { doux: "#5aa0e0", mort: "#e0654e", tard: "#e0b84e", vita: "#9b6ae0" };
export function characterColor(id) {
  const c = characterById(id);
  if (!c) return "#888888";
  return c.tint !== "#ffffff" ? c.tint : SHEET_HUE[c.sheet] || "#888888";
}
