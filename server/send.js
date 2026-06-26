// Outbound messaging helpers over the RoomManager. All wire writes go through here
// so routing (per-player vs broadcast) is consistent. (SERVER_PHONE_SPEC §3.4)
import { msg, S2C } from "../src/shared/protocol.js";

const OPEN = 1; // ws.OPEN

function rawSend(sockEntry, type, data) {
  if (sockEntry && sockEntry.ws && sockEntry.ws.readyState === OPEN) {
    sockEntry.ws.send(msg(type, data));
  }
}

/** Send to one socket entry. */
export function toSocket(sockEntry, type, data) {
  rawSend(sockEntry, type, data);
}

/** Send a per-player message to that player's live socket (no-op if disconnected).
 *  CPU bots have no socket — their prompts are routed to the BotDriver instead, which
 *  schedules an auto-response. (Only registered when bots are added; see index.js.) */
export function toPlayer(rm, playerId, type, data) {
  if (rm._botDriver && rm._botDriver.isBot(playerId)) {
    rm._botDriver.onPrompt(playerId, type, data);
    return;
  }
  rawSend(rm.socketForPlayer(playerId), type, data);
}

/** Broadcast to every live socket (TV + all connected phones). */
export function broadcast(rm, type, data) {
  for (const s of rm.liveSockets()) rawSend(s, type, data);
}

/** Broadcast the current roster to everyone (debounced by the caller as needed). */
export function broadcastRoster(rm) {
  broadcast(rm, S2C.ROSTER, rm.room.roster());
}

/** Broadcast the current phase to everyone. */
export function broadcastPhase(rm, extra = {}) {
  broadcast(rm, S2C.PHASE, { phase: rm.room.phase, game: rm.room.game, ...extra });
}

/** Send a TV-scene payload (phones ignore S2C.TV). */
export function toTV(rm, scene, data) {
  broadcast(rm, S2C.TV, { scene, data });
}

/** Fire a cue to everyone (sfx/voice/beat). */
export function cue(rm, cueName, args = {}) {
  broadcast(rm, S2C.CUE, { cue: cueName, args });
}

/** Error to a single socket. */
export function errorTo(sockEntry, code, message) {
  rawSend(sockEntry, S2C.ERROR, { code, message });
}
