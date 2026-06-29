// Platform-level character selection: push the picker to a player, handle their
// pick (no-dupes), and broadcast roster. Used on join and per-game. (Player model:
// every player is a Pablo-dino; first joiner = VIP.)
import { SCREEN, ACTION, PHASE } from "../src/shared/protocol.js";
import { CHARACTERS } from "../src/shared/characters.js";
import { toPlayer, broadcastRoster } from "./send.js";

/** Build the character_select prompt data for a given player (marks taken ones). */
export function selectPromptData(room, player, { title = "Elige tu Couso", inGameLobby } = {}) {
  const taken = room.takenCharacters(player.id);
  // derive from phase if not explicitly passed (so refreshes stay lobby-aware)
  // D3: char-select is also reachable in the main LOBBY (PHASE.LOBBY)
  const lobby = inGameLobby ?? (room.phase === PHASE.GAME_LOBBY || room.phase === PHASE.LOBBY);
  return {
    title,
    action: ACTION.SELECT_CHARACTER,
    current: player.character,
    isVip: player.isPablo,
    // PHASE 1: once the night is locked, the pick is permanent — the phone hides
    // the "CAMBIAR" (change) affordance so nobody tries to re-pick.
    locked: room.charactersLocked,
    // D3: the per-pick EMPEZAR button only shows in an explicit per-game lobby (inGameLobby===true).
    // In the main LOBBY (PHASE.LOBBY), the VIP starts via a separate START_GAME handoff
    // — canStart here would create TWO conflicting start paths. Main lobby start is P2b/P3.
    canStart: (inGameLobby === true) && player.isPablo && !!player.character,
    waitingForVip: (inGameLobby === true) && !player.isPablo,
    characters: CHARACTERS.map((c) => ({
      id: c.id, name: c.name, sprite: c.sprite, color: c.color, sheet: c.sheet, tint: c.tint,
      taken: taken.has(c.id) && c.id !== player.character,
    })),
  };
}

/** Push the picker to one player (sets currentPrompt so RESUME restores it). */
export function pushCharacterSelect(rm, player, opts) {
  const data = selectPromptData(rm.room, player, opts);
  player.currentPrompt = { screen: SCREEN.CHARACTER_SELECT, data };
  toPlayer(rm, player.id, "s2c/prompt", { screen: SCREEN.CHARACTER_SELECT, data });
}

/** Re-push the picker to EVERYONE (e.g. after a pick changes who's taken). */
export function refreshAllSelects(rm) {
  for (const p of rm.room.allPlayers()) {
    if (p.connected && p.currentPrompt?.screen === SCREEN.CHARACTER_SELECT) {
      pushCharacterSelect(rm, p);
    }
  }
}

/** Handle a select_character intent. Returns true iff the pick actually landed
 *  (so callers can react — e.g. trigger the game-lobby emote only on a real pick;
 *  a rejected "taken" pick or empty payload returns false). */
export function handleSelectCharacter(rm, player, payload) {
  const id = payload?.characterId;
  if (!id) return false;
  const res = rm.room.selectCharacter(player.id, id);
  if (res.ok) {
    // confirm to the picker (updated taken set) + refresh others so the taken
    // character greys out live + update the roster (TV avatars).
    // D3: char-select confirmation message is appropriate in both GAME_LOBBY and LOBBY
    const inLobby = rm.room.phase === PHASE.GAME_LOBBY || rm.room.phase === PHASE.LOBBY;
    const title = inLobby
      ? (player.isPablo ? "¡Listo! Pulsa EMPEZAR cuando estéis todos." : "¡Listo! Espera a que el VIP empiece.")
      : "¡Listo! Espera al resto.";
    // BUG 2 FIX: compute inGameLobby STRICTLY (only true in the per-game lobby).
    // The confirmation re-push must NOT use the phase-derived default (which would
    // include PHASE.LOBBY and make canStart===true for the VIP in the main lobby,
    // creating two conflicting start paths). In PHASE.LOBBY: inGameLobby=false →
    // canStart stays false. In PHASE.GAME_LOBBY: inGameLobby=true → canStart works.
    const inGameLobby = rm.room.phase === PHASE.GAME_LOBBY;
    pushCharacterSelect(rm, player, { title, inGameLobby });
    refreshAllSelects(rm);
    broadcastRoster(rm);
    return true;
  }
  if (res.reason === "taken") {
    // someone grabbed it first — re-push so they pick another
    pushCharacterSelect(rm, player, { title: "¡Ese ya está cogido! Elige otro." });
  }
  // PHASE 1: res.reason === "locked" — the night is locked, picks are frozen.
  // Do NOT re-push a picker; the late/stale pick is simply ignored.
  return false;
}
