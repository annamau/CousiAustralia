# SERVER + PHONE-CLIENT SPEC — "Despedida de Pablo"

> **What this is:** the implementation contract for `server/` (Node + `ws`, authoritative) and `src/phone/` (plain HTML/CSS/JS controllers). The main agent implements against this. The TV (PixiJS) and the six game modules are specified elsewhere; this doc owns the **platform** (rooms, sockets, lifecycle, the GameManager state machine, the Game-module interface) and the **phone controller**.
>
> **Source of truth for the wire:** `src/shared/protocol.js` — `ROLE`, `GAME`, `PHASE`, `C2S`, `S2C`, `PLAYER_COLORS`, `LIMITS`, `msg()`, `parse()`. This spec never invents a message type outside that file; it only specifies the **`d` (data) payload shape** for each type and the `action`/`screen`/`scene`/`cue` string vocabularies that ride inside the generic envelopes (`C2S.INTENT`, `C2S.HOST`, `S2C.PROMPT`, `S2C.TV`, `S2C.CUE`).
>
> **Locked constraints this honors:** SPANISH player-facing UI; phones-only controllers (no Pixi on the phone); reconnect is MANDATORY (mobile Safari kills sockets on lock); Pablo is identified by a **host-set lobby flag, never a name-match**; host has a **free game-select menu** (any game, any order); MIN 3 / MAX 8; server is authoritative and the phone holds **no** game state.

---

## 0. STACK & RUNTIME FACTS (verified against the repo)

- `package.json`: `"type": "module"` → **all server files are ESM** (`import`, not `require`). `"server"`/`"start"` scripts already run `node server/index.js`.
- Dependencies already installed: `ws@^8.18`, `qrcode@^1.5.4` (confirmed in `node_modules/`). Node's built-in `http`, `fs`, `path`, `os`, `crypto` cover everything else. **No Express, no extra deps.**
- `vite.config.js` builds **two entries** to `dist/`: `index.html` (input `phone`) and `tv.html` (input `tv`), with `base: "./"` (relative asset URLs — critical, see §1.3). Static assets live in `public/assets/{art,audio/{music,sfx,voices}}` and Vite copies `public/` to `dist/` verbatim.
- `src/shared/protocol.js` is imported by **both** the Node server and the browser bundles → it must stay dependency-free/isomorphic (it already is). The server imports it directly as ESM; the phone bundle imports it via Vite.
- Content banks live in `content/banks/*.json` (one per `GAME` id) — the server reads these at startup to feed game modules (§6.4).

**One process, three responsibilities** (`server/index.js`): (a) HTTP static server for the built `dist/` on `:8080`, (b) a `ws` WebSocketServer sharing that same HTTP server, (c) the authoritative room/game runtime. Run from repo root with `node server/index.js` after `npm run build`.

---

## 1. `server/index.js` — HTTP static + WS bootstrap + LAN autodetect

### 1.1 Responsibilities

1. Detect the LAN IP (§1.2).
2. Create a single `http.Server` that serves the Vite build from `dist/`:
   - `GET /` → `dist/index.html` (the **phone** controller).
   - `GET /tv` → `dist/tv.html` (the **TV** display).
   - `GET /assets/...`, `/*.js`, `/*.css`, fonts, OGG, PNG → the matching file under `dist/`.
   - `GET /healthz` → `200 "ok"` (for the startup script to poll readiness).
   - Unknown path that isn't a file → fall back to `dist/index.html` (so a phone that hits a stale URL still lands on the join screen). **Never** fall back for `/tv`-prefixed or `/assets`-prefixed misses — those 404 so build mistakes are visible.
3. Attach the `WebSocketServer` to that same server on path `/ws` (so `ws://<lan-ip>:8080/ws`). Sharing the HTTP server means one port, one firewall hole.
4. Boot the `RoomManager` (§3) and create the single room at startup (this pack runs **one room per process** — see §3.1).
5. On listen, print to the console a host-friendly banner: the TV URL (`http://<lan-ip>:8080/tv`), the phone URL (`http://<lan-ip>:8080`), and the room code. The QR is rendered on the **TV**, not the console (§4.2), but log the encoded URL for debugging.

### 1.2 LAN-IP autodetect

```js
import os from "node:os";
function lanIP() {
  const ifaces = os.networkInterfaces();
  // Prefer a private IPv4 (192.168 / 10.x / 172.16–31) that is up and not internal.
  const candidates = [];
  for (const name of Object.keys(ifaces)) {
    for (const ni of ifaces[name] || []) {
      if (ni.family !== "IPv4" || ni.internal) continue;
      candidates.push({ name, address: ni.address });
    }
  }
  const isPrivate = (a) =>
    /^192\.168\./.test(a) || /^10\./.test(a) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(a);
  const pick = candidates.find((c) => isPrivate(c.address)) || candidates[0];
  return pick ? pick.address : "127.0.0.1";
}
```

- Allow an override env var `HOST_IP` (some routers hand out odd ranges; the host can force it). `const ip = process.env.HOST_IP || lanIP();`
- Allow `PORT` override (default `8080`).
- The detected IP is the **single source of truth** for the QR/join URL — pass it into the room so the TV can render `http://<ip>:8080` (§4.2). The WS URL the phone connects to is derived **on the phone from `location.host`** (§7.3), so the phone never needs the server to tell it the IP — it loaded the page from that IP already.

### 1.3 Static serving notes (don't get these wrong)

- Serve with correct `Content-Type` (map by extension: `.html`, `.js`, `.mjs`, `.css`, `.json`, `.png`, `.jpg`, `.svg`, `.ogg`, `.woff2`, `.ttf`, `.ico`). A wrong MIME on `.js` breaks ESM module loading in the browser.
- `base: "./"` in Vite means built HTML references assets relatively (`./assets/...`). Because `/tv` is served from `dist/tv.html` but the browser URL is `/tv` (no trailing slash, no `.html`), relative asset paths resolve against `/` — which is correct since assets are at `/assets/...`. **Verify** after first build that `/tv` loads its JS/CSS; if relative resolution misbehaves, serve `/tv` and `/tv/` identically and keep asset references rooted at `/assets`.
- Set `Cache-Control: no-store` on the two HTML docs (so a re-run picks up a rebuild); long-cache the hashed `/assets/*` Vite output.
- Gate path traversal: resolve the requested path against `dist/` and reject anything that escapes it (`path.resolve` + `startsWith(distDir)`).

