// tutorials.js — per-game how-to steps shown during PHASE.TUTORIAL (the beat the
// GameManager inserts between INTRO and the game itself). Short Spanish strings,
// 2–4 per game, no emoji. The TV renders these on SCENE.TUTORIAL; the VIP may
// SALTAR (HOST.SKIP_TUTORIAL) to start early. Keyed by GAME.* id.
//
// Only the 4 BUILT games have content; unbuilt ids fall back to a generic card so
// SCENE.TUTORIAL is always renderable. Keep wording aligned with gameMeta.js.
import { GAME } from "../src/shared/protocol.js";

/** game id → ordered list of short how-to step strings (Spanish, 2–4 each). */
export const TUTORIALS = Object.freeze({
  [GAME.FIBBAGE]: [
    "Lee la afirmación sobre Pablo: falta un dato.",
    "Inventa una mentira creíble y mándala desde el móvil.",
    "Encuentra la verdad entre todas las trolas y vótala.",
    "Puntúas si cuelas tu mentira… y si cazas la verdad.",
  ],
  [GAME.SPLIT]: [
    "Aparece un dilema imposible sobre Pablo.",
    "Si te toca, completa el hueco del dilema.",
    "El resto vota SÍ o NO desde el móvil.",
    "Ganas si partes la sala justo por la mitad.",
  ],
  [GAME.QUIXORT]: [
    "Verás unos bloques desordenados sobre Pablo.",
    "Arrástralos en tu móvil hasta el orden correcto.",
    "Hay una única verdad: cuanto más cerca, más puntos.",
  ],
  [GAME.SURVIVE]: [
    "Escribe algo inocente cuando te lo pidan.",
    "Otro retorcerá tus palabras en una web falsa.",
    "Vota la humillación más bestia de la ronda.",
  ],
  [GAME.BRACKET]: [
    "Responde al superlativo sobre Pablo desde el móvil.",
    "Tu respuesta entra en un cuadro de torneo.",
    "Vota cada cruce y apuesta quién ganará.",
    "Si aciertas la apuesta, te llevas puntos extra.",
  ],
  [GAME.TEEKO]: [
    "Dibuja en tu móvil y escribe eslóganes.",
    "Se reparten los dibujos y las frases de otros.",
    "Monta la camiseta más bestia con sus piezas.",
    "Gana la camiseta más votada del duelo.",
  ],
});

/** Generic fallback for games without bespoke steps (keeps the scene renderable). */
export const TUTORIAL_FALLBACK = Object.freeze([
  "Sigue las instrucciones en tu móvil.",
  "Mira la tele para ver los resultados.",
]);

/** Steps for a game id (always returns a non-empty array). */
export function tutorialSteps(gameId) {
  const steps = TUTORIALS[gameId];
  return steps && steps.length ? steps : TUTORIAL_FALLBACK;
}
