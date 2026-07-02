// ─────────────────────────────────────────────────────────────────────────────
// SHARED WIRE PROTOCOL — the single source of truth for every message that
// crosses the wire between the server, the TV (PixiJS), and the phones (HTML).
//
// Topology (see memory: pixijs-pivot):
//   server (Node + ws, authoritative)  ⇄  TV  (one display client, role "tv")
//   server                              ⇄  phones (N controller clients, role "player")
//
// The server is authoritative. The TV renders what the server tells it. Phones
// send intents (join, submit, vote, …) and never hold authoritative state.
// This file is imported by BOTH the browser bundle and the Node server, so it
// must stay dependency-free and isomorphic.
// ─────────────────────────────────────────────────────────────────────────────

/** Roles a socket can have. */
export const ROLE = Object.freeze({
  TV: "tv",
  PLAYER: "player",
});

/** Top-level game identifiers. PLAY order ≠ build order (see experience plan). */
export const GAME = Object.freeze({
  FIBBAGE: "fibbage",
  SPLIT: "split_the_room",
  QUIXORT: "quixort",
  SURVIVE: "survive_the_internet",
  BRACKET: "bracketeering",
  TEEKO: "tee_ko",
});

/** The high-level phase the whole room is in. The TV swaps scenes on these. */
export const PHASE = Object.freeze({
  LOBBY: "lobby", // joining, waiting for host to start
  GAME_SELECT: "game_select", // the BOARD — host picks the next game (free menu)
  GAME_LOBBY: "game_lobby", // a game is chosen: its own lobby (QR/join/char-select/intro); VIP presses EMPEZAR
  INTRO: "intro", // title sting for the chosen game
  TUTORIAL: "tutorial", // per-game how-to steps + countdown, between INTRO and GAME (VIP may SALTAR)
  GAME: "game", // a game is running (sub-state lives in the game module)
  SCOREBOARD: "scoreboard", // between-round / between-game scores
  PORTAL: "portal", // home-base interstitial between games
  CEREMONY: "ceremony", // Australia send-off finale
});

// ── Messages: PHONE → SERVER ────────────────────────────────────────────────
export const C2S = Object.freeze({
  HELLO: "c2s/hello", // {role, token?, name?}  first message after socket open
  JOIN: "c2s/join", // {name, roomCode}        a player joins the lobby
  RESUME: "c2s/resume", // {token}                 reconnect with a saved token
  HEARTBEAT: "c2s/heartbeat", // {}                keepalive (Safari socket guard)
  // Generic gameplay intent. `action` is game-defined; `payload` is opaque to
  // the platform and validated by the active game module.
  INTENT: "c2s/intent", // {action, payload}
  // Host-only controls (the TV is the host surface; host actions may also arrive
  // from a designated host player — gated server-side).
  HOST: "c2s/host", // {action, payload}  e.g. start_game, pick_game, next, skip
});

// ── Messages: SERVER → CLIENTS ──────────────────────────────────────────────
export const S2C = Object.freeze({
  WELCOME: "s2c/welcome", // {role, token, roomCode, you, snapshot}
  ERROR: "s2c/error", // {code, message}
  ROSTER: "s2c/roster", // {players:[{id,name,connected,score,isPablo,color}], hostId}
  PHASE: "s2c/phase", // {phase, game?, state}  the authoritative room phase
  // A targeted view for ONE client (what THIS phone should show right now).
  // The platform routes it to the addressed player only.
  PROMPT: "s2c/prompt", // {screen, data}   screen = phone-side template id
  // TV-only render payload (rich data the TV draws; phones ignore it).
  TV: "s2c/tv", // {scene, data}
  // Fire-and-forget cue both surfaces may react to (sfx, voice line, beat).
  CUE: "s2c/cue", // {cue, args?}
  HEARTBEAT_ACK: "s2c/heartbeat", // {t}
});

/** Per-player stable colors (lobby + scoreboard). Index by join order.
 *  9 entries so a 9-player party (MAX_PLAYERS) gives everyone a distinct color
 *  (was 8 — the 9th player used to wrap back to player 1's magenta). */
export const PLAYER_COLORS = Object.freeze([
  "#FF0055", "#00FFCC", "#FFD400", "#7C4DFF",
  "#FF6AD5", "#42D9C8", "#FF4500", "#39FF14",
  "#00A8FF",
]);

/** Limits. Party size raised to 9 (was 8) — the TV scoreboard/lobby reflow to
 *  fit 9, and bracketeering still clamps its tournament to a power-of-two ≤8
 *  internally (a 9th real player just doesn't get a bracket seat there). */
export const LIMITS = Object.freeze({
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 9,
  NAME_MAX: 14,
  ROOM_CODE_LEN: 4,
  HEARTBEAT_MS: 4000,
  DISCONNECT_GRACE_MS: 30000, // hold a slot this long after a drop
});

/** Build a message envelope. Keep it tiny and JSON-safe. */
export function msg(type, data = {}) {
  return JSON.stringify({ t: type, d: data });
}

