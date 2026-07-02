// BotDriver — makes CPU bots auto-respond to any prompt, for solo/duo PLAYTESTING.
// A bot is a Player with isBot=true and no socket. When the server would send that
// player a prompt (toPlayer → s2c/prompt), we instead route it here, which schedules a
// plausible intent back through the SAME hooks.onIntent path the real games consume.
// This works for every game with ZERO game-logic changes.
//
// It is deliberately dumb but VALID: it produces well-formed payloads for each SCREEN
// so the game state machine advances exactly as if a human had answered.
import { SCREEN, ACTION } from "../src/shared/protocol.js";

// a tiny 1x1 transparent PNG dataURL — a valid "drawing" for Tee K.O. without a canvas.
const BLANK_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const BOT_LINES = [
  "una cosa muy de Couso", "lo típico de Pablo", "algo que solo él haría",
  "ni me acuerdo, estaba borracho", "pregúntale a Rancaño", "en Australia seguro que sí",
  "como aquella vez en el Gueña", "puro Couso", "no lo voy a decir aquí", "clásico de Pablo",
];

export class BotDriver {
  /**
   * @param rm RoomManager
   * @param hooks the same hooks object ws.js builds (we call hooks.onIntent for bots)
   */
  constructor(rm, hooks) {
    this.rm = rm;
    this.hooks = hooks;
    this._seq = 0;
    this._timers = new Set();
  }

  /** True if this player id belongs to a bot. */
  isBot(playerId) {
    const p = this.rm.room.player(playerId);
    return !!(p && p.isBot);
  }

  /** Called by send.toPlayer when the target is a bot, instead of a socket write.
   *  Only s2c/prompt drives behavior; other message types are ignored for bots. */
  onPrompt(playerId, type, data) {
    if (type !== "s2c/prompt") return;
    const p = this.rm.room.player(playerId);
    if (!p || !p.isBot) return;
    const { screen, data: d } = data || {};
    // stagger bot replies a little so they don't all fire on the same tick (feels live
    // + lets the game's "everyone submitted?" check settle between bots).
    const delay = 500 + Math.floor(Math.random() * 1500);
    this._schedule(() => this._respond(p, screen, d || {}), delay);
  }

  _respond(p, screen, d) {
    if (this.rm._gameManager?.isPaused?.()) {
      this._schedule(() => this._respond(p, screen, d), 250);
      return;
    }
    if (p.currentPrompt?.screen !== screen || p.currentPrompt?.data !== d) return;
    const intent = this._decide(p, screen, d);
    if (!intent) return; // WAIT / RESULT_HOLD / unknown → bot just waits
    try {
      this.hooks.onIntent?.(p, intent.action, intent.payload || {});
    } catch (e) {
      // never let a bot crash the room
      // eslint-disable-next-line no-console
      console.warn("[bot] intent error:", e?.message);
    }
  }

  /** Pick a valid intent for the given screen. Returns {action, payload} or null. */
  _decide(p, screen, d) {
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const line = () => pick(BOT_LINES);

    switch (screen) {
      case SCREEN.CHARACTER_SELECT: {
        // pick a free character if the bot somehow lacks one (addBot pre-assigns)
        const free = (d.characters || []).filter((c) => !c.taken && c.id !== d.current);
        if (d.current) return null; // already has one
        if (!free.length) return null;
        return { action: d.action || ACTION.SELECT_CHARACTER, payload: { characterId: pick(free).id } };
      }

      case SCREEN.TEXT_ENTRY: {
        const action = d.action || ACTION.SUBMIT_TEXT;
        const max = d.maxLen || 80;
        return { action, payload: { text: line().slice(0, max) } };
      }

      case SCREEN.VOTE: {
        const opts = (d.options || []).filter((o) => !o.disabled);
        if (!opts.length) return null;
        const choice = opts[Math.floor(Math.random() * opts.length)].id;
        return { action: d.action || ACTION.VOTE, payload: { choiceId: choice, choice } };
      }

      case SCREEN.VOTE_BINARY: {
        const choice = Math.random() < 0.5 ? "SI" : "NO";
        return { action: d.action || ACTION.VOTE, payload: { choice, choiceId: choice } };
      }

      case SCREEN.REORDER: {
        // Quixort: submit the blocks in their given (shuffled) order — a "guess".
        const order = (d.blocks || []).map((b) => b.id);
        return { action: d.action || ACTION.REORDER, payload: { order } };
      }

      case SCREEN.BET: {
        // Bracketeering: bet the min on a random side.
        const m = d.match || {};
        const pickSide = Math.random() < 0.5 ? "A" : "B";
        const coins = Math.min(d.minBet || 100, d.coins ?? d.minBet ?? 100);
        return { action: d.action || ACTION.BET, payload: { matchId: m.id, pick: pickSide, coins } };
      }

      case SCREEN.DRAW: {
        // Tee K.O.: submit a blank-but-valid PNG.
        return { action: ACTION.DRAW_DONE, payload: { png: BLANK_PNG } };
      }

      case SCREEN.SLOGAN: {
        return { action: ACTION.SUBMIT_TEXT, payload: { text: line() } };
      }

      case SCREEN.BUILD: {
        // Tee K.O.: pick the first dealt art + slogan.
        const art = (d.arts || [])[0];
        const slogan = (d.slogans || [])[0];
        if (!art || !slogan) return null;
        return { action: ACTION.BUILD_SHIRT, payload: { artId: art.id || art, sloganId: slogan.id || slogan } };
      }

      default:
        return null; // WAIT, RESULT_HOLD, etc. — nothing to do
    }
  }

  _schedule(fn, ms) {
    const h = setTimeout(() => { this._timers.delete(h); fn(); }, ms);
    this._timers.add(h);
  }

  /** Drop all pending bot timers (e.g. on teardown / room reset). */
  clear() {
    for (const h of this._timers) clearTimeout(h);
    this._timers.clear();
  }
}
