# Plan — Arcade boot + VIP-remote game-select flow (plan-with-review, FULL gear)

> Goal: full arcade-cabinet flow — broken-room START → door-open → trailer → join-lobby (QR +
> Couso-show song) → VIP drives game-select from their phone (TV-remote) with a live points
> ranking + per-game chorus + preview → game → winner video + credits song. Nothing about the
> games revealed before START. TV keyboard kept as backup.
> Gear: FULL (≥3 phases, new VIP-remote protocol + reordered boot, structural lobby/board mismatch).

## Expert team (researched 2026-06-29)
1. Real-time game-flow & protocol architect (+ security seat) — agent `a4974ea39a36875c6`
2. PixiJS 8 TV scene & motion engineer — agent `a37e7d6176106d2e6`
3. Phone controller UX engineer — agent `a02a6d4a7ec0dc458`

---

## Step 4 — Conflicts, gaps, surprises, and the decisions that are YOURS

### STRONG CONVERGENCE (all three agree — these are settled, low-risk)
- **Boot chain (TV-local scenes, no server change):** `BrokenRoomScene(START) → door-open → IntroScene(trailer) → JoinLobbyScene(QR + Couso-show song) → LobbyScene(board)`. Each new scene's key MUST be added to the `main.js:122` phase-suppression guard (today only the trailer is protected) or a server PHASE swaps it off-screen; `lastTV` replays the payload after, so nothing is lost.
- **Join-lobby maps onto the EXISTING `PHASE.LOBBY`** (it already has QR+roster via `pushLobby`, index.js:49-57). No new server phase needed. `HOST.START_GAME` already does `PHASE.LOBBY → GAME_SELECT` — that's the "open the board" action.
- **VIP remote = `C2S.INTENT` gated on `player.isPablo`** (NOT `C2S.HOST` — a phone is never the host socket; ws.js:62-63 would silently drop it). New actions: `ACTION.BOARD_NAV {dir:'up'|'down'}` + `ACTION.BOARD_PICK {}`. Keep `HOST.PICK_GAME` for the TV-keyboard backup.
- **Send DIRECTION, not absolute index.** Server holds the only `room.boardIndex`; both the phone and the (remapped) keyboard mutate it via direction; the server broadcasts the resolved index; the TV board is a pure observer (`_selected` follows the server, never leads). This is what makes keyboard+phone never disagree.
- **Board ranking source = `room.allPlayers()`** (mirror `buildCeremonyPayload`, GameManager.js:518-536) — NOT `ctx.scoreboard()`, whose `_ctx` is torn down between games (would NPE/return []). Server adds `standings:[{id,name,score,color,isPablo}]` to the `GAME_SELECT`/LOBBY TV payload; the board reuses `ScoreboardScene._row` grammar.
- **Non-VIP phones during select = a button-free "el VIP está eligiendo, mira la tele" screen** — NOT a disabled d-pad (the TETR.IO ambiguity bug: a greyed d-pad invites mashing + confusion). The phone renders the d-pad ONLY when `data.isVip`.
- **Accidental-press guards:** UP/DOWN debounce ~250ms (one tap = one game); EMPEZAR one-shot disable (no local re-enable) so a double-tap can't double-start. Both idioms already exist in the codebase (`characterSelect.js:102-106` / `waiting.js:25`).
- **The VIP-EMPEZAR/waiting pattern already exists** (`characterSelect.js:86`) and is the template for the whole remote.

### ⚠️ SCOPE-CHANGE — the music assets are misnamed; NO music plays today (CONFIRM)
**On-disk verified by the scene expert:** the 7 songs you added are at `public/assets/music/{DisplayName}.m4a`
(e.g. `El Cousón.m4a`, `The Couso Show (Lounge Version).m4a`). But the engine loads
`/assets/audio/music/{gid}.ogg` (AudioManager.js:214). **Three mismatches: directory, filename
(display-name vs gid), extension (.m4a vs .ogg).** Until reconciled, every board / per-game / lobby
music call **silently no-ops** (falls back to procedural synth). This is load-bearing for goals #4
(Couso-show in the lobby) and #8 (per-game chorus). → **Resolution is a YOU-decision (D1 below).**

### CONSEQUENTIAL DESIGN DECISIONS (yours — they shape the architecture)

