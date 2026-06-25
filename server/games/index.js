// server/games/index.js — module registry Map<GAME, module>.
// GameManager.pickGame() looks up here; also reads minPlayers for gating.
import { GAME } from "../../src/shared/protocol.js";
import fibbage from "./fibbage.js";

// TODO P3: import split_the_room from "./split_the_room.js";
// TODO P4: import quixort from "./quixort.js";
// TODO P5: import survive_the_internet from "./survive_the_internet.js";
// TODO P7: import bracketeering from "./bracketeering.js";
// TODO P8: import tee_ko from "./tee_ko.js";

export const registry = new Map([
  [GAME.FIBBAGE, fibbage],
  // [GAME.SPLIT, split_the_room],
  // [GAME.QUIXORT, quixort],
  // [GAME.SURVIVE, survive_the_internet],
  // [GAME.BRACKET, bracketeering],
  // [GAME.TEEKO, tee_ko],
]);