/** Parse safely; returns {t, d} or null. */
export function parse(raw) {
  try {
    const o = JSON.parse(raw);
    if (o && typeof o.t === "string") return { t: o.t, d: o.d ?? {} };
  } catch {}
  return null;
}

// ═════════════════════════════════════════════════════════════════════════════
// VOCABULARIES — the enumerated string sets that ride inside the generic
// envelopes. This is the keystone that makes all 6 games speak ONE contract
// (resolves review Blocker #1: the wire-protocol schism). Gameplay never invents
// a message TYPE; it varies the `action` (C2S.INTENT), `screen` (S2C.PROMPT),
// `scene` (S2C.TV), and `cue` (S2C.CUE) strings below.
//
// Naming: "<game>/<verb>" for game-specific, bare verbs for platform-shared.
// ═════════════════════════════════════════════════════════════════════════════

/** C2S.INTENT actions — what a PHONE asks the server to do during a game. */
export const ACTION = Object.freeze({
  // platform-shared
  SELECT_CHARACTER: "select_character", // {characterId}  pick your Couso persona (join + per-game)
  SAY_PHRASE: "say_phrase", // {}                  play MY character's one-liner aloud on the TV
  BOARD_NAV: "board_nav", // {dir:"up"|"down"} VIP moves the board highlight
  BOARD_PICK: "board_pick", // {}              VIP picks the highlighted game
  BOARD_SHOW_ALL: "board_show_all", // {}      VIP leaves post-game shortcuts for the full board
  SHOW_SCORE: "show_score", // {}             VIP toggles the MARCADOR on the TV board
  END_NIGHT: "end_night", // {}               VIP ends the night → ceremony/credits
  SUBMIT_TEXT: "submit_text", // {text}            generic free-text answer/lie/slogan
  VOTE: "vote", // {choice}          generic single-choice vote (id or "SI"/"NO")
  READY: "ready", // {}              "I've read it / continue"
  FIBBAGE_LIKE: "fibbage/like", // {likedIds:[optionId,...]} scoreless post-vote likes
  // quixort
  REORDER: "quixort/reorder", // {order:[blockId,...]}  drag-sort committed
  // bracketeering
  BET: "bracket/bet", // {matchId, pick, coins}
  TIE_TAP: "bracket/tie_tap", // {matchId, taps?} tie-breaker team tap burst
  // tee k.o.
  DRAW_STROKE: "teeko/stroke", // {points:[[x,y]...], color, size}  live-draw chunk
  DRAW_DONE: "teeko/draw_done", // {png}            final canvas as dataURL PNG
  BUILD_SHIRT: "teeko/build", // {artId, sloganId}  assemble a shirt from dealt pieces
});

/** S2C.PROMPT screens — the phone-side template the addressed player renders. */
export const SCREEN = Object.freeze({
  // platform-shared
  CHARACTER_SELECT: "character_select", // {characters:[{id,name,sprite,color,sheet,tint,taken}], current, action, title}
  WAIT: "wait", // {message}         "esperando al resto…"
  GAME_SELECT_REMOTE: "game_select_remote", // VIP's TV-remote for the board
  TEXT_ENTRY: "text_entry", // {prompt, placeholder, maxLen, seconds}
  VOTE: "vote", // {prompt, options:[{id,label}], seconds}
  LIKE_OPTIONS: "like_options", // {prompt, options:[{id,label}], action}
  VOTE_BINARY: "vote_binary", // {prompt, seconds}   SÍ / NO buttons
  RESULT_HOLD: "result_hold", // {message}  "mira la tele"
  // quixort
  REORDER: "quixort/reorder", // {blocks:[{id,label}], seconds, practice:bool}
  // bracketeering
  BET: "bracket/bet", // {match:{a,b}, coins, seconds}
  TIE_BREAKER: "bracket/tie_breaker", // {side, match:{a,b}, seconds}
  // tee k.o.
  DRAW: "teeko/draw", // {suggestion, seconds}   open the touch canvas
  SLOGAN: "teeko/slogan", // {seconds}            write a slogan
  BUILD: "teeko/build", // {arts:[...], slogans:[...], seconds}
});

/** S2C.TV scenes — what the PixiJS TV renders. One per phase/sub-phase. */
export const SCENE = Object.freeze({
  LOBBY: "lobby",
  GAME_SELECT: "game_select",
  GAME_LOBBY: "game_lobby", // the per-game lobby (QR/roster/char-select/intro/EMPEZAR)
  TUTORIAL: "tutorial", // per-game how-to card: {game, steps:[str], seconds, vip}
  PORTAL: "portal",
  CEREMONY: "ceremony",
  SCOREBOARD: "scoreboard",
  // per-game scene roots (the game module drives sub-state via TV payload `data.state`)
  FIBBAGE: "fibbage",
  SPLIT: "split_the_room",
  QUIXORT: "quixort",
  SURVIVE: "survive_the_internet",
  BRACKET: "bracketeering",
  TEEKO: "tee_ko",
});

