> ⛔ **FULLY SUPERSEDED (2026-06-24 PixiJS pivot) — DO NOT BUILD FROM THIS.** The entire
> architecture here (Godot project tree, GDScript GameBase, port 7777, Python static
> server, flat `{type:...}` messages, 15s/45s heartbeat, the Godot-engineer build roster)
> is the abandoned stack. Build against `docs/specs/SERVER_PHONE_SPEC.md`,
> `docs/specs/TV_ENGINE_SPEC.md`, `src/shared/protocol.js`, and `docs/CONTRACT.md`.
> Retained only as a historical record of scoring/phase INTENT.

# TECHNICAL BUILD PLAN — Pablo Couso Farewell Roast Pack (SUPERSEDED — Godot, do not build)
## Godot 4.7 / WebSocket / Phone-as-controller / Spanish 18+

> **Audience:** phases-executor + domain-expert sub-agents.
> **Status:** Architecture-locked. Do not redesign locked items; extend or implement them.
> **Date:** 2026-06-23

---

## 1. PROJECT STRUCTURE

```
CousiAustralia/                    ← repo root (this file)
├── project.godot                  ← Godot 4.7 project file
├── export_presets.cfg
├── start.sh                       ← startup script (§7)
├── content/                       ← EXISTING — plug in as-is
│   ├── banks/                     ← per-game JSON content banks
│   │   ├── split_the_room.json
│   │   ├── quixort.json
│   │   ├── survive_the_internet.json
│   │   ├── fibbage.json
│   │   ├── bracketeering.json
│   │   └── tee_ko.json
│   ├── assets/
│   │   ├── placeholders/          ← CC0 stand-ins, named <game>__<slot>
│   │   ├── pablo/                 ← PARTNER-filled real media
│   │   └── voices/                ← pre-generated OGG clones
│   │       ├── VOZ_PABLO/
│   │       └── VOZ_<friend>/
│   └── plan/                      ← design docs
├── godot/                         ← ALL GODOT SOURCE lives here
│   ├── autoloads/
│   │   ├── Net.gd                 ← WebSocket server + peer registry
│   │   ├── GameManager.gd         ← global state machine, game select
│   │   ├── ContentLoader.gd       ← loads + caches JSON banks + assets
│   │   ├── AudioManager.gd        ← bus tree, cue player, duck/sidechain
│   │   ├── ThemeManager.gd        ← load/unload Theme resource + shader
│   │   └── QRGen.gd               ← QR code generator (pure GDScript)
│   ├── scenes/
│   │   ├── main.tscn              ← root: CanvasLayer stack + autoload wiring
│   │   ├── lobby/
│   │   │   ├── Lobby.tscn         ← waiting room, QR, roster, Pablo-flag UI
│   │   │   └── Lobby.gd
│   │   ├── portal/
│   │   │   ├── Portal.tscn        ← 5-10s interstitial between games
│   │   │   └── Portal.gd
│   │   ├── scoreboard/
│   │   │   ├── Scoreboard.tscn    ← shared end-of-game scoreboard
│   │   │   └── Scoreboard.gd
│   │   ├── game_select/
│   │   │   ├── GameSelect.tscn    ← free host-driven menu (play order ≠ build order)
│   │   │   └── GameSelect.gd
│   │   └── games/
│   │       ├── base/
│   │       │   ├── GameBase.gd    ← abstract base; all games extend this
│   │       │   └── GameBase.tscn  ← shared CanvasLayer + Camera2D
│   │       ├── split_the_room/
│   │       │   ├── SplitTheRoom.tscn
│   │       │   └── SplitTheRoom.gd
│   │       ├── quixort/
│   │       │   ├── Quixort.tscn
│   │       │   └── Quixort.gd
│   │       ├── survive_the_internet/
│   │       │   ├── SurviveTheInternet.tscn
│   │       │   └── SurviveTheInternet.gd
│   │       ├── fibbage/
│   │       │   ├── Fibbage.tscn
│   │       │   └── Fibbage.gd
│   │       ├── bracketeering/
│   │       │   ├── Bracketeering.tscn
│   │       │   └── Bracketeering.gd
│   │       └── tee_ko/
│   │           ├── TeeKO.tscn
│   │           └── TeeKO.gd
│   ├── shared_ui/
│   │   ├── PlayerCard.tscn        ← reusable per-player score row
│   │   ├── TimerBar.tscn          ← countdown bar w/ countdown_30 sfx
│   │   ├── RevealBeat.tscn        ← drumroll → answer reveal (§4 Moment C)
│   │   ├── PabloRoastBeat.tscn    ← Moment F: spotlight pulse
│   │   └── TransitionWipe.tscn    ← black wipe with shader unload
│   ├── shaders/
│   │   ├── crt.gdshader
│   │   ├── halftone.gdshader
│   │   └── scanline_lite.gdshader
│   ├── themes/
│   │   ├── portal.tres
│   │   ├── split_the_room.tres
│   │   ├── quixort.tres
│   │   ├── survive_the_internet.tres
│   │   ├── fibbage.tres
│   │   ├── bracketeering.tres
│   │   └── tee_ko.tres
│   └── fonts/                     ← .ttf copies of OFL fonts
│       ├── Montserrat-Regular.ttf
│       ├── MontserratBold.ttf
│       ├── CourierPrime-Regular.ttf
│       ├── VT323-Regular.ttf
│       ├── LilitaOne-Regular.ttf
│       ├── Shrikhand-Regular.ttf
│       ├── ComicNeue-Regular.ttf
│       ├── Anton-Regular.ttf
│       └── Bangers-Regular.ttf
└── phone_client/
    ├── index.html
    └── app.js
```

