# Plan — "One Couso per Night" restructure (plan-with-review, LITE gear)

> Goal: turn the pack from per-game character re-pick into ONE Couso per person for the whole
> night, with cumulative scoring and a crowning finale, plus fix the speech bubble + queue voices.
> Gear: LITE (single known domain, no money/auth/irreversible surface, reversible via git).

## Expert team (researched 2026-06-29)
1. Game-state & scoring-lifecycle engineer (server) — agent `acdcad6336f755a35`
2. PixiJS 8 TV scene & motion engineer (TV) — agent `a2e75033a3733512a`
3. Playtest harness (haiku, code-read) — agent `a8afe4ccdc9051e3e`

---

## Step 4 — Conflicts, gaps, surprises

### Conflict 1 — Ceremony server↔scene payload contract (the main seam)
- **Game-state expert** proposed the server build a rich payload in `toCeremony()`:
  `{ standings:[{rank,id,name,character,score,isPablo,tie}], winner, podium:[top3] }` (includes one-liner? unstated).
- **Pixi expert** recommended the server send **only** `{standings:[{id,name,character,sprite,color,score,isPablo}], winnerId}` and the **scene pulls the one-liner locally** from `characters.js` (already the source of truth) and speaks via `AudioManager.voice(character)`.
- **Stakes:** if both compute the one-liner, drift; if neither, silent finale. If the server hard-codes podium math the scene also re-derives, double source of truth.
- **RESOLUTION (resolvable without user — clear best answer):** Server is the single source of **ranking** (it owns scores + tie-break); scene is the single source of **persona copy** (it owns `characters.js`). So: **server sends `{standings:[{id,name,character,score,isPablo,tie}], winnerId}` (ranked desc, tie flags); scene reads `characterById(winner.character).oneliner` + sprite/color locally.** Matches both experts' core instinct, zero duplication.

