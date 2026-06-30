// THE design system as code — single source of truth for palettes + fonts.
// Imported by the TV (Pixi) and the phone. Matches docs/DESIGN_SYSTEM.md.
// Jackbox-style: flat, warm, thick-outline. NO neon, NO emoji.

// Shared warm neutrals (never pure #fff/#000).
export const NEUTRAL = {
  ink: "#1c1a26",
  inkSoft: "#2e2a3d",
  cream: "#f7f0e2",
  cream2: "#ece2cf",
  paper: "#fffdf7",
};

// Per-game (+ lobby) palettes. Each: bg (world), surface (cards), accents a/b/c,
// text (default heading/body ink color choice), display font, body font.
export const THEMES = {
  lobby: {
    name: "lobby",
    bg: "#241a33", surface: "#3a2b4d",
    a: "#f2b138", b: "#e2654e", c: "#7bbf9e",
    text: NEUTRAL.cream, display: "Lilita One", body: "Nunito",
  },
  fibbage: {
    name: "fibbage",
    bg: "#3a2417", surface: "#5a3a22",
    a: "#e0a52e", b: "#c0532b", c: "#d9c2a0",
    text: NEUTRAL.cream, display: "Caprasimo", body: "Nunito",
  },
  split_the_room: {
    name: "split_the_room",
    bg: "#1f2740", surface: "#2c3a5e",
    a: "#3fa89b", b: "#e8b04b", c: "#b8c0d8",
    text: NEUTRAL.cream, display: "Oswald", body: "Nunito",
  },
  quixort: {
    name: "quixort",
    bg: "#23282b", surface: "#343c40",
    a: "#c4d84a", b: "#cf6a4a", c: "#9fb0ab",
    text: NEUTRAL.cream, display: "Bungee", body: "Space Mono",
  },
  survive_the_internet: {
    name: "survive_the_internet",
    bg: "#e9e2d0", surface: "#fffdf7",
    a: "#3f6db0", b: "#c2476b", c: "#e0a52e",
    text: NEUTRAL.ink, display: "Rubik Mono One", body: "Nunito",
  },
  bracketeering: {
    name: "bracketeering",
    bg: "#10403b", surface: "#185c54",
    a: "#ef7d34", b: "#f4d35e", c: "#f7f0e2",
    text: NEUTRAL.cream, display: "Anton", body: "Nunito",
  },
  tee_ko: {
    name: "tee_ko",
    bg: "#f4ecd8", surface: "#fffdf7",
    a: "#e2533b", b: "#3aa0c4", c: "#1c1a26",
    text: NEUTRAL.ink, display: "Bangers", body: "Nunito",
  },
};

export function theme(name) {
  return THEMES[name] || THEMES.lobby;
}

// hex string → Pixi numeric color
export function hex(s) {
  return parseInt(String(s).replace("#", "0x"));
}

// All bundled OFL families (for the font-loading gate).
export const FONT_FAMILIES = [
  "Lilita One", "Shrikhand", "Fredoka", "Bungee", "Anton", "Bangers",
  "Nunito", "Space Mono",
  "Caprasimo", "Oswald", "Rubik Mono One",
];