**Autoloads registered in project.godot (in order):**
`Net`, `ContentLoader`, `AudioManager`, `ThemeManager`, `GameManager`, `QRGen`

`GameManager` is last so it can call the others at `_ready()`.

---

## 2. NETWORKING LAYER

File: `godot/autoloads/Net.gd` — extends `Node`, autoload singleton.

### Constants
```gdscript
const WS_PORT := 7777
const HEARTBEAT_INTERVAL := 15.0   # seconds
const HEARTBEAT_TIMEOUT  := 45.0   # drop peer if no pong
```

### Peer registry
```gdscript
# keyed by token (String UUID4)
var peers: Dictionary = {}
# peers[token] = {
#   "ws": WebSocketPeer,
#   "name": String,
#   "slot": int,           # 0-based player index, stable across reconnects
#   "connected": bool,
#   "last_pong": float,    # Time.get_ticks_msec()
#   "is_pablo": bool       # host-set flag
# }
var _tcp_server: TCPServer
var _pending: Array[StreamPeerTCP] = []
```

### Lifecycle methods
```gdscript
func start_server() -> void
  # binds TCPServer to WS_PORT
  # starts heartbeat timer (HEARTBEAT_INTERVAL)

func _process(delta: float) -> void
  # 1. accept new TCP connections → push to _pending
  # 2. for each pending: create WebSocketPeer, call accept_stream()
  #    if OPEN → move to peers map (token "PENDING_n" until JOIN received)
  # 3. for each registered peer: ws.poll(); drain get_available_packet_count()
  # 4. heartbeat check: drop peers where now - last_pong > HEARTBEAT_TIMEOUT
```

### Send/broadcast helpers
```gdscript
func send(token: String, msg: Dictionary) -> void
  # serialise to JSON, ws.send_text()

func broadcast(msg: Dictionary, exclude_token: String = "") -> void
  # send to all connected peers, skipping exclude_token

func broadcast_to_game(msg: Dictionary) -> void
  # convenience: broadcast with type already set
```

### Message intake
```gdscript
func _on_packet(token: String, raw: String) -> void
  var msg: Dictionary = JSON.parse_string(raw)
  match msg.get("type"):
    "join":    _handle_join(token, msg)
    "rejoin":  _handle_rejoin(token, msg)
    "pong":    peers[token].last_pong = Time.get_ticks_msec()
    _:         GameManager.on_player_message(token, msg)
  # GameManager owns all gameplay messages; Net owns only protocol-level ones
```

### Join/rejoin
```gdscript
func _handle_join(tmp_token: String, msg: Dictionary) -> void
  # validate room_code matches current session
  # assign new UUID token, slot index
  # send {"type":"welcome","token":token,"slot":slot}
  # broadcast updated roster to all

func _handle_rejoin(tmp_token: String, msg: Dictionary) -> void
  # msg must contain {"token": existing_token, "room": room_code}
  # if token in peers and slot valid:
  #   rebind ws to existing slot, set connected=true
  #   send {"type":"rejoin_ok","slot":slot,"player_state":...}
  # else: send {"type":"error","code":"invalid_token"}
```