### Conflict 2 — Voice-line queue ownership (server-sequenced vs client display queue)
- **Game-state expert:** a **global server queue** mirroring the existing `_emoteQueue` ACK pattern (`GameManager.js:40-89`) — one `COUSO_LINE` in flight, TV sends a `done` ACK, watchdog force-dequeues if the TV never ACKs.
- **Pixi expert:** a **client-side single-slot display queue** (`_bubbleQ` + `_pump`), guarding so two bubbles never overlap, dwell = `max(2400, 600·words+1000)`ms.
- **Stakes:** server-only queue without client guard → a re-pushed/duplicated cue still overlaps visually; client-only queue → many phones firing `say_phrase` still stampede the audio bus + the order isn't authoritative.
- **RESOLUTION (resolvable — they're complementary, not competing):** **Both, layered.** Server queue is authoritative (one cue out at a time, ACK + watchdog, keeps the per-player cooldown) — prevents audio stampede + gives deterministic order. Client `_pump` is a thin safety guard (never destroy a live bubble; dwell-then-next) for robustness if a cue arrives early. The server queue ACK = the TV emitting a new `HOST.CUE_DONE {id}` after the bubble's dwell completes. **Needs a new protocol verb (see decision D2).**

### Gaps no expert covered (planning risks I'll own in v1)
- **Phone post-pick "CAMBIAR" after lock:** the phone's picked-view CAMBIAR button (built last session) must be disabled/hidden once `charactersLocked` — else a player taps it and gets a rejected pick. (Server rejects, but UX should pre-empt.)
- **Main-lobby character pick UX:** today the picker only appears in GAME_LOBBY. Moving it to PHASE.LOBBY means the LobbyScene (board) + the phone lobby screen need the picker wired there. Neither expert covered the *main lobby* phone screen.
- **Score reset between nights** (Game-state open Q): `Player.score` persists for the process; two sessions without a server restart carry over. Decision D3.

### Surprising findings (change the framing — mostly DE-risking)
- **Scoring is ALREADY cumulative** (`context.js:181-193` `scoreboard()` sorts `score desc, joinIndex asc`, exposes per-game `delta`). Change #2 is mostly *labeling*, not new logic. ✅ big de-risk.
- **The voice queue pattern ALREADY EXISTS** in the repo (`_emoteQueue` + watchdog). Reuse, no new dependency. ✅
- **CPU bots ALREADY cover all 6 games** including Tee K.O. + Bracketeering (handoff caveat debunked). For co-playtest: **press `B` 5×, zero code.** ✅ the playtest "harness" is already built.
- **CeremonyScene is one `sm.register` line** + a phase string; `keyFor()` auto-routes `phase:"ceremony"`. Low integration cost. ✅
- **The bubble's "off" position is exactly `y = ay-320` → y≈240 mid-screen** (`GameLobbyScene.js:388`); the overlap bug is the mid-show `destroy` at `:360`. Precisely located. ✅

---

# v1 PLAN

## Goal
Players pick ONE Couso in the main lobby (changeable until the first game starts, then locked all night); scores accumulate across all 6 games and surface as a running total; the night ends in a CeremonyScene that crowns the highest-scoring Couso; Couso voice lines play one-at-a-time from a corner bubble. Shippable + browser-verified, 131+878 tests staying green, in 5 vertical-slice phases.

## Decisions locked (from Step 4)
- **D1 tie-break = sudden-death coin flip, computed SERVER-SIDE** (TV scenes may not use `Math.random()`; server randomizes → TV receives a definite `winnerId`).
- **D2 = add `HOST.CUE_DONE {id}`** (TV→server ack closing the voice queue; mirrors `EMOTE_DONE` + watchdog).
- **D3 = add a "new night" host reset** (`HOST.NEW_NIGHT`) resetting all scores + `charactersLocked=false`.
- **Ceremony contract:** server sends `{standings:[{id,name,character,score,isPablo,tie}], winnerId}`; scene reads one-liner/sprite from `characters.js`.
- **Voice queue:** authoritative server queue (mirrors `_emoteQueue`) + thin client display guard.
- **Playtest:** existing `B`-key CPU bots (cover all 6 games); a standalone Node ws bot-client is an optional later pivot, NOT in scope.

## Phases (vertical slices)

### Phase 1 — Character lock for the night (server + both clients)
- **Changes:** `Room.js` add `charactersLocked=false` + gate `selectCharacter` → `{ok:false,reason:"locked"}` when set. `GameManager.js` set lock once at `empezar()` (`:245`) before `_setPhase(INTRO)`; make `_enterGameLobby` (`:185-188`) skip `clearCharacters()`+`pushCharacterSelect` when locked; same for the joiner re-push (`:486`). `index.js` surface `reason:"locked"`. `HOST.NEW_NIGHT` resets lock+scores. Phone: hide CAMBIAR when locked (post-pick view) + the main-lobby picker (Phase 1b below).
- **Why first:** the lock is the foundation; everything else assumes one stable character per player.
- **Metric impact:** per-game character_select prompts pushed drops from N_players/game → 0 after lock (only the main-lobby pick remains).
- **Risk:** medium — reconnect must preserve lock+character (lives on persistent `Player`/`Room`, so it does; verify resume path never re-pushes the picker when locked).
- **Drives:** Game-state expert reqs 1,2 + trap 1,2,3.
- **Diff:** ~120 lines.

### Phase 1b — Move the pick to the MAIN lobby (board + phone lobby)
- **Changes:** push `character_select` on entry to `PHASE.LOBBY`/`GAME_SELECT` (not GAME_LOBBY); `LobbyScene`/phone lobby screen render the picker there; keep "changeable" until `empezar()`. GAME_LOBBY now shows QR+roster only.
- **Why this slot:** depends on the lock existing (Phase 1) so "lock at first empezar" has a pick to lock.
- **Risk:** medium — this is the gap no expert covered (main-lobby phone screen). The phone char-select component already exists (last session); re-point which phase triggers it.
- **Diff:** ~90 lines.

### Phase 2 — Cumulative night scoreboard (TV, mostly labeling)
- **Changes:** `ScoreboardScene.js` retitle to "TOTAL DE LA NOCHE", gold-stroke + crown glyph + slight scale on row[0] (leader). Server already sends sorted `rows` with cumulative `score` + per-game `delta` (`context.js:181-193`) — add a `leader`/`night` flag to the payload (`GameManager.js:_toScoreboard`).
- **Why this slot:** independent of Phase 1; low risk; validates the scoring data is right before the ceremony depends on it.
- **Risk:** low — scoring already cumulative; this is presentation.
- **Drives:** Pixi expert req 4; Game-state "scoring already cumulative."
- **Diff:** ~70 lines.

### Phase 3 — CeremonyScene finale (server payload + new TV scene)
- **Changes:** `protocol.js` confirm/add `SCENE.CEREMONY` + phase string `"ceremony"`. `GameManager.toCeremony()` (`:405-413`) build `{standings, winnerId}` (ranked desc; coin-flip winner on tie, server-side; `tie:true` flags). NEW `src/tv/scenes/CeremonyScene.js` registered in `main.js` (NOT in GAME_SCENES): title wipe-in → podium 3rd→2nd→1st rise (`back.out`, staggered) → winner CousoSprite ~1.9× + `_addCrown()` + `setAnim("kick")` + gold `ctx.particles.burst` → speak one-liner via `AudioManager.voice(winner.character)` + corner bubble. HOLD until `HOST.NEXT`; 60s safety fallback. 6-8 players: podium-3 + compact strip below.
- **Why this slot:** depends on cumulative scores (Phase 2) being correct.
- **Risk:** medium — most new code; all motion must be `this.track(Tweens…)` (no rAF/setTimeout); hold must not block input.
- **Drives:** Pixi expert reqs 1,2,5 + traps; Game-state reqs 3,4.
- **Diff:** ~260 lines (new scene). Flag: near the 400 split threshold but it's one cohesive new file — keep as one phase, review carefully.

### Phase 4 — Corner speech bubble + voice queue (server queue + client guard)
- **Changes:** `GameLobbyScene.js` `_speechBubble` → fixed bottom-left anchor (`x≈40, y≈DESIGN.h-bubbleH-40`), restyle; client `_bubbleQ`+`_pump` single-slot guard, dwell `max(2400, 600·words+1000)`ms, never destroy a live bubble. `GameManager.js` global voice queue mirroring `_emoteQueue` (one `COUSO_LINE` out, watchdog force-dequeue). `protocol.js` add `HOST.CUE_DONE {id}`; TV emits it after bubble dwell; server releases next. Keep per-player cooldown. (Also reuse the corner bubble in CeremonyScene from Phase 3.)
- **Why last:** the bubble is also used by the ceremony (Phase 3), so finalize position/queue after the ceremony exists; independent of scoring.
- **Risk:** medium — queue deadlock if TV never ACKs (watchdog mitigates, exactly like emotes).
- **Drives:** both experts (queue conflict resolution); Game-state req 5 + trap 4; Pixi req 3 + traps.
- **Diff:** ~150 lines.

### Phase 5 — Co-playtest all 6 games
- **Changes:** none (code). Press `B` to add CPU bots (cover all 6 games), human on TV, play each game start→scoreboard→ceremony. Fix any live bug found.
- **Why last:** validates the whole restructured flow end-to-end with a full room.
- **Risk:** low — bots already work; this is verification.
- **Drives:** Playtest harness (recommendation: option i).

## Math sanity check
- **Bubble dwell:** `max(2400, 600·words + 1000)` ms. A 12-word one-liner → `600·12+1000 = 8200ms`; a 4-word → `max(2400, 3400)=3400ms`. Within the 3–8s attention window (Pixi expert's cited formula). ✓
- **8-row scoreboard fit:** `8 × ROW_H(96) = 768px` under title at y=220 → 988px < 1080. ✓
- **Podium strip overflow:** podium top-3 explicit; remaining ≤5 as mini-cards across `DESIGN.w=1920`, ~300px each → ≤1500 < 1920. ✓
- **Character pool:** 9 personas ≥ 8 max players → no "no free character" lockout (Playtest trap 1). ✓

## Threat model (lightweight)
Phase 1 + 4 touch player input (`select_character`, `say_phrase`, new `CUE_DONE`/`NEW_NIGHT`). Not auth/secrets/payments/deps — but new intents reach server state:
- **Tampering:** a phone sends `select_character` when locked → covered by server-side reject in `Room.selectCharacter` (misuse test: pick-after-lock returns `{ok:false,reason:"locked"}`). A phone spams `say_phrase` → per-player cooldown + queue (misuse test: 10 rapid `say_phrase` → ≤1 cue per cooldown). `CUE_DONE` from a non-TV/forged id → server only dequeues if `id===head.id` (misuse test: stale/wrong CUE_DONE is ignored, mirrors `EMOTE_DONE seq` guard).
- **Privilege:** `NEW_NIGHT` must be host-only (TV/VIP) — gate like other HOST actions (misuse test: non-host NEW_NIGHT rejected).
- **Info disclosure:** none new (no logs/LLM context added).
- No spoofing surface added (reuses existing token/slot model).

## Operational readiness
- **Observability:** server console already logs phase transitions; add a one-line log when `charactersLocked` flips + when the voice queue force-dequeues (watchdog) so a stuck queue is visible.
- **Rollout:** plain (local LAN party app, no canary). Each phase is independently revertable via git; no migrations/persistence.
- **Rollback:** `git revert` the phase commit. State is in-memory only.
- **Runbook:** if the ceremony hangs → press `N` (HOST.NEXT) or `Esc`→board; if voices stall → watchdog auto-releases in ~Ns, or re-pick triggers nothing (queue is per-cue).

## Test-first scaffold
- **Phase 1 (server, unit in a new `test/character_lock.test.mjs` or extend p0_e2e):** (u1) pick before lock succeeds; (u2) pick after lock → `{ok:false,reason:"locked"}`; (u3) `_enterGameLobby` while locked does NOT clear characters; (u4) reconnect while locked keeps character+lock; (u5) `NEW_NIGHT` resets score+unlock. (integration) p0_e2e: join→pick→empezar→2nd game lobby still shows my character. (misuse) pick-after-lock + non-host NEW_NIGHT rejected.
- **Phase 1b:** (u) main-lobby entry pushes character_select; GAME_LOBBY entry does not. (integration) full join in LOBBY shows picker on phone.
- **Phase 2:** (u) scoreboard payload carries cumulative score + leader flag; row[0] is max score. (visual) browser screenshot leader highlighted.
- **Phase 3:** (u) `toCeremony()` payload: standings sorted desc, winnerId = max (or coin-flip on tie, `tie:true`); (u) tie of 2 → exactly one winnerId, both flagged tie. (integration) phase→ceremony routes to CeremonyScene. (misuse) ceremony with 1 player / all-zero scores doesn't crash. (visual) browser: podium + crown + one-liner.
- **Phase 4:** (u) voice queue: 3 enqueued → 1 in flight, dequeue on CUE_DONE; (u) watchdog force-dequeues after timeout; (u) stale CUE_DONE ignored. (visual) browser: bubble bottom-left, two cues play sequentially not overlapping.
- **Phase 5:** manual 6-game playthrough with bots.
- **Always:** `npx vite build` clean + `node test/couso_personas.test.mjs` (131) + all 6 `server/games/*.test.mjs` (878) green after each phase.

## Open questions (after research)
- Q1: Does the phone main-lobby screen (`src/phone/screens/lobby.js`) currently render anything pickable, or is it purely a "waiting for host" screen? (Phase 1b scoping — verify in cross-check.)
- Q2: Is there a `VOICE`/OGG alias for the winner's spoken one-liner, or does `AudioManager.voice` duck silently without a clone? (Finale audio — falls back to the on-screen bubble, acceptable.)
- Q3: `SCENE.CEREMONY` constant — confirmed referenced but is it DEFINED in `protocol.js`? (Pixi expert didn't open protocol.js; cross-check confirms.)

## Team Roster
| Expert | Type | Owned domains | Explicit exclusions | Key findings |
|--------|------|---------------|--------------------|--------------------|
| Game-state & scoring-lifecycle engineer | technical | `server/*` (GameManager, Room, Player, characterFlow, context, index, lifecycle), `src/shared/protocol.js` enums | TV rendering, Pixi, CSS | Lock = `room.charactersLocked` set at first `empezar()`, enforced in `Room.selectCharacter`; scoring already cumulative; voice queue = reuse `_emoteQueue` ACK+watchdog. |
| PixiJS 8 TV scene & motion engineer | technical | `src/tv/scenes/*` (Ceremony[new], Scoreboard, GameLobby._speechBubble), `src/tv/core/*` (Scene, SceneManager, PlayerCharacter, CousoSprite, tween) | server logic, scoring, ws protocol | CeremonyScene = 1 register line, NOT in GAME_SCENES; bubble→bottom-left + client queue; podium 3rd→2nd→1st, hold-until-NEXT; server sends standings+winnerId, scene reads one-liner locally. |
| Playtest harness | technical (code-read) | test/verification approach | feature code | CPU bots cover all 6 games (Tee K.O.+Bracket included); press `B` ×N to fill room; standalone ws bot-client optional later. |

---

# v2 PLAN (deltas on v1 — hardened after cross-check)

## What v1 got WRONG (quote → correction → proof)
- **v1: "lock at `empezar()` (`:245`)".** → `empezar()` is **`GameManager.js:229`**; the lock-flip line (`_setPhase(PHASE.INTRO)`) is **`:245`**. Both the host path (`onHost`→`:426`) and the VIP-intent path (`index.js:130-131`, `player.isPablo && phase===GAME_LOBBY`) funnel through `empezar()`, so locking inside it covers both. (game-state xcheck)
- **v1 implied Phase 3 depends on Phase 2.** → REFUTED. `toCeremony()` runs AFTER `_teardownModule()` (`:409`) so there is **no live `ctx`** — it CANNOT call `ctx.scoreboard()`; it must read `p.score`/`p.character`/`p.isPablo` off `room.allPlayers()` directly. Phases 2 and 3 are **independent**. (game-state xcheck)
- **v1: "scene reads standings incl. `character`".** → `context.js:185-192` `scoreboard()` rows **OMIT `character`**. Wherever standings are built (ceremony in `toCeremony`, scoreboard leader flag), must add `character:p.character` (Player has it, `Player.js:18`). (game-state xcheck)
- **v1: "CeremonyScene = 1 register line" (treated as trivial).** → It is genuinely **NOT registered** (`main.js:50-61` has no line; no `CeremonyScene.js` file). `goTo("ceremony")` currently **silently `console.warn`s "no scene" and stays on the prior scene** (`SceneManager.js:20`). Registration+import is a **hard Phase-3 prerequisite, do it FIRST**. (Pixi xcheck)
- **v1: "winner CousoSprite + `setAnim('kick')` celebrates".** → `setAnim('kick')` is a **still texture-swap, NOT motion** (`CousoSprite.js:127`). The celebrate *motion* (scale pop / bob) must come from a **tween the CeremonyScene adds**. (Pixi xcheck)
- **v1: "index.js surface reason:locked".** → Overstated: `handleSelectCharacter` (`characterFlow.js:47-68`) returns a boolean and on `taken` just re-pushes a titled picker; it does NOT relay a reason string. A new `"locked"` branch is needed there (or simply: don't re-push, ignore). (game-state xcheck)

## Numbers the cross-check corrected
| v1 assumption | Real value | Phase affected |
|---|---|---|
| `empezar()` at :245 | `empezar()` :229; lock line :245 | 1 |
| Phase 3 needs Phase 2's scoreboard | independent; `toCeremony` has no `ctx` | 2,3 (decouple) |
| standings rows carry `character` | rows omit it; add `character:p.character` | 2,3 |
| `SCENE.CEREMONY` "needs adding" | already defined (`protocol.js:158,41,205`); only the SCENE is unregistered | 3 |
| `setAnim('kick')` animates | still swap; need a motion tween | 3 |
| ROW_H / fit | ROW_H=96, rowsBox.y=220 → 8 rows bottom at 988<1080 ✓ | 2 |

## Real failure modes → how v2 covers each
- **Lock un-set by reconnect** → lock lives on persistent `Room`/`Player` (NOT `currentPrompt`/socket); RESUME re-binds same Player and only re-pushes the picker if `phase===GAME_LOBBY` (`lifecycle.js`→`GameManager:485`), so once in-game no re-push. **Misuse test:** join→pick→empezar→drop→resume → character+lock intact, no picker.
- **`clearCharacters()` wiping locked picks** → gate BOTH `:185` `clearCharacters()` AND the `:186-188` push on `!locked`. **Unit test u3:** `_enterGameLobby` while locked leaves `takenCharacters` unchanged.
- **Coin-flip winner changes on ceremony re-entry** (`HOST.TO_CEREMONY` has no phase guard, `:444`) → compute the winner **once and cache** on first ceremony entry (`room._nightWinner`); reuse on re-entry. **Unit test:** two `toCeremony()` calls on a tie return the SAME winnerId.
- **CeremonyScene never renders** → register+import in `main.js` as the FIRST step of Phase 3. **Integration test:** server phase "ceremony" → `sm.current.key==="ceremony"`.
- **Tween/timer leak past ceremony teardown** → every motion + the 60s fallback = `this.track(Tweens.delay().then(...))` re-tracking inner tweens (the existing bubble pattern at `GameLobbyScene.js:400-404`). `exit()` kills `_tls` (`Scene.js:20`, try/catch tolerates the Promise). **Check:** leave ceremony mid-confetti → no orphan ticking tween throws.
- **Voice-queue deadlock from never-ACKing TV** → voice queue copies `_emoteQueue` 1:1 INCLUDING the `EMOTE_WATCHDOG_MS=3000` force-dequeue (`GameManager.js:62-71`). **Unit test:** enqueue 3, never ACK → watchdog releases head after timeout, queue drains.
- **Bubble overlap** → the actual bug is the unconditional `destroy` at `GameLobbyScene.js:360`; v2 replaces immediate-show with the `_bubbleQ`+`_pump` single-slot queue that NEVER destroys a live bubble. **Visual + unit:** two `couso_line` cues play sequentially.
- **Bot character pool exhaustion** → 9 personas ≥ 8 max players; Phase 5 explicitly checks no "no free character" at 8 players (Playtest trap). 

## Missing edge cases now covered (→ test)
- Ceremony with 1 player / all-zero scores → no crash (misuse test, Phase 3).
- Winner one-liner with no OGG → `AudioManager.voice` ducks silently, bubble carries text (Pixi-confirmed `:190-198`); ceremony shows the line as text regardless.
- `enter(data)` AND `onTV(data)` dual-read in CeremonyScene (matches `onSettled` replay, `main.js:85`) — both paths render (unit/visual).

## What the cross-check CONFIRMED was right (don't thrash)
- Cumulative scoring works with **zero changes** (`Player.score` never reset; `scoreboard()` sorts `score desc, joinIndex asc`).
- `empezar()` is the single GAME_LOBBY→INTRO chokepoint; `Room.selectCharacter` (`:122`) is the correct authoritative lock gate.
- `_emoteQueue` (`:40-89`) is a complete, sound template for the voice queue (enqueue/head/seq-guarded-ACK/watchdog).
- `SCENE.CEREMONY`+`PHASE.CEREMONY`+`HOST.TO_CEREMONY` already exist+wired.
- Bubble diagnosis accurate to the line; `AudioManager.voice` ducks silently (Q2); `ctx.particles.burst(x,y,n,color)` + `_addCrown()@y:-218` + `CousoSprite` height 200 all confirmed.
- CPU bots cover all 6 games; `B`-key fills the room.

## STRUCTURAL CHANGE — Phase 1b DROPPED (fresh-eyes synthesis finding)
The fresh-eyes verifier showed Phase 1b ("move the pick to the MAIN lobby") is **redundant**: the same gate that fixes Phase 1 — `_enterGameLobby` skips `clearCharacters()` when locked — already makes the character chosen in the **first** GAME_LOBBY persist into every later game. No expert evidence motivated relocating the pick to `PHASE.LOBBY`; the user's words were "pick in a game lobby, used in every game," which the first-game-lobby pick + lock satisfies exactly. **v2 removes Phase 1b.** The existing GAME_LOBBY picker stays; it simply isn't re-pushed/cleared after the first `empezar()`. This also erases the "no expert covered the main-lobby phone screen" gap.

## v2 phase list (corrected sequencing)
1. **Character lock** (server + phone post-pick CAMBIAR hide). Lock on `Room`/`Player`; flip at `:245` inside `empezar()`; gate `clearCharacters()`+push on `!locked`; `Room.selectCharacter` rejects when locked; `HOST.NEW_NIGHT` (via `C2S.HOST`/`onHost` → host gate `ws.js:63`) resets scores+lock. ~110 lines.
2. **Cumulative scoreboard** (TV labeling): retitle "TOTAL DE LA NOCHE", leader (row[0]) emphasis; add `character` to rows if needed. Independent. ~70 lines.
3. **CeremonyScene** — (3a) register+import in `main.js` FIRST; (3b) enrich `toCeremony()` payload `{standings:[{id,name,character,score,isPablo,tie}], winnerId}` reading `room.allPlayers()`, coin-flip-on-tie computed once + cached; (3c) new `CeremonyScene.js`: podium 3rd→2nd→1st (`back.out`, staggered, all `this.track`), winner card ~1.9× + `_addCrown()` + a celebrate **motion tween** + gold confetti, one-liner via `AudioManager.voice` + corner bubble, HOLD until `HOST.NEXT` + tracked 60s fallback, podium-3 + compact ≤5-card strip. ~270 lines.
4. **Corner bubble + voice queue**: extract a shared corner-bubble helper (bottom-left, restyle); replace immediate-show with `_bubbleQ`+`_pump` (never destroy live); server voice queue mirrors `_emoteQueue`+watchdog; add `HOST.CUE_DONE {id}`; TV emits after dwell; keep 2s per-player cooldown. ~150 lines.
5. **Co-playtest** all 6 games with `B`-key bots (verify pool≥players, full flow to ceremony). ~0 lines.

## Updated test-first scaffold — additions over v1
- Phase 3: + "two `toCeremony()` on a tie → same cached winnerId"; + "phase ceremony → `sm.current.key==='ceremony'` (proves registration)"; + "ceremony reads via enter() AND onTV()".
- Phase 4: + "watchdog force-dequeues head after EMOTE_WATCHDOG_MS"; + "stale CUE_DONE (id≠head) ignored".
- Phase 1: + "resume while locked keeps character + lock, no picker re-push".

## Ready-to-start step (ONE next action)
Begin **Phase 1**: add `charactersLocked` to `Room.js` (default false) + reject in `Room.selectCharacter`, flip it at `GameManager.js:245` inside `empezar()`, and gate `_enterGameLobby`'s `clearCharacters()`+picker-push (`:185-188`) on `!locked` — then run the Phase-1 unit/misuse tests before anything else.
