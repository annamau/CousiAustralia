# BUILD PLAN v2 — "Despedida de Pablo" PixiJS pack (phases-execution ready)

> Gear: FULL. Greenfield, ≥3 phases, new stack. Research done (6-expert cross-check,
> `docs/RESEARCH_FINDINGS.md`); this plan is hardened against it. No money/auth/PII
> surface (LAN-only, offline, throwaway party app) → no security phase, by design.
> Source-of-truth stack: `docs/CONTRACT.md`, `docs/specs/*`, `src/shared/protocol.js`.

## Goal
A roast-night-ready party pack that runs end-to-end on ONE laptop over LAN and looks/
sounds like a TV show: host opens `/tv` fullscreen, guests scan a QR, 6 polished Spanish
games + the Australia ceremony play with zero dead air, placeholders never gate play.

## Current state (on disk, verified)
- Protocol + vocab: `src/shared/protocol.js` (ACTION/SCREEN/SCENE/CUE/HOST/TIMING).
- Server primitives built+tested: `server/Player.js`, `server/content.js` (token resolver).
- 6 Spanish content banks valid. Specs: TV engine (63KB), server/phone (48KB).
- Art/audio prompt sheets. Pablo face refs (3) + 4 Survive memes staged.
- Installed: pixi.js 8.19, gsap 3.15, @pixi/sound 6, ws 8.18, qrcode 1.5, vite 6.

## Locked decisions (this plan binds to them)
- Music = CC0 loops (7). Art = AI hero + code UI. Mascot = AI caricature + GSAP motion.
- Pixi 8.19/gsap 3.15 (pin via lockfile). WebGL only. Particles = Container+Sprite (≤200).
- ws ping/pong + 4s app heartbeat + 30s grace + visibilitychange reconnect. maxPayload 500KB.
- Phone sort/draw = Pointer Events (no DnD API, no getCoalescedEvents). Draw PNG ≤150KB.
- protocol.js strings are canonical (fix spec narrative where it diverges). Add ctx.addCoins.
- Bracketeering economy: 1000 coins start, bet 100-500, 2× payout, author +500/round won;
  Arn/Gene never score. Split: author doesn't vote; super-split = closest even split by count.

## Phases (vertical slices; each independently verified by a fresh subagent before commit)

### P0 — Walking skeleton (thinnest end-to-end path)
Server boots (HTTP+WS:8080, MIME map, maxPayload, LAN-IP), TV connects (Pixi app, world-
scale 1080p→4K, one LOBBY scene), one phone HELLO→JOIN→roster appears on TV, QR renders,
heartbeat+RESUME works. NO game yet. **Exit:** a real phone joins over LAN, name shows on
the TV, lock-screen 10s → reconnects to same slot. Diff target ≤400 LOC.

### P1 — Engine juice core + Portal/Scoreboard/transitions
SceneManager, the 7 Theme objects, custom GLSL filters (CRT/scanline first), Showrunner
Beats A–F as GSAP timelines, trauma-shake (Container offset, 40px cap), TimerBar, the
never-static idle system, transition pipeline (wipe→swap→Portal 7s→sting), audio bus +
GainNode ducking + the CC0 SFX cue set. **Exit:** Portal interstitial + a scoreboard with
count-up/reorder/Pablo-tag run with juice; drumroll is non-skippable 2.0s + 1.5s hold.

### P2 — Game module framework + the `ctx` + phone router
The GameManager state machine (lobby→game_select→intro→game→scoreboard→portal→ceremony),
the `ctx` factory (incl. addCoins, onPlayerJoin-on-RESUME, after/every timers, resolveTokens,
flagCallback/callbacks), module registry, free game-select menu, host controls + callback-
harvest affordance. Phone: SCREEN router, the input widgets (text/vote/binary), reconnect.
**Exit:** a trivial stub game runs a full round through every phase via the real ctx.