### 1.4 Startup ordering

`build dist/` (CI/dev step) → `node server/index.js` → prints banner → host opens `/tv` on the laptop (TV) → phones scan QR. A separate `start.sh` (out of scope here, already decided in locked-decisions: "separate static server + startup script") runs `npm run build && node server/index.js`; this server must work when launched that way (i.e. it must **not** depend on Vite dev middleware — it serves the static `dist/` only).

---

## 2. Wire-payload vocabulary (the shapes inside the envelopes)

`protocol.js` defines the envelope types. This section pins the **`d` payloads** and the **string vocabularies** the platform owns. Game modules extend the `INTENT.action` / `PROMPT.screen` / `TV.scene` / `CUE.cue` vocabularies for their own needs (§5), but these platform-level ones are fixed.

### 2.1 C2S payloads (phone/TV → server)

| Type (`protocol.js`) | `d` shape | Notes |
|---|---|---|
| `C2S.HELLO` | `{ role, token?, name? }` | First frame after socket open. `role` ∈ `ROLE`. `token` present on reconnect attempts. |
| `C2S.JOIN` | `{ name, roomCode }` | Player joins the lobby. `name` trimmed, ≤ `LIMITS.NAME_MAX` (14). `roomCode` 4-char, case-insensitive. |
| `C2S.RESUME` | `{ token }` | Reconnect with the saved opaque token. Restores the player's slot if within `DISCONNECT_GRACE_MS`. |
| `C2S.HEARTBEAT` | `{}` | Sent by the phone every `LIMITS.HEARTBEAT_MS` (4000). Server replies `S2C.HEARTBEAT_ACK`. |
| `C2S.INTENT` | `{ action, payload }` | Generic gameplay intent. `action` is game-defined (§5.5); `payload` opaque to the platform, validated by the active game module. |
| `C2S.HOST` | `{ action, payload }` | Host-only controls. `action` ∈ the host vocabulary (§2.3). Server gates by `hostId`. |

### 2.2 S2C payloads (server → clients)

| Type | `d` shape | Routed to |
|---|---|---|
| `S2C.WELCOME` | `{ role, token, roomCode, you, snapshot }` | the one socket. `you` = this client's roster entry (or `null` for TV). `snapshot` = current `{phase, game, roster, scoreboard}` so a reconnecting/late client renders immediately. |
| `S2C.ERROR` | `{ code, message }` | the one socket. `code` ∈ §2.4; `message` is Spanish, phone-displayable. |
| `S2C.ROSTER` | `{ players:[{id,name,connected,score,isPablo,color}], hostId }` | **broadcast** (TV + all phones). The canonical roster. |
| `S2C.PHASE` | `{ phase, game?, state }` | **broadcast**. `phase` ∈ `PHASE`. `game` ∈ `GAME` when phase is `INTRO`/`GAME`/`SCOREBOARD` for a specific game. `state` = small game-defined sub-state label (e.g. `"write"`, `"vote"`, `"reveal"`). |
| `S2C.PROMPT` | `{ screen, data }` | **one player** (targeted). `screen` = phone template id (§8.4). `data` = what that screen renders/needs. The platform routes by player id (§3.4). |
| `S2C.TV` | `{ scene, data }` | **TV only** (phones ignore). Rich render payload. |
| `S2C.CUE` | `{ cue, args? }` | **broadcast** fire-and-forget (sfx/voice/beat). TV reacts richly; phone may react minimally (e.g. `submit_blip` affordance). |
| `S2C.HEARTBEAT_ACK` | `{ t }` | the one socket. `t` = server epoch ms (phone can measure latency / detect a dead socket). |

### 2.3 Host action vocabulary (`C2S.HOST.action`) — platform-owned

| `action` | `payload` | Effect |
|---|---|---|
| `start` | `{}` | Lobby → `GAME_SELECT`. Allowed only when `connectedPlayers ≥ LIMITS.MIN_PLAYERS` (3). |
| `set_pablo` | `{ playerId }` | Marks which roster slot is Pablo (`isPablo=true`, clears any prior). **This is the only way Pablo is set** — never name-match. Allowed in `LOBBY` and `GAME_SELECT`. |
| `pick_game` | `{ game }` | `GAME_SELECT` → `INTRO` for `game` ∈ `GAME`. The free menu: any game, any order, repeats allowed. Rejected if `connectedPlayers < module.minPlayers`. |
| `next` | `{}` | Advance the current game/phase forward (skip a hold, go from `SCOREBOARD` → `PORTAL` → `GAME_SELECT`). The active game module decides what "next" means mid-game (§5.5); the platform handles it between games. |
| `skip` | `{}` | Abort the current game back to `GAME_SELECT` (panic button if a round hangs). |
| `portal` | `{}` | Force the `PORTAL` interstitial (host palate-cleanser). |
| `ceremony` | `{}` | Jump to `CEREMONY` (the Australia send-off finale; ends the competitive night). |
| `kick` | `{ playerId }` | Remove a player slot (rare; e.g. a duplicate ghost). |

**Who is the host?** The TV is the canonical host surface (`hostId` defaults to the TV socket). Host actions may **also** be accepted from a designated host *player* if the night runs without a dedicated laptop operator — but the plan assumes a **dedicated non-playing host on the TV/laptop** (experience plan O3). Implement: `hostId` = the TV socket id by default; a `C2S.HOST` from any other socket is rejected with `ERROR{code:"not_host"}` unless that socket's player id has been flagged host. Keep a single `room.hostId`.

### 2.4 Error codes (`S2C.ERROR.code`)

`bad_room` (room code mismatch), `room_full` (≥ MAX_PLAYERS), `name_taken`, `name_invalid`, `not_host`, `not_now` (action illegal in current phase), `min_players` (start/pick below threshold), `bad_token` (RESUME token unknown/expired), `game_error` (module rejected an intent). Each carries a Spanish `message` the phone can show directly (§8.6).

---

## 3. Room / Lobby model (`server/RoomManager.js`, `server/Room.js`)

### 3.1 One room per process

This pack is a single living-room party. **One process = one room.** No multi-room registry, no lobby-of-lobbies. `RoomManager` exists mainly to (a) own the room code, (b) own the socket↔player mapping, and (c) be the seam if a future version wants multiple rooms. Keep `Room` the unit that holds state.

