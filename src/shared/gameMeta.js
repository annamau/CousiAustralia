// Display metadata for the 6 games — Couso pun NAMES + descriptions + the original
// (so we can show "antes Fibbage"). Engine GAME ids in protocol.js are UNCHANGED;
// these are display-only. Each maps to its theme world (src/shared/theme.js key = game id).
import { GAME } from "./protocol.js";

export const GAME_META = {
  [GAME.FIBBAGE]: {
    id: GAME.FIBBAGE,
    name: "EL COUSÓN",
    original: "Fibbage",
    tagline: "Miente como Couso. Cuela tu trola entre las demás.",
    desc: "Inventa una mentira sobre Pablo, cuélala entre las falsas y caza la verdad. Cuantos más piquen con tu trola, más puntos.",
  },
  [GAME.SPLIT]: {
    id: GAME.SPLIT,
    name: "DIVIDE A COUSO",
    original: "Split the Room",
    tagline: "Parte la sala en dos. El que quede en minoría, bebe.",
    desc: "Completa un dilema imposible sobre Pablo. Ganas si divides a la sala justo por la mitad: SÍ contra NO.",
  },
  [GAME.QUIXORT]: {
    id: GAME.QUIXORT,
    name: "COUS-ORDEN",
    original: "Quixort",
    tagline: "Pon orden en el desastre que es su vida.",
    desc: "Ordena los bloques en el orden correcto: sus ligues del peor al mejor, sus momentos canónicos, su vida entera. Hay una verdad y la sabemos.",
  },
  [GAME.SURVIVE]: {
    id: GAME.SURVIVE,
    name: "SOBREVIVE A COUSO",
    original: "Survive the Internet",
    tagline: "Sus palabras, sacadas de contexto en internet.",
    desc: "Responde algo inocente. Otro lo retuerce en una web falsa para dejarte fatal. Vota la peor humillación.",
  },
  [GAME.BRACKET]: {
    id: GAME.BRACKET,
    name: "LA COUSA MAYOR",
    original: "Bracketeering",
    tagline: "Eliminatorias, apuestas y mucho ruido.",
    desc: "Responde a un superlativo sobre Pablo. Las respuestas se enfrentan en un cuadro: predice, apuesta monedas y vota.",
  },
  [GAME.TEEKO]: {
    id: GAME.TEEKO,
    name: "COUSO K.O.",
    original: "Tee K.O.",
    tagline: "Dibuja, combina y noquea con la camiseta más bestia.",
    desc: "Dibuja chorradas y escribe eslóganes. Monta camisetas con el material de los demás y que gane la más brutal.",
  },
};

// Board order = play order from the experience plan.
export const BOARD_ORDER = [GAME.FIBBAGE, GAME.SPLIT, GAME.QUIXORT, GAME.SURVIVE, GAME.BRACKET, GAME.TEEKO];

// P4: chorus loop-windows {start,end} in SECONDS for the board preview. While a game is
// highlighted on the board, AudioManager.music(gid, CHORUS_WINDOWS[gid]) loops just this
// segment (the hook) instead of the whole ~2.5-min track. The songs are FlowMusic tracks
// (~148-164s); the chorus lands after the first verse, so ~0:35→1:05 is a safe hook window.
// These are EYEBALLED defaults — tune per song if a window misses the actual chorus.
export const CHORUS_WINDOWS = {
  [GAME.FIBBAGE]: { start: 35, end: 65 }, // EL COUSÓN — lounge-funk
  [GAME.SPLIT]:   { start: 35, end: 65 }, // DIVIDE A COUSO — protest-punk chant
  [GAME.QUIXORT]: { start: 35, end: 65 }, // COUS-ORDEN — DnB/IDM
  [GAME.SURVIVE]: { start: 35, end: 65 }, // SOBREVIVE A COUSO — eurodance
  [GAME.BRACKET]: { start: 35, end: 65 }, // LA COUSA MAYOR — reggaeton-trap
  [GAME.TEEKO]:   { start: 35, end: 65 }, // COUSO K.O. — garage punk
};

export function gameMeta(id) {
  return GAME_META[id] || null;
}