### Heartbeat
```gdscript
func _send_heartbeat() -> void
  broadcast({"type":"ping"})

# called by timer every HEARTBEAT_INTERVAL
```

---

## 3. JSON MESSAGE PROTOCOL

All frames are UTF-8 JSON objects with a `"type"` field. Host ↔ Client.

### CLIENT → HOST

| type | fields | when |
|------|--------|------|
| `join` | `room`, `name` | first connection |
| `rejoin` | `token`, `room` | reconnect with stored token |
| `pong` | _(none)_ | reply to host ping |
| `answer` | `token`, `game`, `round`, `payload` | submitting any answer (payload is game-specific) |
| `vote` | `token`, `game`, `round`, `target` | casting a vote |
| `ready` | `token` | player pressed "Listo" on a lobby/waiting screen |

**Split the Room specifics:**
```jsonc
// Author filling the blank
{"type":"answer","game":"split_the_room","round":2,
 "payload":{"blank_text":"…su madre conoce a {PABLO_EX}…"}}

// Voter choosing
{"type":"vote","game":"split_the_room","round":2,
 "target":"si"}        // "si" | "no"
```

### HOST → CLIENT

| type | fields | when |
|------|--------|------|
| `welcome` | `token`, `slot`, `name`, `room` | accepted join |
| `rejoin_ok` | `slot`, `name`, `player_state` | accepted rejoin |
| `error` | `code`, `message` | any error |
| `ping` | _(none)_ | heartbeat |
| `roster` | `players:[{slot,name,is_pablo,score}]` | any roster change |
| `phase` | `game`, `phase`, `data` | state machine step |
| `prompt` | `game`, `round`, `role`, `prompt_data` | what this phone must show |
| `timer` | `seconds_left` | periodic tick while timer runs |
| `results` | `game`, `round`, `breakdown`, `scores_delta` | reveal phase |
| `scoreboard` | `players:[{slot,name,score,rank}]` | after every game |
| `game_over` | `winner_slot` | session end |

**Phase data shapes — Split the Room:**
```jsonc
// HOST→CLIENT: author gets the writing screen
{"type":"phase","game":"split_the_room","phase":"write",
 "data":{"round":2,"prompt":"Si {PABLO} ________, ¿lo haría?",
         "role":"author","timer":60}}

// HOST→CLIENT: voters get SÍ/NO screen
{"type":"phase","game":"split_the_room","phase":"vote",
 "data":{"round":2,
         "statement":"Si {PABLO} se casara con un canguro, ¿lo haría?",
         "role":"voter","timer":30}}

// HOST→CLIENT: reveal — sent to all
{"type":"results","game":"split_the_room","round":2,
 "data":{"statement":"…","si_pct":47,"no_pct":53,
         "super_split":false,"scores_delta":{"slot_1":500}}}
```

**Generic prompt envelope:**
```jsonc
{"type":"prompt","game":"quixort","round":1,
 "role":"player",
 "prompt_data":{"items":["item_a","item_b","item_c"],
                "instruction":"Ordena de menor a mayor trauma"}}
```

---

## 4. SCENE / STATE ARCHITECTURE

### Host global state machine — `GameManager.gd`

```
[INIT]
  └─▶ [LOBBY]       ← waiting for players; host picks Pablo flag; shows QR
        └─▶ [GAME_SELECT]   ← host free-picks game from menu (any order)
              └─▶ [PORTAL]  ← 5-10s Portal interstitial, theme swap
                    └─▶ [GAME_ACTIVE]   ← running game module
                          └─▶ [SCOREBOARD]   ← cross-game tally, 8-row grid
                                └─▶ [GAME_SELECT]  ← loop until host ends session
                                      └─▶ [CEREMONY]  ← finale, outside game modules
```

`GameManager` holds:
- `current_game: GameBase` — null outside GAME_ACTIVE
- `scores: Dictionary` — slot → cumulative int, persists across games
- `pablo_slot: int` — set in LOBBY by host button
- `session_room_code: String` — 4-char alpha generated at startup
- `games_played: Array[String]` — for callback/flag system

### Game module interface — `GameBase.gd`

All six game scripts extend `GameBase`. The contract:

```gdscript
class_name GameBase extends Node

signal game_ended(scores_delta: Dictionary)

# Called by GameManager when this game starts.
# bank: the parsed JSON content bank (Dictionary from ContentLoader)
func start_game(bank: Dictionary, player_slots: Array) -> void: pass

# Called by GameManager when it receives a player message.
func on_player_message(token: String, msg: Dictionary) -> void: pass

# Every game's internal state machine ticks here.
func _process(delta: float) -> void: pass

# Called by GameManager to force-end (time override, host skip).
func force_end() -> void:
  emit_signal("game_ended", {})
```

`GameManager._on_game_ended(scores_delta)` merges into `scores`, transitions to SCOREBOARD, then GAME_SELECT.

### TV screen sync with phone UI

Each game drives both simultaneously:
1. Game calls `Net.broadcast({"type":"phase", ...})` → all phones render the matching UI widget.
2. Game updates its own Godot scene for the TV.
3. Player answers arrive → `GameManager.on_player_message` → dispatched to current game's `on_player_message`.

The phone never has authoritative state. It renders whatever the last `phase` message said.

### Free game-select menu — `GameSelect.gd`

- Displays six game tiles on TV (each with thumbnail + title).
- Host uses keyboard/mouse to select; sends `{"type":"phase","game":"lobby","phase":"game_select"}` so phones show a waiting screen.
- Emits `game_selected(game_id: String)` → `GameManager` loads the scene, loads the bank, calls `start_game()`.
- Play order is never encoded; the menu is always available between games.

---

## 5. PHONE CLIENT

### File structure
```
phone_client/
├── index.html     ← single page; all views are CSS-hidden divs
└── app.js         ← state machine, WebSocket, localStorage, input widgets
```

### `index.html` skeleton
- One `<meta viewport content="width=device-width,initial-scale=1,user-scalable=no">`.
- `#screen-join` — name input + join button (shown only before connection).
- `#screen-wait` — "Esperando…" spinner (default after joining).
- `#screen-write` — `<textarea id="blank-input">` + send button (author, Split the Room).
- `#screen-vote` — two big buttons `#btn-si` and `#btn-no` (voters, Split the Room).
- `#screen-sort` — drag list (Quixort).
- `#screen-draw` — `<canvas id="draw-canvas">` (Tee K.O.).
- `#screen-multipick` — list of tappable options (Fibbage, Survive, Bracketeering).
- `#screen-results` — read-only reveal card.
- `#screen-scoreboard` — player list + scores.
- Montserrat loaded from bundled font or Google Fonts CDN fallback.
- Minimum tap target: 48px height. No horizontal scroll.

### `app.js` design

```js
// --- State ---
const STATE = {
  ws: null, token: null, room: null, name: null, slot: null,
  phase: 'disconnected', retryCount: 0, pingTimer: null
};

// --- Persistence ---
function saveSession() {
  localStorage.setItem('cousi_session',
    JSON.stringify({token: STATE.token, room: STATE.room, name: STATE.name}));
}
function loadSession() { /* returns parsed obj or null */ }

// --- Connection ---
function connect(host_ip, port) {
  STATE.ws = new WebSocket(`ws://${host_ip}:${port}`);
  STATE.ws.onopen  = onOpen;
  STATE.ws.onmessage = onMessage;
  STATE.ws.onclose = onClose;  // triggers auto-reconnect
  STATE.ws.onerror = onError;
}

function onClose() {
  clearInterval(STATE.pingTimer);
  const backoff = Math.min(1000 * 2 ** STATE.retryCount++, 16000);
  setTimeout(() => connect(STATE.host_ip, STATE.port), backoff);
}

// --- Message dispatch ---
function onMessage(event) {
  const msg = JSON.parse(event.data);
  switch (msg.type) {
    case 'welcome':   handleWelcome(msg);  break;
    case 'rejoin_ok': handleRejoin(msg);   break;
    case 'phase':     handlePhase(msg);    break;
    case 'prompt':    handlePrompt(msg);   break;
    case 'results':   handleResults(msg);  break;
    case 'scoreboard':handleScoreboard(msg); break;
    case 'ping':      send({type:'pong'}); break;
    case 'error':     showError(msg);      break;
  }
}

// --- UI switcher ---
function showScreen(id) {
  document.querySelectorAll('[id^="screen-"]')
    .forEach(el => el.style.display = 'none');
  document.getElementById(id).style.display = 'flex';
}