### 3.2 Room code

- 4 uppercase chars (`LIMITS.ROOM_CODE_LEN = 4`), from an **unambiguous alphabet** `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no `O/0`, `I/1`) — drunk people type these on phones.
- Generated once at startup with `crypto.randomInt`. Stable for the process lifetime.
- Join is **case-insensitive** (uppercase the input). The code mostly exists so two parties on the same LAN don't cross streams; the QR carries the URL but **not** the code by default, so the phone still shows a code-entry field as a fallback (§7.2). Optionally encode the code in the QR URL as `?r=CODE` to skip manual entry — recommended (§4.2).

### 3.3 Roster & player record

```js
// Room.players: Map<playerId, Player>
Player = {
  id,            // server-assigned, stable for the night (uuid/short id)
  token,         // opaque reconnect secret (crypto.randomUUID), sent in WELCOME
  name,          // trimmed, ≤14, unique (case-insensitive) within room
  color,         // PLAYER_COLORS[joinIndex % 8] — stable, by join order
  score,         // integer, cumulative across the night
  isPablo,       // host-set flag (default false)
  connected,     // false during the disconnect grace window
  socketId,      // current live socket, or null while disconnected
  joinIndex,     // 0-based, drives color + scoreboard order ties
  graceTimer,    // setTimeout handle holding the slot (cleared on RESUME)
}
```

- **MIN 3 / MAX 8** (`LIMITS`). Joining at 8 connected players → `ERROR{room_full}`. Starting/picking below the threshold → `ERROR{min_players}` / `ERROR{not_now}`.
- The **roster broadcast** (`S2C.ROSTER`) projects only the public fields `{id,name,connected,score,isPablo,color}` + `hostId`. `token`/`socketId`/`graceTimer` never cross the wire.
- `score` persists across games (cumulative night score). Per-game scoring is added in by the game module via `ctx.addScore` (§5.3).

### 3.4 Socket ↔ player routing

- A socket has a `role` (`tv` or `player`) and, for players, a bound `playerId`.
- The server keeps `sockets: Map<socketId, { ws, role, playerId? }>`.
- `S2C.PROMPT` is **per-player**: `ctx.promptPlayer(playerId, screen, data)` looks up the player's current `socketId` and sends only there (or no-ops if disconnected — the prompt is re-sent on RESUME via the snapshot, §6.6).
- Broadcasts (`ROSTER`, `PHASE`, `TV`, `CUE`) go to **all** live sockets (TV + connected phones). `TV`-scene payloads are sent to everyone but the phone client simply ignores `S2C.TV` (§8.2).

### 3.5 Host designation

`room.hostId` = the TV socket id (set when the first `HELLO{role:"tv"}` arrives). If the TV reconnects, `hostId` re-binds to the new TV socket (the TV also uses HELLO/WELCOME/RESUME with a TV token, §6.7). A `C2S.HOST` from a non-host socket → `ERROR{not_host}`.

---

## 4. QR / join surface

### 4.1 What renders where

- The **QR code and the room code render on the TV** (Pixi), not the phone and not the console. The server computes the join URL and the QR data; the TV draws it. Drunk guests scan the TV.
- The server generates the QR as a **data URL (PNG)** with the `qrcode` lib and ships it to the TV inside the lobby `S2C.TV` scene payload (so the TV doesn't need the `qrcode` lib in its bundle).

### 4.2 QR generation (server-side, on lobby entry)

```js
import QRCode from "qrcode";
// joinUrl carries the room code so scanning skips manual entry:
const joinUrl = `http://${ip}:${PORT}/?r=${roomCode}`;
const qrDataUrl = await QRCode.toDataURL(joinUrl, {
  margin: 1, width: 512, errorCorrectionLevel: "M",
  color: { dark: "#111111", light: "#00FFCC" }, // portal cyan, on-theme
});
// → goes into the lobby TV scene: ctx.tv("lobby", { qr: qrDataUrl, code: roomCode, url: joinUrl, players: [...] })
```

- Regenerate only when `ip`/`code` change (effectively once). Cache it on the room.
- The phone reads `?r=CODE` from `location.search` and pre-fills the code (§7.2), so most guests never type it.

---

## 5. The Game-module INTERFACE contract (the heart of this spec)

All six games (`fibbage`, `split_the_room`, `quixort`, `survive_the_internet`, `bracketeering`, `tee_ko`) implement **one** interface. The platform never knows a game's rules — it only drives the lifecycle and routes messages through the module via a **context object**.

### 5.1 Module shape

```js
// server/games/<id>.js — one file per GAME id. ESM default export.
export default {
  id: GAME.SPLIT,        // must equal a value in protocol.GAME
  minPlayers: 3,         // ≥ LIMITS.MIN_PLAYERS; pick_game enforces it
  init(room, ctx),       // called once when the game starts (after INTRO)
  onIntent(player, action, payload, ctx),  // a C2S.INTENT from a player
  tick(dt, ctx),         // called every server tick with elapsed seconds
  onPlayerJoin(player, ctx),     // optional: player (re)connected mid-game
  onPlayerLeave(player, ctx),    // optional: player dropped (grace started)
  onHost(action, payload, ctx),  // optional: host 'next'/'skip' handled in-game
  teardown(ctx),         // optional: cleanup when the game ends
};
```

`init`, `onIntent`, `tick` are **required**; the rest are optional (the platform no-ops if absent).

### 5.2 Lifecycle the platform guarantees

1. Host `pick_game{game}` in `GAME_SELECT` → platform validates `connected ≥ module.minPlayers` → sets phase `INTRO` (TV plays the title sting) → after the intro hold, sets phase `GAME` and calls `module.init(room, ctx)`.
2. While in `GAME`: every `C2S.INTENT` from a connected player → `module.onIntent(player, action, payload, ctx)`. Every server tick → `module.tick(dt, ctx)` (the module runs its own internal sub-state machine: read → write → vote → reveal → score, emitting via `ctx`).
3. The module ends a round/game by calling `ctx.endGame(results)` (or `ctx.toScoreboard()` between rounds) → platform sets `SCOREBOARD`, then on host `next` → `PORTAL` (7s home-base) → `GAME_SELECT`. The module's `teardown(ctx)` runs when leaving `GAME`.
4. Host `skip` → platform calls `teardown` and returns to `GAME_SELECT` immediately.

The module **owns all gameplay timing** inside its own `tick` (the write timer, the vote timer, the reveal drumroll gating). The platform owns only the **between-phase** transitions. The module must never block; `tick(dt)` is cooperative.

### 5.3 The context object (`ctx`) — the module's only door to the world

The platform passes a single `ctx` into every module method. It is the **complete, sandboxed API** a game has. A game module imports `protocol.js` for the enums and otherwise touches nothing global.

```js
ctx = {
  // ── Roster / players ────────────────────────────────────────────
  players(),                    // → array of connected Player records (live only)
  allPlayers(),                 // → includes disconnected-but-in-grace slots
  player(id),                   // → one Player or null
  pablo(),                      // → the Player with isPablo, or null (host-set flag)
  isPablo(id),                  // → bool

  // ── Phase / sub-state ───────────────────────────────────────────
  setSubState(label),           // broadcasts S2C.PHASE{phase:GAME, game:id, state:label}
  endRound(),                   // module-internal: advance its own round counter
  toScoreboard(payload),        // → platform sets SCOREBOARD, emits TV scoreboard scene
  endGame(results),             // → game over: SCOREBOARD then host-advances to PORTAL

  // ── Messaging (wraps protocol.msg + routing) ────────────────────
  promptPlayer(playerId, screen, data),  // S2C.PROMPT → one phone (template router)
  promptAll(screenFn),          // convenience: per-player PROMPT (screenFn(player)→{screen,data})
  tv(scene, data),              // S2C.TV → TV only
  cue(cue, args),               // S2C.CUE → broadcast (sfx/voice/beat)
  broadcastPhase(state),        // S2C.PHASE convenience

  // ── Scoring ─────────────────────────────────────────────────────
  addScore(playerId, delta),    // mutate cumulative score; platform re-broadcasts ROSTER
  setScore(playerId, value),
  scoreboard(),                 // → sorted [{id,name,score,color,isPablo,delta}]

  // ── Content & config ────────────────────────────────────────────
  bank(),                       // → the parsed content/banks/<id>.json for THIS game
  resolveTokens(str),           // → str with {PABLO_EX} etc. substituted (§6.4)
  config,                       // → { minPlayers, timers:{...}, ... } merged defaults+game

  // ── Callbacks / roast wiring ────────────────────────────────────
  flagCallback(text, meta),     // mark a line "callback_eligible" (vote-win/most-picked)
  callbacks(),                  // → harvested callback lines for Bracketeering/ceremony

  // ── Timing helpers (so modules don't hand-roll timers) ──────────
  after(seconds, fn),          // one-shot timer, auto-cleared on teardown/skip
  every(seconds, fn),          // repeating; returns a clear() handle
  now(),                        // server monotonic seconds
};
```

**Invariants the platform enforces around `ctx`:**

- `promptPlayer` to a disconnected player **silently drops** (no throw). The correct view is re-pushed when the player RESUMEs (the snapshot includes the player's current prompt, §6.6).
- `addScore`/`setScore` automatically schedule a `S2C.ROSTER` rebroadcast (debounced to one per tick) so the TV scoreboard and phones stay live.
- All `after`/`every` timers are owned by the platform and **auto-cleared** on `teardown`/`skip`/game-end — a module can never leak a timer into the next game.
- `cue`/`tv` are **fire-and-forget**; modules never await them.

### 5.4 Pablo & roast hooks (cross-cutting)

- A module decides *where* to spotlight Pablo, but **always** via `ctx.pablo()` / `ctx.isPablo(id)` — keyed off the host-set flag. Never compares names. (Mirrors the Juice spec Beat F: `pablo_slot` is authoritative.)
- The "universal drink rule" (Pablo scores 1st → everyone drinks) and per-game drink prompts are **content/TV concerns**, surfaced via `ctx.cue("drink", {who, reason})` and rendered on the TV — the server just emits the cue from the scoring result.
- `ctx.flagCallback` lets Fibbage/Split mark lines that won votes / got most-picked; `ctx.callbacks()` lets Bracketeering and the ceremony harvest "only the jokes that landed" (experience plan §3). The platform stores these on the room across games.

### 5.5 INTENT action vocabulary per game (the `C2S.INTENT.action` strings)

The platform passes these through untouched to `module.onIntent`; listed here so the phone (§8.5) and modules agree on strings. `payload` shapes are the module's contract.

| Game | `action` values | `payload` |
|---|---|---|
| `fibbage` | `submit_lie`, `pick_answer` | `{text}` / `{choiceId}` |
| `split_the_room` | `submit_fill`, `vote` | `{text}` (fills `{{BLANK}}`) / `{vote:"si"\|"no"}` |
| `quixort` | `submit_order` | `{order:[itemId,...]}` (the drag-sorted sequence) |
| `survive_the_internet` | `submit_caption`, `vote` | `{text}` / `{choiceId}` |
| `bracketeering` | `submit_answer`, `bet` | `{text}` / `{matchId, side, amount}` |
| `tee_ko` | `submit_drawing`, `submit_slogan`, `assemble_shirt`, `vote` | `{png}` (dataURL) / `{text}` / `{drawingId, sloganId}` / `{shirtId}` |

The module is responsible for **rejecting** out-of-window intents (`ctx`-side validation) — e.g. a `vote` arriving during the `write` sub-state is dropped (optionally `ERROR{game_error}`). The platform does no game-rule validation.

### 5.6 Module registry

`server/games/index.js` imports all six and exports `Map<GAME, module>`. `pick_game` looks the module up here; an unknown id → `ERROR{not_now}`. This map is also how the platform reads `minPlayers` for the free-menu gating before a game even starts.

---

## 6. Connection lifecycle (the part Safari makes mandatory)

### 6.1 The flow (using only `protocol.js` types)

```
phone opens ws://<host>/ws
  └─ C2S.HELLO {role:"player", token?(localStorage), name?}
        ├─ token present & valid & slot in grace → treat as RESUME (§6.6)
        └─ else → S2C.WELCOME {role, token:NEW, roomCode, you:null, snapshot}
              the phone now shows the JOIN screen
  phone → C2S.JOIN {name, roomCode}
        ├─ validations (§6.3) fail → S2C.ERROR {code,message}
        └─ ok → bind player to socket, persist token client-side,
                S2C.WELCOME {you:<rosterEntry>, snapshot} (re-sent with `you` filled)
                + broadcast S2C.ROSTER
  steady state:
    phone → C2S.HEARTBEAT every 4s  → S2C.HEARTBEAT_ACK {t}
    phone → C2S.INTENT {action,payload} (gameplay)
    server → S2C.PHASE / PROMPT / TV / CUE / ROSTER as the game runs