**D1 — Music asset reconciliation (blocks all music).** Two paths:
- (A) **Rename/transcode the 7 files** → `/assets/audio/music/{gid}.ogg` (`fibbage.ogg`, `split_the_room.ogg`, `quixort.ogg`, `survive_the_internet.ogg`, `bracketeering.ogg`, `tee_ko.ogg`, `lobby.ogg`). Clean, matches the engine, no code change. I can transcode `.m4a`→`.ogg` with ffmpeg.
- (B) **Teach AudioManager a `{gid→filename}` map + `.m4a` support** — keeps your filenames, small code change. (`.m4a`/AAC plays in browsers, so `.ogg` isn't strictly required.)

**D2 — "Chorus only" on the board (goal #8).** `music()` loops a WHOLE file; there is no segment support. Options:
- (A) **Play the full song** on the board while a game is highlighted (simplest — the song just starts; cycling games switches songs). Drop "chorus only."
- (B) **Pre-trim `{gid}_chorus.ogg`** assets (you make 6 short chorus clips) — true "chorus on the board."
- (C) **Add `music(name,{start,end})` loop-window** to AudioManager (engine change) so the board loops just the chorus segment of the full song.

**D3 — Join-lobby vs board: how visually distinct?** Both experts flagged this as the one cross-lane choice.
- (A) **New `JoinLobbyScene`** (TV-local, reuses GameLobbyScene's QR card + roster) shown after the trailer; the board (`LobbyScene`) stays separate and appears only when the VIP opens it. Clean separation, one new scene. (Both experts lean here.)
- (B) Reuse the board scene with a "no game selected / joining" mode. Fewer scenes, but muddies the board.

**D4 — Handoff to the remote: manual or auto?** The phone-UX expert recommends **manual** (the VIP presses a "TODOS DENTRO → ELEGIR JUEGO" button in the join-lobby, mirroring the existing EMPEZAR pattern, avoiding a "room fills/unfills on late-joiner churn" race). Auto-push (server shows the remote the instant the room fills) risks the remote flickering on roster churn.
- (A) **Manual** (recommended): VIP presses a button → `HOST.START_GAME` → board opens + remote appears on the VIP's phone.
- (B) **Auto:** server pushes the remote once N players joined.

### Gaps no expert owned (I'll cover in v1)
- **The `start.sh` script** (goal #1 "run server via a script"): a script that builds + boots the server already may exist (a `start.sh` was noted historically) — v1 verifies/creates it. Low risk.
- **Credits song** (goal #9): the ceremony currently plays `music("portal")`, not a dedicated credits track. v1 wires the winner screen to play the relevant song (per D1's naming) — likely the per-game song or `lobby`, your call (folds into D2).
- **Reconnect carries `boardIndex`:** both the protocol + phone experts flagged that a VIP who reconnects mid-board needs the highlight restored — the `welcome` snapshot must carry `boardIndex` + re-push the remote prompt. v1 makes this a Phase requirement + misuse test.

### Surprising findings (change the framing — mostly positive)
- **The join-lobby needs NO new server phase** — `PHASE.LOBBY` already is it. The whole reorder is TV-side scene insertion. ✅ big de-risk on the server.
- **The flicker has a canonical, rAF-free recipe** — Valve light-style strings (`"mmamammmmammamamaaamammma"` at 100ms/char via one `Tweens.to`). Deterministic, perfect for our engine. ✅
- **The VIP-remote authz is trivial** in an authoritative server — one `isPablo` gate on the handler, exactly like EMPEZAR. The whole "designated controller" problem reduces to one line. ✅
- **The win_*.mp4 + preview_*.mp4 already match the engine convention** — only the MUSIC is misnamed. So the video half of goals #8/#9 already works; only audio is blocked.

---

## Step 4 — DECISIONS (resolved by the user 2026-06-29)
- **D1 → Teach the engine to read the `.m4a`s.** Keep the user's files at `public/assets/music/{DisplayName}.m4a`. Add a `{gid→filename}` map + `.m4a` support to AudioManager.music(). On-disk verified: 7 files present (COUS-ORDEN, COUSO K.O., Divide a Couso, El Cousón, LA COUSA MAYOR, SOBREVIVE A COUSO, The Couso Show (Lounge Version)); `public/assets/audio/music/` does NOT exist (every music call no-ops today → procedural synth).
- **D2 → Add a loop-window** `music(name,{start,end})` to AudioManager so the board loops just the chorus segment of the full song (no separate chorus assets).
- **D3 → ⚑ ARCHITECTURE CHANGE: remove the per-game lobby entirely.** "Quitar el QR de las otras escenas y ponerlo SOLO en el main lobby. Los juegos YA NO tendrán lobby." → ONE join lobby (PHASE.LOBBY) carries QR + character-select + roster + the ranking; every player keeps the SAME Couso all night (already the locked-character model). `PICK_GAME` no longer routes through `GAME_LOBBY` — it goes straight to INTRO → TUTORIAL → GAME. **This relocates character-select + the round-start EMPEZAR out of the (now-deleted) per-game GAME_LOBBY into the main lobby**, and changes the flow machine: today `pickGame → _enterGameLobby(PHASE.GAME_LOBBY: QR/char-select/EMPEZAR) → empezar → INTRO` (GameManager.js:210-311, characterFlow.js:12 gates char-select on PHASE.GAME_LOBBY). New: char-select happens in the main lobby; `pickGame → INTRO` directly.
- **D4 → Manual handoff.** The VIP presses a "TODOS DENTRO → ELEGIR JUEGO" button on their phone (gated isPablo) → `HOST.START_GAME` opens the board + pushes the remote screen to the VIP. Mirrors the existing EMPEZAR pattern; avoids the late-joiner churn race.

> ⚑ D3 is a flow-machine change (char-select relocation + pickGame→INTRO bypass of GAME_LOBBY). It will be folded into v1 and VERIFIED by the protocol expert in the Step-7 cross-check against live code, since it reshapes the phase machine the join-lobby/board/remote all ride on.

---

# v1 PLAN

## Goal
Ship the full arcade flow (broken-room START → door → trailer → single join-lobby w/ QR+char-select+ranking+Couso-show → VIP phone-remote game-select w/ chorus+preview → game → winner video + credits song) with ONE join lobby (no per-game lobbies), the VIP driving from their phone, TV keyboard as backup — all existing suites (1073 tests) staying green.

## Current state (verified, file:line)
- Boot: `src/tv/main.js:86-89` → IntroScene(trailer) → goLobby → SCENE.LOBBY (board). No START scene.
- Flow machine: `pickGame` (GameManager.js:210) → `_enterGameLobby` (`:232`, PHASE.GAME_LOBBY w/ QR+char-select+EMPEZAR) → `empezar` (`:290`) → PHASE.INTRO (`:311`) → `_enterTutorial` (`:321`) → GAME. Char-select pushed in the per-game lobby (`:244-249`, characterFlow.js:12 gates on PHASE.GAME_LOBBY).
- Board selection is TV-LOCAL (`LobbyScene._selected`); server has no `boardIndex`. Keyboard 1-6 fire `HOST.PICK_GAME` directly (main.js:163-168); no navigation, no remote.
- Music: 7 `.m4a` at `public/assets/music/{DisplayName}.m4a`; engine loads `/assets/audio/music/{gid}.ogg` (AudioManager.js:214) — `public/assets/audio/music/` MISSING → no music plays. `music()` loops whole files (no segment support).
- Ranking data: `room.allPlayers()` sorted (buildCeremonyPayload, GameManager.js:518-536). `ctx.scoreboard()` NPEs between games (`_ctx` torn down).
- Tests today: char_lock 21, voice_queue 19, ceremony 24, couso 131, + 6 game suites 878 = **1073**, all green.

## Phases (vertical slices; each independently shippable + browser-verified + committed)

### P1 — Audio foundation (D1+D2): make the 7 songs actually play, + loop-window
**Changes:** AudioManager.music() gains (a) a `MUSIC_FILES` `{gid→"public path"}` map covering the 7 display-name `.m4a`s + the `lobby` key; (b) `.m4a` URL support (try the mapped file, keep `.ogg` fallback); (c) an optional `{start,end}` loop-window arg — on `timeupdate`, when `currentTime≥end` seek to `start` (or use loop + a seek-on-load to `start`). Add a `gameMeta`-aligned gid→file table.
**Why first:** every later phase (lobby song, board chorus, credits) depends on music working; it's leaf, zero-flow-risk, and instantly browser-verifiable (hear it / assert `audioEl.src` + `currentTime` loops within the window).
**Risk:** LOW. Primary risk: a wrong gid→filename mapping (silent no-op) → mitigated by a unit test asserting every gid maps to an on-disk file.
**Diff:** ~80 lines. **Drives:** scene expert req #3 + D1/D2.

### P2 — Single join-lobby (D3 part A): QR + char-select + ranking in PHASE.LOBBY; remove per-game lobby
**Changes (SERVER):** (1) `pickGame` (GameManager.js:210) no longer calls `_enterGameLobby`; from GAME_SELECT it goes **straight to INTRO** (inline the lock+`_setPhase(INTRO)`+tutorial-arm from `empezar`, GameManager.js:310-316). (2) Char-select + the round-start move to the main lobby: in PHASE.LOBBY push char-select to each joiner (characterFlow.js:12 — accept PHASE.LOBBY, not just GAME_LOBBY); `HOST.EMPEZAR`/`START_GAME` from the lobby = "lock the night + open the board" (the existing LOBBY→GAME_SELECT, GameManager.js:191-206 — fold the lock here). (3) `_pushLobby`/`pushLobby` (index.js:49) carries `standings` (from `allPlayers()`), QR, roster, vip, char-select state. (4) Delete/retire the per-game `GAME_LOBBY` path (`_enterGameLobby`, `_pushGameLobby`, the GAME_LOBBY JOINABLE/emote-in-lobby branches) — or keep PHASE.GAME_LOBBY unused behind a guard if removal is too broad for one phase (cross-check decides).
**Changes (TV):** new `JoinLobbyScene` at SCENE.LOBBY (QR card + roster + char-select roster + a ranking panel reusing ScoreboardScene._row grammar + `AudioManager.music("lobby")`). The old board moves to SCENE.GAME_SELECT only.
**Changes (PHONE):** char-select screen shows in the main lobby (it already exists — just reachable in PHASE.LOBBY); the VIP gets the "TODOS DENTRO → ELEGIR JUEGO" button (D4) that fires HOST.START_GAME.
**Why second:** establishes the one-lobby structure the remote + board ride on; the char-lock model already supports "same Couso all night," so this is mostly relocation.
**Risk:** MED-HIGH (flow-machine surgery). Primary risk: a reconnect/JOINABLE path still expecting GAME_LOBBY → blank phone. Mitigated by integration tests on the new pickGame→INTRO + lobby char-select + the existing char_lock suite staying green.
**Diff:** ~300 lines (flag for review depth — the cross-check will confirm whether to split server-removal from TV-scene).
**Drives:** D3, protocol expert reqs #5, scene expert req #2.

### P3 — Authoritative board highlight + VIP phone-remote (the core new feature)
**Changes (PROTOCOL):** add `ACTION.BOARD_NAV {dir:'up'|'down'}` + `ACTION.BOARD_PICK {}` + a `SCREEN.GAME_SELECT_REMOTE` (protocol.js). **Changes (SERVER):** `room.boardIndex` (int, persistent Room, default 0); `onIntent` handles BOARD_NAV/BOARD_PICK gated `player.isPablo && room.phase===GAME_SELECT` + a ~120ms per-VIP throttle (mirror `_lastPhraseAt`); BOARD_NAV mutates `boardIndex` over shared `BOARD_ORDER` and re-pushes `SCENE.GAME_SELECT {games, selectedIndex, standings}`; BOARD_PICK → existing `pickGame(BOARD_ORDER[boardIndex])`. The remote screen is pushed to the VIP on START_GAME and re-pushed on each nav (carries `{isVip,current:{id,name},games,index}`). `welcome` snapshot carries `boardIndex` + re-pushes the remote prompt for the VIP. **Changes (TV):** board consumes `selectedIndex` from the server (`_selected` follows, never leads); the remapped keyboard ↑/↓ send the same BOARD_NAV-equiv (host action) so both inputs converge; Enter/S = BOARD_PICK-equiv. **Changes (PHONE):** new remote screen (vip-badge, "AHORA: «name»", big UP/DOWN ≥96px ≥24px gap, EMPEZAR JUEGO gold) + non-VIP button-free "el VIP está eligiendo, mira la tele" screen; UP/DOWN debounce ~250ms, EMPEZAR one-shot disable.
**Why third:** needs P2's GAME_SELECT board + P1's audio (chorus on nav lands in P4).
**Risk:** MED (new protocol + authz). Primary risk: a non-VIP driving the board, or keyboard/phone highlight desync. Mitigated by the isPablo gate misuse test + the "both send direction, server holds one index" design.
**Diff:** ~280 lines. **Drives:** protocol reqs #1-4, phone reqs #1-5.

### P4 — Chorus + preview on nav, winner video + credits song (wire the media to the flow)
**Changes:** on board highlight change (server `selectedIndex` → TV), the board calls `AudioManager.music(gid, {start,end})` (the chorus window from P1) + the already-wired `_loadPreviewVideo(gid)` (already browser-verified). On the ceremony/scoreboard, swap `music("portal")` → the credits song (per D1 mapping; the winner video hook already works). Define the 6 chorus `{start,end}` windows (a small per-gid constant; values eyeballed from the songs, tunable).
**Why last:** pure media wiring on top of the working board/remote; lowest structural risk, highest polish.
**Risk:** LOW. Primary risk: rapid nav spamming `music()` leaks audio nodes → mitigated by the existing `stopMusic()`-first in `music()` + a "cycle 6 games fast, assert ≤1 live audio element" browser check.
**Diff:** ~120 lines. **Drives:** goals #8/#9, scene expert reqs.

### P5 — `start.sh` boot script + BrokenRoom START scene + door (goal #1-2)
**Changes:** verify/author `start.sh` (build dist + `node server/index.js`, print the LAN URL + QR hint). New `BrokenRoomScene` (TV-local, registered + goTo'd in main.js BEFORE the trailer at `:89`): dark room, spotlight flicker via ONE tracked `Tweens.to` indexing the Valve string `"mmamammmmammamamaaamammma"` at 100ms/char (loop), a START button → door-open + white-bloom tween → `goIntro()` → IntroScene. Add BrokenRoom + JoinLobby keys to the `main.js:122` phase-suppression guard; one-shot latches on each handoff.
**Why last:** it's the cosmetic front-door; everything behind it already works, so it can't block the functional flow. (Could be P1 for "see something immediately," but it has zero dependencies either way and is the safest to do last.)
**Risk:** LOW. Primary risk: rAF/setTimeout creeping into the flicker, or the boot chain racing a server phase. Mitigated by the Tweens-only rule + the suppression-guard test.
**Diff:** ~200 lines. **Drives:** scene expert reqs #1, #5, goals #1-2.

## Math/scale sanity
- Tests: 1073 today → each phase ADDS tests, never removes; target ≥1073 green after every phase.
- Concurrency: party scale ≤ ~12 phones on a LAN; the board re-push on nav is one `toTV` broadcast per keypress, throttled 120ms server-side → ≤8 msg/s worst case, trivially within ws capacity.
- Audio elements: invariant ≤1 live music element (music() calls stopMusic() first); verified by P4's fast-cycle check.

## Threat model (P3 touches phone→server input + a privilege boundary)
- **Spoofing (a non-VIP claims control):** a non-VIP phone sends BOARD_NAV/BOARD_PICK → MUST change zero server state. Covered by: P3 misuse test "non-VIP BOARD_NAV leaves boardIndex unchanged."
- **Tampering/injection (bad payload):** `dir` not in {'up','down'}, or BOARD_PICK in the wrong phase → ignored. Covered by: P3 unit test "BOARD_NAV with junk dir is a no-op" + the `phase===GAME_SELECT` guard.
- **Info disclosure:** the remote payload carries only game names + the player's own isVip — no secrets. N/A beyond the existing roster exposure.
- **Privilege elevation (flood/DoS):** a held arrow / spam → server-side ~120ms throttle per VIP. Covered by: P3 unit test "rapid BOARD_NAV is throttled."

## Operational readiness
- Observability: server logs each phase transition + each BOARD_NAV (dir, resolved index, playerId) — grep-able in the LAN console.
- Rollout: single LAN deploy (no canary needed — it's a party app run from one laptop). Each phase is a commit on main; rollback = `git revert` that commit.
- Kill switch: the TV keyboard backup (1-6/S/N) remains wired throughout, so if the phone remote misbehaves at the party, the host drives from the laptop. This is the built-in fallback.
- Runbook: `./start.sh` → open `/tv` on the big screen → players scan QR → VIP presses ELEGIR JUEGO → ↑/↓ + EMPEZAR.

## Test-first scaffold (write BEFORE prod code, per phase)
- **P1:** unit — every gid in MUSIC_FILES maps to a file that exists on disk (7); `.m4a` URL chosen over missing `.ogg`; loop-window seeks to start at end; music(x) then music(x) is a no-op; stopMusic clears. misuse — music("__nonexistent__") doesn't throw, falls back. (no integration — leaf)
- **P2:** unit — pickGame from GAME_SELECT sets PHASE.INTRO (not GAME_LOBBY); char-select pushed in PHASE.LOBBY; START_GAME from LOBBY locks characters + → GAME_SELECT; standings present in lobby payload. integration — full join→lobby-char-select→START_GAME→board→pickGame→INTRO with 3 players; a late joiner in PHASE.LOBBY still gets char-select; the char_lock(21) suite stays green. misuse — a 2nd char-select after lock is rejected (existing lock guard) + reconnect in PHASE.LOBBY re-renders char-select not a blank.
- **P3:** unit — BOARD_NAV up/down wraps boardIndex over BOARD_ORDER; broadcast carries selectedIndex; BOARD_PICK → pickGame(highlighted); welcome snapshot carries boardIndex. integration — VIP navigates 3 steps, board echoes each; keyboard ↑ and phone DOWN converge on one index. misuse — **non-VIP BOARD_NAV/BOARD_PICK = no-op (authz)**; junk dir = no-op; rapid nav throttled.
- **P4:** unit — board highlight change calls music(gid,{start,end}) with that gid's window; ceremony plays the credits song not "portal". integration — cycle all 6, each loads preview_{gid}.mp4 + its chorus. misuse — cycle 6 fast → ≤1 live audio element (no leak).
- **P5:** unit — flicker driven by a tracked Tweens (no setTimeout/rAF in the scene); START → goIntro latch fires once. integration — boot chain BrokenRoom→trailer→JoinLobby→board doesn't get yanked by a server phase (suppression guard). misuse — re-fired START event can't double-advance (one-shot latch).

## Open questions (for the cross-check)
1. **P2 removal scope:** fully delete the GAME_LOBBY phase/scene, or leave it unused behind a guard? (Diff size + reconnect-path safety — protocol expert verifies against live JOINABLE/resume code.)
2. **Where exactly does the night-lock flip now?** Today it's in `empezar` (GameManager.js:310). With char-select in the main lobby + pickGame→INTRO, the lock should flip when the VIP opens the board (START_GAME) OR on the first pickGame. Protocol expert to confirm the cleanest single point.
3. **Chorus windows:** the 6 `{start,end}` values are eyeballed in P4 — fine to tune live, or does the user want exact timestamps? (Non-blocking.)

## Team Roster (for phases-execution)
- **Real-time game-flow & protocol architect** (+security) — agent `a4974ea39a36875c6`. Binding: VIP remote rides C2S.INTENT gated `isPablo && phase===GAME_SELECT` + throttle; send direction not index; server holds the only boardIndex; standings from allPlayers() not ctx.scoreboard(); welcome snapshot carries boardIndex. Owns: server/GameManager.js, server/index.js, server/characterFlow.js, server/lifecycle.js, src/shared/protocol.js. Does-not-touch: TV Pixi, phone CSS.
- **PixiJS 8 TV scene & motion engineer** — agent `a37e7d6176106d2e6`. Binding: all animation via tracked Tweens (no rAF/setTimeout in scenes); Valve flicker string; new scenes in the suppression guard; video cleanup in exit(); ranking panel from server `standings`; the music-asset contract (D1). Owns: src/tv/scenes/*, src/tv/main.js, src/tv/audio/AudioManager.js. Does-not-touch: server, phone.
- **Phone controller UX engineer** — agent `a02a6d4a7ec0dc458`. Binding: remote payload carries current.name+games+index+isVip; UP/DOWN debounce 250ms; EMPEZAR one-shot; non-VIP gets a button-free waiting screen (no disabled d-pad); RESUME re-renders the remote. Owns: src/phone/screens/*, src/phone/main.js, src/phone/phone.css. Does-not-touch: server, TV.

---

# v2 — HARDENED (deltas on v1, after the 4-verifier cross-check)

All 4 verifiers (3 lane cross-checks + fresh-eyes) confirmed the architecture is SOUND. Corrections are precise, not structural. The single biggest change: **split P2** (per fresh-eyes + protocol expert).

## What v1 got wrong (quote → correction → proof)
1. **v1: "delete `_enterGameLobby` / the GAME_LOBBY phase."** → WRONG, unsafe. `HOST.TO_GAME_LOBBY` (GameManager.js:601-603), `skip`'s ok-list (`:454`), AND **two char_lock tests call `_enterGameLobby` directly** (test/character_lock.test.mjs:115,136). → **CORRECTION: keep PHASE.GAME_LOBBY + `_enterGameLobby` DEFINED but unreferenced from the main flow.** Delete only the `pickGame→_enterGameLobby` edge; delete-or-repoint the `TO_GAME_LOBBY` case (→ `skip`/GAME_SELECT). The emote/voice-queue clears + `_pushGameLobby`/`refreshGameLobby` become dead-but-harmless (only fire when phase===GAME_LOBBY).
2. **v1: "fold the lock into START_GAME."** → INCOMPLETE — it's a MOVE **and DELETE**: `setCharactersLocked(true)` must be ADDED to `start()` (GameManager.js:202) AND REMOVED from `empezar` (`:310`), or it double-fires. Verified no test asserts `empezar` flips it (char_lock asserts via direct `setCharactersLocked`/`newNight`/`_enterGameLobby`), so the move is clean.
3. **v1: "keeps all 1073 suites green."** → UNDERSOLD. `test/fibbage_e2e.mjs:61` asserts `PICK_GAME→phase==="intro"` with no EMPEZAR — **broken against TODAY's code** (pickGame→GAME_LOBBY waits for EMPEZAR; the e2e hangs). **D3 FIXES this e2e** (restores the pickGame→intro contract it encodes). v2 claims D3 *repairs* fibbage_e2e, not merely preserves green.
4. **v1: EMPEZAR-JUEGO one-shot template = `characterSelect.js` (SAY_PHRASE), "waiting.js:25".** → WRONG template + wrong line. SAY_PHRASE (characterSelect.js:102-106) **re-enables after 2s** → would allow a double-start. The correct one-shot is **`waiting.js:33`** (`btn.disabled=true`, NO re-enable; construction `:19-21`, handler `:30-36`). v2: EMPEZAR JUEGO / BOARD_PICK use the `waiting.js` permanent-disable idiom.
5. **v1: "D1 = AudioManager only."** → INCOMPLETE. `.m4a` is missing from `server/http.js` MIME map (`:8-31`) AND `RANGE_EXT` (`:36`) → served as `application/octet-stream` w/o Range → **Safari/iOS refuse to play AAC**. v2: **D1 also edits server/http.js** (`MIME[".m4a"]="audio/mp4"; RANGE_EXT.add(".m4a")`) — crosses into the protocol architect's file; coordinate.
6. **v1: path `/assets/audio/music/{gid}.ogg`.** → The files are at `/assets/music/` (NO `audio/` segment) with display names + spaces/accents. v2: the map points at `/assets/music/${encodeURIComponent(file)}` — the FIRST asset paths with spaces/accents (`COUSO K.O..m4a` has a double dot) → explicit per-segment encode.

## Numbers the cross-check corrected
- **The verified gid→filename music map** (was an open mapping in v1; now locked, verified against GAME_META `original` + the song-doc headers):
  ```js
  export const MUSIC_FILES = {
    fibbage: "El Cousón.m4a", split_the_room: "Divide a Couso.m4a", quixort: "COUS-ORDEN.m4a",
    survive_the_internet: "SOBREVIVE A COUSO.m4a", bracketeering: "LA COUSA MAYOR.m4a",
    tee_ko: "COUSO K.O..m4a", lobby: "The Couso Show (Lounge Version).m4a",
  }; // served: /assets/music/${encodeURIComponent(MUSIC_FILES[gid])}
  ```
- **`timeupdate` fires ~4×/s** (not continuous) → the loop seam can overshoot `end` by ~250ms. v2: set `end` slightly early AND keep `a.loop=true` as a backstop.
- **`start.sh` already exists and is correct** → P5 "author start.sh" becomes "VERIFY start.sh" (it builds + `node server/index.js`).

## Real failure modes → how v2 addresses each
- **Orphaned `TO_GAME_LOBBY` re-enters a dead phase** (PauseMenu can emit it) → v2 P2a deletes/repoints the case + adds a test that TO_GAME_LOBBY doesn't strand the room.
- **Blank-remote-on-resume (HIGHEST risk, server-side):** if the server pushes `GAME_SELECT_REMOTE` without setting `player.currentPrompt`, `buildSnapshot` (lifecycle.js:26) returns `prompt:null` → the phone silently falls to lobby/waiting (main.js:18-21) — **the phone CANNOT detect this.** → v2 P3: the server sets `player.currentPrompt = {screen:GAME_SELECT_REMOTE,data}` exactly like `pushCharacterSelect` (characterFlow.js:34), AND re-pushes in resumePlayer/onPlayerJoin (lifecycle.js:106-110). **Covered by a SERVER integration test** ("WELCOME snapshot.prompt===GAME_SELECT_REMOTE after VIP resume"), not a phone test.
- **Reconnect during LOBBY must re-render the char-picker** from `currentPrompt` → v2 P2a verifies the lobby join branch (index.js:65-71) covers `isResume`.
- **`isVip` vs `canStart` drift:** the phone gates EMPEZAR on `data.isVip` alone; `canStart` derives from GAME_LOBBY and would be false in LOBBY → v2: keep the remote on `data.isVip`; the server keeps emitting `isVip:true` for the VIP in LOBBY (index.js:17). Do NOT "tidy" to `canStart`.

## Missing edge cases now covered (→ named test)
- **`lastTV` replay after suppression** (fresh-eyes dropped-finding): v2 P5 adds a test that after BrokenRoom/JoinLobby exit, a server PHASE cached during suppression replays correctly (not just "the guard fires").
- **Night-lock flip point** (fresh-eyes dropped-finding, was open-Q-only): v2 promotes it to a P2a deliverable + test ("lock flips exactly once, at START_GAME; not in empezar; not re-flipped per pickGame") — a wrong flip corrupts the whole-night character model.

## Corrected sequencing — SPLIT P2 (the load-bearing v2 change)
Per fresh-eyes + the protocol expert: v1's P2 collapsed server flow-surgery + a new TV scene into one MED-HIGH phase. Split:
- **P2a — SERVER flow-machine (no TV scene):** pickGame→INTRO (inline empezar's body incl. min-players gate + `_pendingGame`); lock at START_GAME (move+delete from empezar); char-select reachable in PHASE.LOBBY (flip GAME_LOBBY→LOBBY at characterFlow.js:12,57; index.js:113,134; GameManager.js:677,649-666); `standings` added to `pushLobby` (index.js:49-57); delete pickGame→_enterGameLobby edge + repoint TO_GAME_LOBBY. Testable with the existing char_lock harness; lands + goes green FIRST. ~170 lines.
- **P2b — TV JoinLobbyScene + board-move:** new JoinLobbyScene at SCENE.LOBBY (reuse GameLobbyScene QR+roster) + ranking panel (ScoreboardScene._row from `standings`) + `music("lobby")`; the old board moves to SCENE.GAME_SELECT only; `applyTV` LOBBY branch forwards `standings`; phone gets the VIP "ELEGIR JUEGO" button. ~150 lines.
- **P3 owns `room.boardIndex`** (persistent Room, alongside charactersLocked) as its FIRST commit — not assumed from P2 (protocol expert correction).

New phase order: **P1 (audio+http.m4a) → P2a (server flow) → P2b (TV lobby) → P3 (boardIndex+remote) → P4 (chorus+preview+credits) → P5 (BrokenRoom+door, verify start.sh).**

## Updated test-first scaffold (deltas only)
- **P1:** + assert `server/http.js` returns `audio/mp4` + a 206 for a `.m4a` Range request (the Safari blocker); + the MUSIC_FILES map: every gid resolves to a file present in `public/assets/music/` (encode each segment).
- **P2a:** + "lock flips once at START_GAME, never in empezar, not re-flipped per pickGame"; + "TO_GAME_LOBBY doesn't strand the room"; + "RESUME in PHASE.LOBBY re-pushes char-select (not blank)"; + "D3 makes fibbage_e2e reach intro" (run the e2e against a live server in CI-or-manual).
- **P3:** + (SERVER) "WELCOME snapshot.prompt===GAME_SELECT_REMOTE after VIP resume" (the blank-remote seam); keep the non-VIP-screen test phone-side (no server dep).
- **P5:** + "lastTV replays the cached server PHASE after a suppressed boot scene exits."

## What the cross-check CONFIRMED was right (do not thrash)
Standings from `allPlayers()` not `ctx.scoreboard()` (the `_ctx`-null trap is real); VIP remote on C2S.INTENT not C2S.HOST; send-direction-server-holds-one-boardIndex (zero boardIndex exists today — clean add); PHASE.LOBBY already carries QR+roster + START_GAME already does LOBBY→GAME_SELECT (no new phase); the phone is fully phase-agnostic (char-select renders the same in LOBBY or GAME_LOBBY — no phone change for D3); d-pad ≥96px+24px fits scroll-free; the Tweens-only Valve flicker; the ceremony credits one-line swap; the win_*/preview_* convention already works; the TV keyboard backup as the kill switch.

## Ready-to-start step (ONE action)
Begin **P1**: add `MUSIC_FILES` + `.m4a` + the optional `{start,end}` loop-window to `src/tv/audio/AudioManager.js`, and `MIME[".m4a"]="audio/mp4"` + `RANGE_EXT.add(".m4a")` to `server/http.js`; write the P1 tests first (map-resolves-to-real-file + http returns audio/mp4+206 for .m4a Range); build; browser-verify the lobby song actually plays. Hand to phases-execution.