/** S2C.CUE cues — fire-and-forget audio/beat triggers. Canonical SFX set from
 *  the asset manifest §0 + juice spec §1.5. Voice is a BUS, not a cue: voice
 *  lines come via {cue:"voice", args:{voiceId, lineId}}. */
export const CUE = Object.freeze({
  SUBMIT_BLIP: "submit_blip",
  EVERYONE_IN: "everyone_in",
  DRUMROLL: "drumroll",
  REVEAL_STING: "reveal_sting",
  CORRECT_DING: "correct_ding",
  WRONG_BUZZ: "wrong_buzz",
  VOTE_TICK: "vote_tick",
  COUNTDOWN_30: "countdown_30",
  WIN_FANFARE: "win_fanfare",
  DOUBLE_WIN_FANFARE: "double_win_fanfare", // bigger/more dramatic than WIN_FANFARE — escalated-stakes wins (e.g. SOBREVIVE A COUSO's doubled-points Final Round)
  ZASCA: "zasca", // punch/impact hit — the twist SLAM in SOBREVIVE A COUSO's reveal ("¡ZASCA!")
  WHOOSH: "whoosh_transition",
  CROWD_OOH: "crowd_ooh",
  GLITCH_STAB: "glitch_stab",
  VOICE: "voice", // args:{voiceId, lineId}  — plays a cloned-voice OGG on the Voice bus
  COUSO_LINE: "couso_line", // args:{playerId?, character, name, text} — persona one-liner: TV ducks bgm, shows a speech bubble, and speaks it
});

/** C2S.HOST actions — the dedicated host (TV surface) drives pacing. Includes
 *  the callback-harvest affordance the experience plan needs (review note #6). */
export const HOST = Object.freeze({
  START_GAME: "start_game", // {}              lobby → first game-select
  PICK_GAME: "pick_game", // {game}            board → that game's GAME_LOBBY
  BOARD_NAV: "board_nav", // {dir:"up"|"down"} TV keyboard backup: move board highlight
  BOARD_PICK: "board_pick", // {}              TV keyboard backup: pick the highlighted game
  EMPEZAR: "empezar", // {}                     VIP (or host) starts round 1 from GAME_LOBBY
  ADD_BOT: "add_bot", // {}                     add a CPU bot (solo/duo playtesting)
  EMOTE_DONE: "emote_done", // {seq}            TV → server: the game-lobby emote `seq` finished; release next
  CUE_DONE: "cue_done", // {id}                 TV → server: COUSO_LINE cue `id` finished; release the next queued line
  SKIP_TUTORIAL: "skip_tutorial", // {}         VIP-only (SALTAR): skip the tutorial, start the game now
  NEXT: "next", // {}                          advance a held beat / continue final scoreboard
  PAUSE: "pause", // {}                         Escape pause menu opened → FREEZE the running game's timers + countdown
  RESUME: "resume", // {}                       Escape pause menu closed → re-arm frozen timers with the remaining time
  SKIP: "skip", // {}                          abort current game → game selection
  TO_BOARD: "to_board", // {}                  Escape menu → game selection board
  TO_GAME_LOBBY: "to_game_lobby", // {}        legacy alias; server redirects to game selection
  SET_PABLO: "set_pablo", // {playerId}        host-set Pablo flag (never name-match)
  FLAG_CALLBACK: "flag_callback", // {text}    mark a line that landed, for harvest
  PICK_CALLBACK: "pick_callback", // {text}    inject a harvested line into a {{BLANK}}
  TO_CEREMONY: "to_ceremony", // {}            jump to the Australia send-off
  NEW_NIGHT: "new_night", // {}                host: reset all scores AND coins + unlock characters for a fresh night
  // P4: crash-recovery resume prompt (shown at TV boot when a recent snapshot exists).
  RESUME_NIGHT: "resume_night", // {}         host chose "retomar la noche anterior"
  FRESH_NIGHT: "fresh_night",   // {}         boot/resume prompt: discard snapshot and start with an empty room
});

/** Platform-wide timing/keepalive truth (resolves review Blocker #2). The Godot
 *  15s/45s values are SUPERSEDED — these are canonical. Mirrors LIMITS above. */
export const TIMING = Object.freeze({
  HEARTBEAT_MS: LIMITS.HEARTBEAT_MS, // 4000
  DISCONNECT_GRACE_MS: LIMITS.DISCONNECT_GRACE_MS, // 30000
  // juice constants (mirror of the juice-spec appendix; do not redesign)
  DRUMROLL_MIN_SEC: 2.0,
  REVEAL_HOLD_SEC: 1.5,
  PORTAL_SEC: 7.0,
  WIPE_SEC: 0.5,
  MAX_STATIC_SEC: 3.0,
  // flow constants for the game-lobby → game runway
  INTRO_SEC: 2.0, // shortened title sting before the tutorial
  TUTORIAL_SEC: 12.0, // how-to card hold; VIP may SALTAR early
});