```

### 6.2 HELLO / WELCOME (token issuance)

- Every socket sends `C2S.HELLO` first. The server replies `S2C.WELCOME` with an **opaque token** (`crypto.randomUUID()`), the `roomCode`, the client's roster entry (`you`, or `null` if not yet joined), and a `snapshot` of room state so the client can render immediately (lobby, or mid-game catch-up).
- For a **fresh** player HELLO (no token, or unknown token): issue a token, but the player is **not yet in the roster** — they must `JOIN`. The token is bound to the player only on successful JOIN (so a token before JOIN is just a session id).
- The token is persisted in **phone `localStorage`** (`despedida_token`, §7.4). It is the reconnect credential.

### 6.3 JOIN validation

- `name`: trim, collapse internal whitespace, ≤ `LIMITS.NAME_MAX` (14), non-empty after trim, printable. Else `ERROR{name_invalid}`.
- Uniqueness: case-insensitive across **connected + in-grace** slots. Collision → `ERROR{name_taken}`. (A reconnecting same-name uses RESUME, not JOIN, so this won't false-positive on the owner.)
- `roomCode`: uppercase-compare to the room's code. Mismatch → `ERROR{bad_room}`.
- Capacity: if connected players already = `LIMITS.MAX_PLAYERS` (8) → `ERROR{room_full}`.
- Phase gate: JOIN is allowed in `LOBBY` freely. **Mid-game join policy:** allow late JOIN as a **spectator slot** that becomes active at the next `GAME_SELECT` (so a latecomer isn't injected into a running round). Simpler acceptable alternative if the module can't absorb a mid-round player: reject with `ERROR{not_now}` ("Únete entre juegos"). Pick the spectator approach; it matches "never re-explain rules to latecomers."

### 6.4 Token resolution & content banks

- `ctx.bank()` returns the parsed `content/banks/<id>.json`. The server loads all six at startup (and may hot-reload on a host action in dev).
- `ctx.resolveTokens(str)` substitutes `{PABLO}`, `{PABLO_EX}`, … from a **token-values map** the server loads from a partner-fills file (e.g. `content/token_values.json`, absent → tokens render as their placeholder draft text already in the bank). `{{BLANK}}` is **left intact** — that double-brace is the live author/in-game fill (Split/Fibbage), filled at runtime by a player's `submit_fill`, not by token resolution. `FILL_FROM_PARTNER: true` fields with no real value fall back to the draft placeholder so the game is fully playable pre-facts.

### 6.5 HEARTBEAT (Safari socket guard)

- The **phone** sends `C2S.HEARTBEAT` every `LIMITS.HEARTBEAT_MS` (4000 ms). Server replies `S2C.HEARTBEAT_ACK{t}`.
- Server also runs the **ws-level ping/pong**: `ws` server pings every ~10 s; a socket that fails to pong within ~8 s is `terminate()`d, which starts that player's **disconnect grace** (§6.6). This catches half-open sockets that app-level heartbeats miss.
- The phone treats **3 missed ACKs** (≈12 s) as "socket dead" → it proactively tears down and re-opens the socket and RESUMEs (§7.5). This is the real Safari mitigation: the phone re-establishes the moment the screen wakes.

### 6.6 DISCONNECT_GRACE + RESUME (the mandatory reconnect)

- On socket close (or ws-ping timeout): mark `player.connected=false`, set `player.socketId=null`, **start a `graceTimer` of `LIMITS.DISCONNECT_GRACE_MS` (30 000 ms)** holding the slot. Broadcast `S2C.ROSTER` (TV greys out the card; the player is *not* removed).
- If the grace timer fires (no reconnect in 30 s): release the slot. If a game is mid-round, the module's `onPlayerLeave` decides how to absorb the loss (e.g. drop their pending vote, auto-fill, or proceed). Broadcast `ROSTER`.
- **RESUME:** a returning phone opens a new socket → `C2S.HELLO{token}` (or `C2S.RESUME{token}`). If the token matches an in-grace (or still-connected-elsewhere) slot: **clear the grace timer**, bind the new socket, `connected=true`, and reply `S2C.WELCOME` with `you` + a **full snapshot** that includes the player's **current prompt** (so they land back on the exact screen — mid-vote, mid-write, scoreboard, whatever). Broadcast `ROSTER`. The module's `onPlayerJoin(player, ctx)` re-pushes the per-player prompt for the current sub-state.
- Token unknown/expired → `ERROR{bad_token}` and the phone falls back to the JOIN screen (clears its stored token). This is the only graceful "you waited too long" path.
- **Critical:** RESUME must restore the player to the **same slot** (same id/color/score). A reconnect that creates a *new* slot is a bug — it breaks the scoreboard and Pablo's flag.

### 6.7 TV lifecycle

The TV uses the same HELLO/WELCOME/RESUME, with `role:"tv"` and its own token in TV `localStorage`. On TV reconnect, `room.hostId` re-binds to the new TV socket and the TV gets a full snapshot to re-render the current phase. If the TV is gone, the room **pauses** host-driven transitions (no `pick_game`) but players stay connected; when the TV returns it resumes. (A dropped TV mid-game does not kill the round — the module keeps ticking; the TV just re-syncs on return.)

---

## 7. Phone client (`src/phone/`) — overview & join flow

### 7.1 Shape & philosophy

- Plain **HTML/CSS/JS**, no framework, no Pixi. Built by Vite from the existing `index.html` entry (`vite.config.js` input `phone`). The phone is a **dumb terminal**: it renders whatever the last `S2C.PROMPT` told it and holds **no authoritative state**. Juice is **input affordance only** (Juice spec §11): `:active` button transforms, a `submit_blip`, a drag ghost, a brush stroke — nothing more.
- **Spanish UI throughout.** **48 px minimum tap targets.** **One task per screen** (drunk players tunnel). No horizontal scroll. High contrast. (Mirrors Juice spec §11 + experience plan trap #2.)

### 7.2 Join screen (the entry, screen `join`)

1. On load, read `?r=CODE` from `location.search`; if present, pre-fill the room-code field (most guests arrive via the TV QR, so the code is auto-filled and they only type a name).
2. Fields: **Nombre** (text, maxlength 14) + **Código de sala** (4 chars, auto-uppercased, only shown/required if not pre-filled). One big **"¡ENTRAR!"** button (≥48 px).
3. Submit → open socket → `HELLO` → `JOIN{name, roomCode}`. On `ERROR`, show the Spanish message inline and stay on the join screen. On `WELCOME` with `you` set → route to the lobby/waiting screen.
4. The name field remembers the last name (localStorage) for fast re-join after a refresh.

### 7.3 WS URL derivation (no IP needed from server)

```js
// The phone loaded from http://<lan-ip>:8080 — reuse that host for the socket.
const wsUrl = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
```

This is why §1.2's detected IP only needs to reach the TV/QR — the phone derives its own socket target from the page it already loaded.

### 7.4 localStorage keys

| Key | Value | Purpose |
|---|---|---|
| `despedida_token` | the WELCOME token | reconnect credential (RESUME) |
| `despedida_name` | last entered name | fast re-join |
| `despedida_room` | last room code | fast re-join |

### 7.5 Connection manager (`src/phone/net.js`)

A small singleton owns the socket and the entire lifecycle so screens never touch the socket directly:

- `connect()` — opens the socket, sends `HELLO{token?}`, starts the 4 s heartbeat interval.
- `send(type, data)` — `ws.send(msg(type, data))`.
- Inbound: `parse()` then dispatch by `t`:
  - `S2C.WELCOME` → store token, hand `you`+`snapshot` to the router.
  - `S2C.PROMPT` → the router swaps to `screen` with `data` (§8.4).
  - `S2C.PHASE` → coarse phase change (e.g. show "esperando…" when a phase has no per-player prompt).
  - `S2C.ROSTER` → update the lobby roster view (and the player's own color/score chip).
  - `S2C.CUE` → optional minimal affordance (e.g. `submit_blip` on lock).
  - `S2C.HEARTBEAT_ACK` → reset the missed-ACK counter.
  - `S2C.ERROR` → toast the Spanish message; on `bad_token` clear `despedida_token` and go to `join`.
  - `S2C.TV` → **ignored** (phones don't render TV scenes).
- **Reconnect logic (mandatory):** on socket `close`/`error`, OR on **3 missed heartbeat ACKs** (≈12 s), OR on `document.visibilitychange → visible` (screen woke from lock — the Safari case): tear down and **re-`connect()`**, which sends `HELLO{token}` → server RESUMEs the slot. Use exponential backoff (250 ms → 2 s cap) while the socket won't open. Show a non-blocking **"Reconectando…"** banner over whatever screen is up; hide it on the next `WELCOME`/`PROMPT`. The player should *never* have to re-type their name after a lock — the token does it.
- `visibilitychange` is the single most important hook: mobile Safari silently kills the socket on lock and there's no `close` event until the page is foregrounded, so a wake **must** force a reconnect probe.

---

## 8. Phone screens (the `S2C.PROMPT.screen` router)

### 8.1 Router (`src/phone/router.js`)

A flat map `screen → render(container, data, send)`. On each `S2C.PROMPT{screen,data}`, the router tears down the current screen and mounts the new one. **Exactly one screen is mounted at a time** (one task per screen). Screens are pure render functions over `data`; they emit intents via `send(C2S.INTENT, {action, payload})` and never hold state beyond the in-progress input.

### 8.2 Phones ignore `S2C.TV`

The TV-render payloads are broadcast to all sockets for simplicity; the phone's net layer drops `S2C.TV` entirely. Splitting attention between an animated phone and an animated TV fails a drunk room (Juice spec §11) — the phone only ever shows what `S2C.PROMPT` dictates.

### 8.3 Platform (non-game) screens

| `screen` | Shown when | Renders |
|---|---|---|
| `join` | pre-join / `bad_token` | name + code fields, "¡ENTRAR!" (§7.2) |
| `lobby` | `PHASE.LOBBY` after JOIN | your name+color chip, the roster (who's in), "esperando al anfitrión…", and — **only on the host's phone if no dedicated TV-host** — host controls are NOT here; host runs the TV. A normal player sees a waiting state. |
| `waiting` | any phase with no per-player task (intros, others' turns, reveals, scoreboard) | big calm "Mira la tele 📺" + your name/color/score chip. The default fallback screen. |
| `gameover` | `CEREMONY` | "Gracias por venir" + your final score; no input. |
| `error` | fatal (room gone) | Spanish message + "Reintentar". |

The **host UI** (set Pablo, start, pick game, next/skip) lives on the **TV/laptop**, not the phone, per the dedicated-host assumption. (If a player-host variant is later needed, add a `host_panel` screen gated by `you.isHost`; out of scope for the default build.)

### 8.4 Per-game input screens

Each game's module sends `S2C.PROMPT{screen, data}` to drive these. All are ≥48 px targets, single-task, Spanish.

| `screen` | Game | `data` | Input → intent |
|---|---|---|---|
| `text_submit` | Fibbage (lie), Split (fill `{{BLANK}}`), Survive (caption), Bracketeering (answer) | `{prompt, placeholder, maxLen, action}` | one text field + "ENVIAR" → `INTENT{action, {text}}`. `action` comes from `data` so one screen serves four games. |
| `choice_vote` | Fibbage pick, Survive vote, Bracketeering (as fallback) | `{question, options:[{id,label}], action}` | a vertical list of ≥48 px option buttons → `INTENT{action, {choiceId:id}}`. Disable own answer where relevant (module marks it `disabled`). |
| `binary_vote` | Split the Room | `{prompt, yes:"SÍ", no:"NO", action}` | two huge SÍ/NO buttons → `INTENT{action,{vote}}`. |
| `drag_sort` | Quixort | `{title, items:[{id,label}], action}` | a vertical **drag-to-reorder** list (§8.7) + "CONFIRMAR" → `INTENT{action,{order:[ids]}}`. |
| `bet` | Bracketeering | `{matchId, options:[{side,label}], maxBet, balance, action}` | pick a side + a coin slider/stepper → `INTENT{action,{matchId,side,amount}}`. |
| `draw` | Tee K.O. | `{suggestion, canvasW, canvasH, action}` | the **touch-draw canvas** (§8.8) + brush/color/eraser strip + "LISTO" → `INTENT{action,{png:dataURL}}`. |
| `slogan` | Tee K.O. | `{suggestion, maxLen, action}` | text field for the shirt slogan → `INTENT{action,{text}}`. |
| `assemble` | Tee K.O. | `{drawings:[{id,thumb}], slogans:[{id,text}], action}` | pick one drawing + one slogan (thumbnails) → `INTENT{action,{drawingId,sloganId}}`. |

After any submit, the screen shows a **"¡Enviado!"** locked state (disabled, checkmark) until the server moves it on with the next `PROMPT`/`PHASE`. The module decides the next screen.

### 8.5 Intent contract recap

The phone only ever sends `C2S.INTENT{action, payload}` for gameplay (and `C2S.JOIN`/`HELLO`/`HEARTBEAT` for lifecycle). The `action` string always comes **from the `data` the server sent** (each prompt names its own `action`), so the phone never hard-codes game rules — it's a generic input surface driven by server data. This keeps all six games working against the same thin client.

### 8.6 Error/affordance UX

- `S2C.ERROR.message` is Spanish and shown directly (toast or inline on `join`). Codes drive behavior (`bad_token`→re-join, `room_full`→stay on join), messages drive display.
- Submit affordance: button `:active` scale-down + optional `submit_blip` on `CUE`; the locked "¡Enviado!" state prevents double-submit. The net layer also **debounces** identical intents (one in-flight per action).

### 8.7 Drag-sort (Quixort) — `src/phone/widgets/dragSort.js`

- A vertical list of item rows (≥48 px tall). Implement reordering with Pointer Events (`pointerdown`/`pointermove`/`pointerup`) so it works for touch + mouse; on drag, lift the row (a drag ghost, slight scale + shadow — the only juice), and reorder the underlying array as the pointer crosses neighbors' midpoints. `touch-action: none` on rows to stop the page scrolling during a drag.
- "CONFIRMAR" sends the current order `[itemId,…]`. The server module compares against the `FILL_FROM_PARTNER` correct order (Quixort bank). No correctness feedback on the phone — the **reveal lives on the TV** (Juice spec §6 Quixort).

### 8.8 Touch-draw canvas (Tee K.O.) — `src/phone/widgets/drawCanvas.js`

- A `<canvas>` sized to a fixed logical resolution (e.g. **512×512**, square — matches `teeko__shirt_template` ~1024² downscaled) with CSS scaling to fit the phone width; draw in canvas pixels, not CSS pixels (account for `devicePixelRatio` for crisp lines).
- Pointer Events for strokes; brush size + a small **color palette** + **eraser** + **undo** (keep a stroke stack) + **clear**. `touch-action: none` on the canvas. Strokes are quadratic-smoothed between points so a drunk finger still looks okay.
- On "LISTO": `canvas.toDataURL("image/png")` → `INTENT{submit_drawing,{png}}`. **Size guard:** flatten to a modest size and consider `image/webp` quality or a max dimension so the dataURL stays well under a sane WS frame budget (target < ~150 KB; a 512² PNG line drawing is typically far smaller). The server forwards the PNG to the TV (which renders it on the shirt within ~1 s, Juice spec §6) and to the `assemble` step.
- Live preview to the TV is **optional** (the Juice spec says the drawing appears on the TV "within 1s" — that can be on submit, not per-stroke, to keep the wire light). Default: send on submit only.

---

## 9. Scoring & broadcast

- **Cumulative night score** lives on `Player.score`. Game modules award per-round/per-game points via `ctx.addScore(id, delta)`; the platform debounces and re-broadcasts `S2C.ROSTER` so the TV scoreboard (Beat D) and each phone's score chip stay live.
- Between games, the platform enters `SCOREBOARD` (TV draws the count-up/reorder drama, Juice spec Beat D; designed for ≤8 rows). The phone shows `waiting` ("Mira la tele 📺") during scoreboard — scoring drama is a **TV** event.
- Pablo's row is tagged on the TV off `isPablo` (host-set). The universal "Pablo 1st → everyone drinks" rule is a `ctx.cue("drink",…)` the TV renders; the server only emits it from the result.
- `ctx.scoreboard()` returns the sorted projection (with per-game `delta`) the module hands to `ctx.toScoreboard(payload)` for the TV scene.

---

## 10. The GameManager state machine (`server/GameManager.js`)

One authoritative machine over `PHASE`. Every transition broadcasts `S2C.PHASE` (and usually a fresh `S2C.TV` scene + per-player `PROMPT`s).

```
                 host start (≥3 connected)
   LOBBY  ───────────────────────────────▶  GAME_SELECT
     ▲                                          │  host pick_game{game} (connected ≥ module.minPlayers)
     │ (first run)                              ▼
     │                                        INTRO   ── title sting hold (TV) ──▶ GAME
     │                                                                              │
     │   host skip (abort)                                                          │ module runs its
     │◀──────────────────────────────────────────────────────────────────────┐    │ own read→write→
     │                                                                         │    │ vote→reveal loop,
 GAME_SELECT ◀── host next ── PORTAL ◀── host next ── SCOREBOARD ◀─────────────┘    │ then ctx.endGame()
     │                                                                              │
     │ host ceremony (any time)                                                     │
     ▼                                                                              │
  CEREMONY  (Australia send-off finale; terminal — night ends)                      │