### P3–P8 — One game per phase, BUILD order easiest→hardest
Each phase = server module + TV scene + phone screen(s) + the game's juice, verified live.
- **P3 Split the Room** — the needle (elastic swing), 50/50 scoring, author-doesn't-vote.
- **P4 Quixort** — drag-sort phone widget (Pointer Events), objective order scoring, practice round.
- **P5 Survive the Internet** — Sattolo derangement + Gene filler, 5 CSS fake-site templates
  (real Pablo memes in the photo template), dual scoring, Y2K dial-up gag.
- **P6 Fibbage** — dual-stream scoring, dup-lie fuzzy merge, house decoy, flip-card reveal.
- **P7 Bracketeering** — power-of-2 seeding (Arn on non-adjacent seeds), the coin/points
  economy, bet resolution, callback harvest. Capped at 8.
- **P8 Tee K.O.** — touch-draw canvas→PNG (≤150KB, Pointer Events), shuffle/deal/gauntlet,
  the heart finale hand-off.

### P9 — Ceremony + AI art + CC0 music + start.sh + full-run polish
Australia send-off (mascot finale, last-word timer, group toast), generate the ~28 AI art
slots (mascot turnaround→poses first, then bgs/logos/icons), wire CC0 music+SFX, `start.sh`
one-command LAN launch, voice graceful-degrade (text card when OGG absent), a full 6-game
dry run. **Exit:** end-to-end run on the laptop, you review.

## Test-first scaffold (per phase, before prod code)
- P0: unit (room code gen, MIME map, token bind) + integration (join→roster) + misuse (oversize
  payload rejected, bad room code rejected).
- P1: unit (shake decay→0, beat timings ≥ constants) + integration (transition hides swap).
- P2: unit (state machine transitions, ctx scoring) + integration (stub full round) + misuse
  (intent in wrong sub-state dropped).
- P3-P8: unit (each scoring fn vs known vectors; Sattolo single-cycle; bracket no-filler-R1;
  derangement coverage) + integration (full round) + misuse (disconnect mid-round; dup answers).

## Team Roster (phases-execution consumes this)
**Advisory (binding requirements):**
- *Game-feel/showrunner* — every reveal: non-skippable 2.0-2.5s drumroll + ≥1.5s hold; no
  static frame >3s; fonts 28/48/56px@1080p; shake ≤40px; juice escalates to game-4 then softens.
- *Roast/Spanish-register* — Castilian tuteo + light Galician; no region-traps; Pablo by host
  flag never name-match; voice beats degrade to on-screen text card.
**Technical (owns / does-not-touch):**
- *Server architect* — owns server/*.js (Room, RoomManager, ctx, index, GameManager).
  Does NOT touch Pixi/phone DOM/game-rule content. Mandate: ws ping+heartbeat, maxPayload,
  MIME, RESUME same-slot, ctx incl. addCoins.
- *Pixi engine/juice eng* — owns src/tv/**. Does NOT touch server/game-rules/phone. Mandate:
  Pixi 8.19 APIs (new Filter/GlProgram, Container+Sprite particles), Beats A-F, themes, filters.
- *Phone UX eng* — owns src/phone/**. Does NOT touch TV/server. Mandate: Pointer-Events sort+draw,
  reconnect, localStorage try/catch, PNG ≤150KB, Spanish UI, 48px targets.
- *Game-systems eng* — owns server/games/*.js + the matching TV scene/phone screen contracts.
  Mandate: exact Sattolo, bracket seeding, all scoring math, edge cases.
- *AI art director* — owns public/assets/art/** generation + ART_PROMPTS corrections. Mandate:
  Couso identity (curly hair/light stubble/navy hoodie), turnaround→char-ref, FLUX positive-only,
  hero-only (UI stays code).
- *Audio director* — owns public/assets/audio/** sourcing + the audio wiring contract. Mandate:
  7 CC0 loops, CC0 SFX cue set, GainNode ducking, soft vote_tick.

## Ready-to-start step
Begin **P0 (walking skeleton)** — write server/RoomManager.js + server/index.js + server/ctx
scaffold + src/tv lobby scene + src/phone join flow, prove a real phone joins over LAN and
reconnects. Then verify with a fresh subagent before P1.
