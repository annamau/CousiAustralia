// The roster — "Las 9 Caras de Couso". Every player picks one of the 9 Couso roast
// personas (the partner's art). Shared by server (selection/no-dupes) and both clients
// (render/pick). This REPLACES the old recolored-dino roster as the selectable set.
//
// A Couso character is art-first: `sprite` points at a transparent PNG
//   public/assets/characters/couso/{sprite}.png   (idle; +talk/celebrate/hurt optional)
// rendered by src/tv/core/CousoSprite.js (TV) and src/phone/widgets/cousoThumb.js (phone),
// both of which fall back to a colored placeholder until the real art is dropped in — so
// the whole system is playable BEFORE the Higgsfield sprites exist (P10-A drop-in swap).
//
// Each persona also carries its in-game behaviour, all defined here as the single source
// of truth: `spawn` (the code-tween recipe key — see PlayerCharacter.SPAWN_RECIPES),
// `sound` (the AudioManager SFX cue fired on spawn), `oneliner` (cloned-Couso voice line),
// `ability` (cosmetic/scoreboard FLAVOR only — never moves real points), and `game` (the
// game it cameos best as a host). Full design: docs/prompts/HIGGSFIELD_COUSO_PERSONAS_PLAYBOOK.md.
//
// `tint` stays "#ffffff" so the art shows its true color (no multiply). `color` is the
// pill/UI accent on the phone picker and the roster fallback.

// ── The 9 Couso personas ──────────────────────────────────────────────────────
// Order = generation/build order from the playbook (sprite-ready first, then posters).
export const CHARACTERS = [
  {
    id: "couso_bebe", name: "Couso Bebé", sprite: "bebe", tint: "#ffffff", color: "#7ec8e3",
    spawn: "toddle_dash", sound: "couso_spawn_bebe", game: "quixort",
    ability: "El Renacuajo siempre responde el primero.",
    oneliner: "¡Soy el más rápido, cabrones! Couso versión beta… ¡y ya os meto un baile!",
  },
  {
    id: "couso_cazador", name: "El Cazador", sprite: "cazador", tint: "#ffffff", color: "#c99a3b",
    spawn: "sofa_slide", sound: "couso_spawn_cazador", game: "fibbage",
    ability: "Desbloquea taunts de ligoteo del MC.",
    oneliner: "Sentaos, treintañeras… digo, jugadores. Caza el Cazador, y el cubata lo pago yo.",
  },
  {
    id: "couso_chainsaw", name: "Sexual Chainsaw Massacre", sprite: "chainsaw", tint: "#ffffff", color: "#b5302a",
    spawn: "door_kick", sound: "couso_spawn_chainsaw", game: "bracketeering",
    ability: "Sus votos llegan con un flash rojo de masacre.",
    oneliner: "La noche es mi terreno y las treintañeras mi misión… arrancad motores, hijos de puta.",
  },
  {
    id: "couso_viejoven", name: "Viejoven", sprite: "viejoven", tint: "#ffffff", color: "#9c8f7a",
    spawn: "shuffle_yawn", sound: "couso_spawn_viejoven", game: "teeko",
    ability: "Su barra de tiempo bosteza.",
    oneliner: "Hoy no salgo, mañana entreno… traedme la manta y callaos ya, coño.",
  },
  {
    id: "couso_judio", name: "Couso Judío", sprite: "judio", tint: "#ffffff", color: "#4a78c9",
    spawn: "dreidel_hop", sound: "couso_spawn_judio", game: "fibbage",
    ability: "Flourish de clarinete cuando puntúa.",
    oneliner: "Cien por cien legendario desde siempre, mecagüen… ¡mazel tov y a beber, coño!",
  },
  {
    id: "couso_comunista", name: "Comunista", sprite: "comunista", tint: "#ffffff", color: "#d44a3a",
    spawn: "rise_fist", sound: "couso_spawn_comunista", game: "split",
    ability: "\"Redistribuye\" un punto del líder al último (cosmético).",
    oneliner: "¡Camaradas! El cubata es del PUEBLO… y el último también merece reírse, joder.",
  },
  {
    id: "couso_warrior", name: "The Acne Warrior", sprite: "warrior", tint: "#ffffff", color: "#8a9bb0",
    spawn: "sword_charge", sound: "couso_spawn_warrior", game: "bracketeering",
    ability: "\"Destruye\" la respuesta más fea con un tajo.",
    oneliner: "¿Acné? Derrotado. ¿Vosotros? Los siguientes, valientes cabrones.",
  },
  {
    id: "couso_accidentado", name: "El Accidentado", sprite: "accidentado", tint: "#ffffff", color: "#4b9ec9",
    spawn: "moto_crash", sound: "couso_spawn_accidentado", game: "survive",
    ability: "Sus votos se estrellan… y aterrizan bien igual.",
    oneliner: "Eh… ¿esto era el juego o la moto? Da igual, sigo vivo, hijos de puta. ¡Vamos!",
  },
  {
    id: "couso_mouso", name: "M de Mouso", sprite: "mouso", tint: "#ffffff", color: "#9b3bb0",
    spawn: "neon_drop", sound: "couso_spawn_mouso", game: "tv",
    ability: "Nombre y entrada en mayúsculas dramáticas con neón.",
    oneliner: "No es una inicial… es identidad. Y vosotros, mis queridos figurantes.",
  },
];

export function characterById(id) {
  return CHARACTERS.find((c) => c.id === id) || null;
}

// The pill/UI color for a character (each persona declares its own `color`).
export function characterColor(id) {
  const c = characterById(id);
  return c ? c.color || "#888888" : "#888888";
}

// ── Legacy dino sprite-sheet data ─────────────────────────────────────────────
// The Couso personas REPLACED the dinos as the selectable roster, but the dino
// sheet renderer (DinoSprite / dinoThumb) is still used for the neutral "?" avatar
// shown for a player who has joined but not yet picked. Keep these exports.
export const DINO_SHEETS = ["doux", "mort", "tard", "vita"]; // green/red/yellow/blue bases
export const DINO_ANIM = {
  idle: [0, 1, 2],
  move: [3, 4, 5, 6, 7, 8, 9],
  kick: [10, 11, 12, 13],
  hurt: [14, 15, 16],
  crouch: [17, 18, 19, 20, 21, 22, 23],
};
export const DINO_FRAME = 24; // px (square)
export const DINO_FRAMES = 24; // count
export const SHEET_HUE = { doux: "#5aa0e0", mort: "#e0654e", tard: "#e0b84e", vita: "#9b6ae0" };