```

Rules the machine enforces:

- `start` only from `LOBBY` and only with `connected ≥ LIMITS.MIN_PLAYERS` (3); else `ERROR{min_players}`.
- `pick_game{game}` only from `GAME_SELECT`; `game` must be in the registry and `connected ≥ module.minPlayers`; else `ERROR{not_now}`/`min_players`.
- The **free menu**: any game, any order, **repeats allowed** (host can re-run a game). The play order from the experience plan is a *host script*, not engine-enforced. Build order ≠ play order — the engine hard-wires neither.
- `INTRO → GAME` is an automatic timed hold (the TV title sting); `GAME → SCOREBOARD` is module-driven (`ctx.endGame`); `SCOREBOARD → PORTAL → GAME_SELECT` is host `next` (with a `PORTAL` 7 s home-base auto-advance, mirroring Juice `PORTAL_DURATION`). `skip` from `GAME`/`INTRO` → `GAME_SELECT`.
- `ceremony` is reachable from `GAME_SELECT`/`SCOREBOARD`/`PORTAL` and is **terminal** for the competitive night.
- On any phase change, every connected player gets either a fresh per-player `PROMPT` or is parked on the `waiting` screen (no phone is ever left on a stale screen — every transition resolves each phone's view).

---

## 11. Concrete file tree

```
server/
├── index.js              # HTTP static (dist/) + ws bootstrap + LAN-IP autodetect + banner; one room/process
├── http.js               # tiny static-file handler (MIME map, path-traversal guard, SPA fallback, /healthz)
├── ws.js                 # WebSocketServer wiring: HELLO/WELCOME, ws ping/pong keepalive, raw msg() dispatch
├── RoomManager.js        # owns the single Room + room code (unambiguous alphabet) + socket↔player map
├── Room.js               # roster (Player records), scoring, Pablo flag, callbacks store, QR data-url cache
├── GameManager.js        # the PHASE state machine (§10); loads/drives a game module; between-phase logic
├── lifecycle.js          # JOIN/RESUME/HEARTBEAT/DISCONNECT_GRACE timers + snapshot builder (§6)
├── context.js            # builds the per-game `ctx` object (§5.3): messaging, scoring, timers, bank/tokens
├── content.js            # loads content/banks/*.json + content/token_values.json; resolveTokens() ({{BLANK}} preserved)
├── ids.js                # room-code + player-id/token generators (crypto)
└── games/
    ├── index.js          # registry: Map<GAME, module>; imports all six
    ├── fibbage.js        # implements the module interface (§5.1)
    ├── split_the_room.js
    ├── quixort.js
    ├── survive_the_internet.js
    ├── bracketeering.js
    └── tee_ko.js