// --- Split the Room widgets ---
// handlePhase calls showScreen('screen-write') or showScreen('screen-vote')
// depending on msg.data.role and msg.phase.
// #btn-si / #btn-no fire send({type:'vote', target:'si'/'no', ...})
// #blank-input + send button fires send({type:'answer', payload:{blank_text:...}})
```

### Join flow
1. Phone opens `http://<ip>:8080` (Python static server, port 8080).
2. `app.js` checks `localStorage` for a saved session.
   - No session → show `#screen-join`; user types name; on submit: `connect(host_ip, 7777)` → on open send `{type:'join', room:'XXXX', name:'…'}`.
   - Session found → `connect()` → on open send `{type:'rejoin', token:'…', room:'…'}`.
3. QR code on TV encodes `http://<ip>:8080?room=XXXX` — `app.js` reads the `?room` param to pre-fill the room code field.

### Host IP discovery in `app.js`
The QR URL contains the LAN IP; `app.js` parses `window.location.hostname` for the WebSocket address. No DNS needed.

---

## 6. THEME SYSTEM

### Per-game theme resource

Each `godot/themes/<game>.tres` is a Godot `Theme` resource that overrides:
- `default_font` → heading font for that game (e.g. `CourierPrime` for Split)
- `Button/normal`, `Button/hover`, `Button/pressed` → recolored from Kenney 9-slice
- `Label/font_color`, `Panel/bg_color` — game accent palette
- `Label/font_size` — minimum 28px body, 48px hero, 56px scores

Body text font (`Montserrat`) is set at the root `Theme` (not per-game) so it cascades everywhere a game theme doesn't override it.

### `ThemeManager.gd`
```gdscript
var _active_shader_layer: CanvasLayer = null

func load_theme(game_id: String) -> void
  # 1. set root Control.theme to load("res://godot/themes/<game_id>.tres")
  # 2. if _active_shader_layer: remove_child + queue_free
  # 3. create new CanvasLayer at layer 10, add ShaderMaterial using game shader
  # 4. _active_shader_layer = new layer

func unload_theme() -> void
  # called before TransitionWipe starts — removes shader layer first
  # sets theme back to base portal.tres

func transition_to(game_id: String) -> void
  # plays TransitionWipe (black wipe ≥ 0.5s via create_tween TRANS_EXPO)
  # mid-wipe: calls unload_theme() then load_theme(game_id)
  # then AnimationPlayer on Portal.tscn (5-10s interstitial) before game loads
```

### Shader loading
Shader uniforms that need animation (e.g. CRT scanline intensity ramping in) are driven via a Property/Value track on an `AnimationPlayer` at the path:
`MeshInstance2D:material:shader_parameter/scanline_intensity`
(not via a dedicated shader track type — use standard Value track as confirmed for Godot 4.7).

