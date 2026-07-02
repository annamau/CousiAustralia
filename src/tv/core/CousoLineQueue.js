// CousoLineQueue — shared TV-side display queue for COUSO_LINE cues (a player tapped
// "que mi Couso hable" on the phone → the server serializes the lines and fires a
// `couso_line` cue per head). This guarantees ONE speech bubble on screen at a time
// even if cues arrive back-to-back, plays the persona voice, and ACKs HOST.CUE_DONE
// so the server releases the next queued line.
//
// Both the main JOIN lobby (JoinLobbyScene) and the per-game lobby (GameLobbyScene)
// use this — the "QUE DIGA ALGO" button is reachable from the main lobby's
// character-select, so the cue MUST be handled there too (previously it was only
// handled in GameLobbyScene, so pressing the button in the main lobby did nothing).
import { showSpeechBubble } from "./SpeechBubble.js";
import { AudioManager } from "../audio/AudioManager.js";
import { HOST } from "../../shared/protocol.js";

export class CousoLineQueue {
  /**
   * @param {object} opts
   * @param {Container} opts.layer  display layer to mount the bubble in
   * @param {(t:any)=>void} opts.track  scene.track — registers tweens so exit() kills them
   * @param {(action:string,payload:object)=>void} opts.send  ctx.send — issues HOST.CUE_DONE
   * @param {(line:object)=>({x:number,y:number}|null)} opts.anchorFor  finds bubble anchor
   */
  constructor({ layer, track, send, anchorFor } = {}) {
    this._layer = layer;
    this._track = track || (() => {});
    this._send = send || (() => {});
    this._anchorFor = anchorFor || (() => null);
    this._q = [];          // pending {text,name,character,playerId,id}
    this._live = null;     // the live showSpeechBubble handle (or null)
  }

  /** Feed a `couso_line` cue's args. Plays the voice + queues the bubble. */
  push(args = {}) {
    AudioManager.voice(args.character || null); // cloned-voice OGG if present, else ducks bgm
    this._q.push({
      text: args.text || "",
      name: args.name || "",
      character: args.character || null,
      playerId: args.playerId || null,
      id: args.id,
    });
    this._pump();
  }

  /** Show the next line — ONE bubble at a time; ACK CUE_DONE on natural dismissal. */
  _pump() {
    if (this._live) return;
    const head = this._q.shift();
    if (!head) return;
    this._live = showSpeechBubble({
      text: head.text,
      name: head.name,
      layer: this._layer,
      track: this._track,
      anchor: this._anchorFor(head),
      onDone: () => {
        this._live = null;
        if (head.id != null) this._send(HOST.CUE_DONE, { id: head.id });
        this._pump();
      },
    });
  }

  /** Scene teardown: drop pending lines + force-destroy the live bubble. The
   *  showSpeechBubble handle exposes .kill() (idempotent — safe even mid-dwell);
   *  super.exit() kills the tracked tweens, we just clear our refs + the bubble. */
  destroy() {
    this._q = [];
    if (this._live?.kill) { try { this._live.kill(); } catch {} }
    this._live = null;
  }
}