src/phone/                # built by Vite from index.html (input "phone"); plain HTML/CSS/JS, no Pixi
├── main.js               # entry: boot net + router, mount #app, restore name/token from localStorage
├── net.js                # the connection manager (§7.5): socket, HELLO/JOIN/RESUME, 4s heartbeat,
│                         #   missed-ACK + visibilitychange reconnect, msg()/parse() dispatch
├── router.js             # screen → render() map; mounts exactly one screen per S2C.PROMPT (§8.1)
├── store.js              # tiny local view-state (you, roster, lastPhase) — NOT authoritative
├── screens/
│   ├── join.js           # name + code (?r= prefill), "¡ENTRAR!" → HELLO+JOIN
│   ├── lobby.js          # your chip + roster + "esperando al anfitrión…"
│   ├── waiting.js        # "Mira la tele 📺" fallback (intros/reveals/scoreboard/others' turns)
│   ├── textSubmit.js     # text_submit (Fibbage lie / Split fill / Survive caption / Bracket answer)
│   ├── choiceVote.js     # choice_vote (Fibbage pick / Survive vote)
│   ├── binaryVote.js     # binary_vote (Split SÍ/NO)
│   ├── dragSort.js       # drag_sort (Quixort) — uses widgets/dragSort
│   ├── bet.js            # bet (Bracketeering)
│   ├── draw.js           # draw (Tee K.O.) — uses widgets/drawCanvas
│   ├── slogan.js         # slogan (Tee K.O.)
│   ├── assemble.js       # assemble (Tee K.O. shirt build)
│   └── gameover.js       # ceremony end card
├── widgets/
│   ├── dragSort.js       # pointer-event reorder list + drag ghost (§8.7)
│   ├── drawCanvas.js     # touch canvas → PNG dataURL, brush/color/eraser/undo (§8.8)
│   └── toast.js          # Spanish error/affordance toasts
└── phone.css             # 48px tap targets, one-task layout, high contrast, no h-scroll, Spanish-first