### Portal interstitial
`Portal.tscn` is a self-contained scene with:
- Neon background `ColorRect` (pink #FF0055 / cyan #00FFCC / charcoal #111111)
- "DESPEDIDA DE PABLO" wordmark (Lilita One font, placeholder text)
- `pablo_anim/idle` slot (`AnimatedSprite2D` — placeholder static silhouette until partner supplies real animation)
- `portal__music_lobby` `AudioStreamPlayer` (synthwave OGG loop on BGM bus)
- Auto-advances after 7s via `get_tree().create_timer(7.0).timeout`

### Transition flow
```
GAME_ACTIVE ends
  └─▶ TransitionWipe in (0.5s black)
        └─▶ ThemeManager.unload_theme()
              └─▶ Portal scene plays (7s)
                    └─▶ ThemeManager.load_theme(next_game)
                          └─▶ TransitionWipe out (0.5s reveal)
                                └─▶ next game starts
```

---

## 7. STARTUP SCRIPT

File: `start.sh` in repo root.

```bash
#!/usr/bin/env bash
set -euo pipefail

# --- Config ---
STATIC_PORT=8080
WS_PORT=7777      # must match Net.gd WS_PORT
CLIENT_DIR="$(dirname "$0")/phone_client"
GODOT_BIN="godot"   # must be on PATH; 'which godot' to verify
PROJECT_DIR="$(dirname "$0")/godot"

# --- Detect LAN IP (macOS) ---
LAN_IP=$(ipconfig getifaddr en0 2>/dev/null \
      || ipconfig getifaddr en1 2>/dev/null \
      || echo "127.0.0.1")
echo "LAN IP: $LAN_IP"

# --- QR in terminal (requires 'qrencode' — brew install qrencode) ---
JOIN_URL="http://${LAN_IP}:${STATIC_PORT}?room=WAIT"
echo "Join URL: $JOIN_URL"
command -v qrencode &>/dev/null \
  && qrencode -t ANSIUTF8 "$JOIN_URL" \
  || echo "(Install qrencode for terminal QR: brew install qrencode)"

# --- Start static file server ---
echo "Starting static server on :${STATIC_PORT}…"
cd "$CLIENT_DIR"
python3 -m http.server $STATIC_PORT &
STATIC_PID=$!

# --- Start Godot host ---
echo "Starting Godot host…"
cd "$PROJECT_DIR"
$GODOT_BIN --path . &
GODOT_PID=$!

# --- Cleanup on exit ---
trap "kill $STATIC_PID $GODOT_PID 2>/dev/null; echo 'Servers stopped.'" EXIT INT TERM

echo ""
echo "=== COUSI AUSTRALIA RUNNING ==="
echo "  Phones: $JOIN_URL"
echo "  Ctrl+C to stop."
wait
```

### macOS firewall / same-subnet gotchas
- macOS will pop "Do you want to allow incoming connections?" when Godot first binds TCPServer on 7777. Click Allow, or pre-authorize: `sudo /usr/libexec/ApplicationFirewall/socketfilterfw --add $(which godot)`.
- Python http.server also needs Allow on first run.
- All phones must be on the **same WLAN subnet** as the laptop. If some phones use cellular data the WebSocket will fail — enforce this at setup.
- If behind a corporate/managed network: create a mobile hotspot on the MacBook itself (`System Settings > General > Sharing > Internet Sharing`) and connect all phones to that.
- The Godot project's `project.godot` should have `run/main_scene` pointing to `godot/scenes/main.tscn`.

---

## 8. PHASE PLAN FOR THE BUILD

### Phase 1 — Shared Platform + Split the Room (VERTICAL SLICE)

**Ships:**
- Full Godot project skeleton (all autoloads registered, folder structure created)
- `Net.gd` — TCPServer/WebSocketPeer server, accept loop, peer registry, heartbeat, reconnect
- `GameManager.gd` — LOBBY → GAME_SELECT → PORTAL → GAME_ACTIVE → SCOREBOARD state machine (stubs for games 2–6)
- `ContentLoader.gd` — loads `split_the_room.json`, expands `{TOKEN}` placeholders
- `AudioManager.gd` — bus tree Master←BGM←SFX←Voice, AudioEffectCompressor sidechain ducking, OGG cue player
- `ThemeManager.gd` — load/unload theme + shader layer; portal.tres + split_the_room.tres
- `Lobby.tscn` — QR display (QRGen.gd), roster list, Pablo-flag picker, room code
- `Portal.tscn` — 7s interstitial with idle animation slot
- `Scoreboard.tscn` — 8-row animated grid, tween_method score count-up
- `SplitTheRoom.gd + .tscn` — full game loop: prompt read → write phase (60s) → vote phase (30s) → reveal with split meter → scoring (500pts base, 1000pts super split)
- `phone_client/index.html + app.js` — join flow, rejoin/localStorage, screen-write, screen-vote, screen-results, ping/pong
- `start.sh` — static server + Godot launcher + LAN IP detection
- All shared SFX slots wired (submit_blip, drumroll, reveal_sting, vote_tick, win_fanfare)
- Showrunner moments A (title sting), B (drumroll), C (answer reveal), D (scoreboard drama), F (Pablo roast beat)

**Acceptance criteria (concrete + testable):**
1. `./start.sh` starts both servers; prints LAN IP + QR; no errors.
2. Three phones join via QR URL on the same WLAN; roster shows all three names on the TV within 3s.
3. One phone disconnects (airplane mode 10s) → reconnects → same slot, name still shown, no crash.
4. Split the Room: a full round completes (author writes blank → voters vote → reveal shows split % + scores) with 3 phones; scores accumulate on the Scoreboard scene correctly.
5. Scoreboard animates (tween count-up visible); Pablo's row has skull/🇦🇺 marker if Pablo-flag was set.
6. Host selects a second game from GameSelect menu → Portal interstitial plays → (game 2 stub) → returns to GameSelect. Theme swap + shader load verified.
7. Drumroll is non-skippable 2.0s; reveal holds ≥1.5s before transition. Measured by eye.
8. No frame holds >3s static during any phase (idle tween or particle visible throughout).

**Unblocks:** Phase 2 (Quixort) gets Net, GameManager, ContentLoader, phone client, and theme system for free.

---

### Phase 2 — Quixort

**Ships:** `Quixort.gd + .tscn`; phone drag-sort widget (touch-reorder `<ul>` with JS); quixort.tres + VT323 font; glitch_stab SFX; practice-sort first round (unscored); correct-order answer key read from `quixort.json["items"][n]["correct_order"]`; score = per-correct-placement (e.g. 100pts × position).

**AC:** Practice round plays before scoring. Full sort round completes with 3+ phones. Wrong placement triggers glitch shader flash + wrong_buzz SFX.

**Unblocks:** Survive the Internet (shares phone multi-step submission pattern).

---

### Phase 3 — Survive the Internet

**Ships:** `SurviveTheInternet.gd + .tscn`; derangement routing (each player's answer goes to a different player for captioning); 4 fake-website template scenes (review, news, check-in, crowdfund) as `SubViewport`-rendered TextureRect panels; survive_the_internet.tres + Comic Neue; Pablo's cloned voice slot wired (`VOZ_PABLO/` OGGs or fallback silent); Y2K dial-up gag transition (AnimationPlayer + scanline shader ramp); vote widget on phone (multipick screen).

**AC:** Derangement produces no self-loops. All 4 template types render legibly at 1080p. Pablo's voice slot plays (even if placeholder silence). Voting + reveal complete for a 4-player round.

**Unblocks:** Fibbage (similar two-stream submission + reveal).

---

### Phase 4 — Fibbage

**Ships:** `Fibbage.gd + .tscn`; two scoring streams (truth-finder bonus + lie-fool bonus); fibbage.tres + Shrikhand font; 70s film-grain shader; flip-card reveal AnimationPlayer; dup-lie detection (server deduplicates submitted lies, replaces dup with "¡Trampa!" card); fibbage.json bank loader.

**AC:** Dup-lie is caught server-side. Both scoring streams award correctly in a 4-player test. Flip-card reveal fires drumroll → card flip → attribution appears.

**Unblocks:** Bracketeering (complex dual-ledger score management is harder but Fibbage establishes the pattern).

---

### Phase 5 — Bracketeering

**Ships:** `Bracketeering.gd + .tscn`; power-of-2 bracket builder (8-slot default; 16-slot auto-expand for ≥9 players); house filler answers from `bracketeering.json["fillers"]`; bet/vote dual ledger (vote = who-wins, bet = coin wagered, resolved per match); sports-ticker `RichTextLabel` scrolling; bracket__tree `Control` with tween-in reveal per match; Anton font; bracket coin/chip UI.

**AC:** 8-slot bracket fills and advances correctly through all rounds. Bets resolve with correct multiplier. Scoreboard merges vote + bet deltas without double-count. House fillers appear when player count < bracket size.

**Unblocks:** Nothing (Tee K.O. is last and standalone).

---

### Phase 6 — Tee K.O.

**Ships:** `TeeKO.gd + .tscn`; phone draw canvas (`<canvas>` with PointerEvents, color palette, eraser, clear; PNG exported via `canvas.toDataURL()` → base64 sent over WebSocket as `payload.png_b64`); host receives PNG → `Image.load_jpg_from_buffer` / `load_png_from_buffer` → `ImageTexture` → composited onto shirt template `Sprite2D`; slogan text phase (phone sends short string → displayed on shirt); shuffle/deal phase (shirts randomly assigned to other players for voting); vote-for-winner; finale shirt frozen + screenshot prompt (host presses S → `DisplayServer.window_set_mode` + `get_viewport().get_texture().get_image().save_png()`); halftone shader; Bangers font; animated onomatopoeia bursts.

**AC:** Drawing on phone appears on TV shirt within 1s. PNG round-trip works for ≥2 players. Slogan composites correctly over shirt graphic. Shuffle produces no self-assignments. Final shirt PNG saves to disk on host keypress.

---

### Phase 7 — Polish, Voice Integration, and Ceremony

**Ships:** All cloned-voice OGG slots wired into AudioManager cue system; per-game MC voice character selection from `AudioManager`; `Ceremony.tscn` (finale scene: winning Tee K.O. shirt display, group photo slot, each-player-one-sentence beat, Pablo's last-word timer ≤60s, Australia toast animation, `pablo_anim/australia_finale` slot); full callback flag system (GameManager flags answers that win majority vote → `callback_candidates[]` → Bracketeering and Ceremony harvest them); full drinking-rule overlay (outcome-driven text overlay after each scoring moment); 10-foot compliance audit (all fonts at minimums, all timings enforced); performance pass (preload all OGGs at startup, pre-warm AudioStreamPlayers).

**AC:** All 6 games play in sequence through GameSelect in one session without errors. Cloned voice lines play (or placeholder silence) at correct moments. Ceremony completes with Australia animation (placeholder or real). Full run-of-show end-to-end test with ≥4 phones passes all Phase 1 ACs plus game-specific ACs above.

---

## 9. TEAM ROSTER

### Agent roles for phases-executor

**Godot Networking Engineer**
- Owns: `Net.gd`, TCPServer setup, WebSocketPeer polling, peer registry, heartbeat, reconnect, send/broadcast helpers, message routing to GameManager.
- Does NOT touch: game logic, UI scenes, phone client.
- Phase 1 only; later phases call into the established API.

**GameManager / Platform Engineer**
- Owns: `GameManager.gd`, state machine, score accumulation, game-select menu, Pablo-flag system, `ContentLoader.gd` (JSON loading + token expansion), `QRGen.gd`.
- Does NOT touch: per-game logic inside game modules, phone client.
- Phase 1; maintains across all phases when new games plug in.

**GDScript Gameplay Engineer (one instance per game)**
- Owns: one game's `GameBase`-extending script + `.tscn` scene; the game's state machine phases; score delta calculation; calls to `Net.broadcast()`.
- Does NOT touch: phone client, other games, ThemeManager internals.
- Spawned fresh per phase (2–6).

**Web Client Engineer**
- Owns: `phone_client/index.html`, `phone_client/app.js`; all phone-side UI widgets; WebSocket state machine; localStorage; reconnect logic; new input widgets per game (drag sort for Quixort, draw canvas for Tee K.O., multipick for Fibbage/Survive/Bracketeering).
- Does NOT touch: Godot code.
- Active in Phase 1 (core client); extended per game phase.

**Godot UI / Theme Engineer**
- Owns: all `.tres` theme resources, `ThemeManager.gd`, `TransitionWipe.tscn`, `Portal.tscn`, `Scoreboard.tscn`, `PlayerCard.tscn`, `TimerBar.tscn`, font loading; per-game CanvasLayer shader scenes.
- Does NOT touch: game logic, net code, phone client.
- Active Phase 1 (platform UI); new theme per game phase.

**Animation / Juice Engineer**
- Owns: all `AnimationPlayer` tracks, `create_tween()` calls for showrunner moments A–F, `GPUParticles2D` bursts, Camera2D shake (`camera.offset` writes), shader uniform animations (Value track on `material:shader_parameter/<name>`), `AudioStreamPlayer` sync via `tween_callback`, `AudioManager.gd` bus wiring, SFX cue assignments.
- Does NOT touch: game logic, net code, phone client.
- Active Phase 1 for core juice; revisits each phase for per-game moments.

**Content / Voice Integration Engineer**
- Owns: token expansion validation (all `{TOKEN}` values resolve before runtime), cloned-voice OGG drop-in and `AudioManager` cue registration, drinking-rule overlay text, Ceremony scene script, callback flag harvesting.
- Does NOT touch: net code, game logic internals.
- Active Phase 7; reviews content banks in earlier phases.

---

## APPENDIX — Key constants for implementors

```gdscript
# Net.gd
WS_PORT         := 7777
HEARTBEAT_SEC   := 15.0
TIMEOUT_SEC     := 45.0
MAX_PLAYERS     := 8

# Scoring (Split the Room)
SPLIT_BASE_PTS  := 500
SUPER_SPLIT_PTS := 1000   # dead-even 50/50

# Timing non-negotiables
DRUMROLL_MIN_SEC   := 2.0
REVEAL_HOLD_SEC    := 1.5
PORTAL_DURATION    := 7.0
WIPE_DURATION      := 0.5
MAX_STATIC_SEC     := 3.0   # no frame static longer than this

# Font minimums @1080p
FONT_BODY_MIN_PX   := 28
FONT_HERO_MIN_PX   := 48
FONT_SCORE_MIN_PX  := 56

# Camera shake
SHAKE_MAX_OFFSET   := 40.0   # px; write to Camera2D.offset each frame
SHAKE_TRAUMA_BIG   := 0.8
SHAKE_TRAUMA_SMALL := 0.3
```

---

*End of TECHNICAL BUILD PLAN. Next: phases-executor runs Phase 1 with the above agent roster.*