# existing, unchanged:
src/shared/protocol.js    # the wire contract — imported by server/ and src/phone/ alike
index.html                # Vite "phone" entry (loads src/phone/main.js)
tv.html                   # Vite "tv" entry (the PixiJS display — out of scope here)
content/banks/*.json      # per-game content (read via ctx.bank())
```

---

## 12. Implementation checklist (acceptance for the platform layer)

1. `node server/index.js` (after `npm run build`) serves `/` (phone) and `/tv` (TV) from `dist/` on `:8080`, prints the LAN URL + room code banner, and `/healthz` returns `ok`.
2. LAN-IP autodetect picks a private IPv4 (overridable by `HOST_IP`); the QR encodes `http://<ip>:8080/?r=<code>` and reaches the TV via the lobby `S2C.TV` scene.
3. A phone can scan → land on `join` with the code pre-filled → enter a name → appear in `S2C.ROSTER` on the TV and all phones, with a stable color by join order.
4. MIN 3 enforced on `start`; MAX 8 enforced on `JOIN`; `min_players`/`room_full` errors are Spanish and shown on the phone.
5. The host (TV) sets Pablo via `set_pablo{playerId}`; `isPablo` rides every `ROSTER`; no code path ever name-matches Pablo.
6. The free menu works: host `pick_game` runs any game any order (repeats allowed); `minPlayers` gating per module.
7. All six game modules conform to `{id, minPlayers, init, onIntent, tick}` and touch the world **only** through `ctx`; timers auto-clear on `teardown`/`skip`.
8. **Reconnect is bulletproof:** lock a phone (Safari) mid-round → on wake it RESUMEs within ~1–2 s, lands on the **same slot** (id/color/score/Pablo flag) and the **same screen**, without re-typing a name; a 30 s+ absence releases the slot gracefully and the module absorbs the loss.
9. Heartbeat every 4 s with ACKs; ws ping/pong catches half-open sockets; 3 missed ACKs or a `visibilitychange→visible` forces a reconnect.
10. Each phone is always on exactly one screen, ≥48 px targets, Spanish, one task; the drag-sort and draw-canvas widgets produce valid `{order}` / `{png}` payloads; the phone never renders an `S2C.TV` scene.
11. Scores are cumulative across games, broadcast via `ROSTER`, and the scoreboard drama is a **TV** event (phone shows `waiting`).
12. The state machine never lets a transition leave a phone on a stale screen, never auto-advances the play order (host-driven free menu), and reaches the terminal `CEREMONY` only by host action.
