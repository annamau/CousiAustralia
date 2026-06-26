# DESPEDIDA DE PABLO — Session Handoff

> Read this top-to-bottom to resume work in a fresh session. It is the single source of truth for the project goal, the vibe, what's built, the architecture, and what's next (the Couso-persona character/media layer).

---

## 0. TL;DR for the next session

We're building **"Despedida de Pablo"** — a **Jackbox-style party-game pack** (6 games) for **Pablo Couso's farewell roast** (he's moving to Australia). **All 6 games are code-complete and playable.** The current work is the **P10 "Couso media layer"**: replace the placeholder dino avatars with **9 Couso persona characters** (the partner's art), each with a **spawn animation + signature sound + ability + one-liner**, plus **Couso-hosted game intros**, **cloned voices**, and **per-game music** — all via **Higgsfield**.

**⚠️ CORRECTION (2026-06-26) — the old "blocker" below was WRONG.** The handoff previously claimed Higgsfield's image/video/audio generation MCP tools "do NOT surface in the assistant session." **They DO** — they are simply **DEFERRED behind `ToolSearch`** (the earlier session never used ToolSearch to load them). All generation is callable IN-SESSION: `generate_image`, `generate_video`, `generate_audio`, `remove_background`, `upscale_image`, `motion_control`, `create_voice`, etc. Load with `ToolSearch query:"select:mcp__1fa0ad6d-0947-42c9-ad10-cce66c26c1f6__<tool>"`. **No Chrome automation needed.** Proven: generated `couso_comunista` + `couso_accidentado` sprites this session (media_upload+curl PUT+media_confirm → generate_image nano_banana_pro img2img on #00FF00 → remove_background → RGBA PNG). See the new memory `higgsfield-mcp.md` and §6 below for the verified runbook + costs. **Real constraint = credits:** free plan, **was 10, now 4 left** (img = 2 cr, bg-removal = 1 cr each; video ≈ 7+ cr each). SFX is a dead-end in Higgsfield (TTS-only) → source spawn SFX from CC0. The web-app prompts are still in `docs/prompts/HIGGSFIELD_COUSO_PERSONAS_PLAYBOOK.md`.

**STATUS (2026-06-26):** the **Couso character SYSTEM is BUILT + committed** (`9d48795` on `claude/elastic-pasteur-d6017c`). 9 personas replace the dinos as a drop-in PNG swap, with coded PixiJS spawn animations, SFX/voice cue hooks, phone picker, and a colored-placeholder fallback so it's playable before art exists. Browser-verified in the real app (0 errors). **2 of 9 real sprites generated** (`comunista`, `accidentado` — in `public/assets/characters/couso/`); the other **7 render as placeholders** until generated. **Immediate next:** generate the remaining 7 sprites (needs a credit top-up — ~14+ cr for 7 idle + cutouts), then optionally extra poses / cloned-voice one-liners / per-game intros (intros need a bigger top-up).

---

## 1. The project

- **What:** a local-LAN party game pack mirroring Jackbox's topology: **one laptop = the TV** (the big shared screen), **phones = controllers**, one **Node server** over the local network.
- **Why:** a farewell roast party for **Pablo Couso Gracia (from Gijón)**, who is emigrating to Australia. ~6–8 close **guy** friends.
- **Tone / vibe (CRITICAL — every line of copy must match):** **Spanish (Castilian, with Galician/Gijón/asturiano flavor)**, **18+**, **affectionate-but-savage ROAST**, filthy, absurd, raunchy, loving — **drunk-Spanish-guys energy**. Running gags: **Australia** as the universe's punchline, **Gijón/Galicia**, the **horse/"meterse caballo"** double meaning, **"yo tengo 2 puertas y tú no"**, **"ver senos en África"**. Recurring people: **Rancaño, Braña, Moris, su hermana Marta, Amandi, Pruden, Sanpedro, su padre**, the **Inmaculada** (school), the **Gueña** (a bar).
- **Look:** warm **flat "sticker" Jackbox style** — thick ink outlines, offset drop-shadows, bold display fonts, per-game color palette. **NO neon, NO emoji** (the user was firm on this). Each game has its own world/palette/font.

---

## 2. Where the code lives + how to run

- **Main repo:** `/Users/andresnavesmauri/Desktop/My_o_My/CousiAustralia`
- **Active worktree (do work here):** `/Users/andresnavesmauri/Desktop/My_o_My/CousiAustralia/.claude/worktrees/elastic-pasteur-d6017c`
- **Branch:** `claude/elastic-pasteur-d6017c`
- **Run it:** `node server/index.js` (serves `dist/` + ws on `:8080`). Build first: `npx vite build`. Then TV = `http://<LAN-IP>:8080/tv`, phones = `http://<LAN-IP>:8080`.
- **Preview/verify (assistant):** use the `Claude_Preview` MCP (`preview_start` name `despedida` → port 8080 → `location.href='/tv'`). **GOTCHA:** the preview tab runs `document.hidden=true`, which throttles `requestAnimationFrame` to ~0 and freezes the Pixi ticker/Tweens. To verify animation, manually pump on an interval: `window.__despedida.Tweens.update(1/60); window.__despedida.sm.update(1/60)`.
- **Tests:** `node server/games/<game>.test.mjs` (pure-function unit tests per game). Always run after server changes.

### Stack
- **TV:** **PixiJS 8** (WebGL). Custom **Tweens** engine (`src/tv/core/tween.js`) — GSAP was removed (its rAF ticker froze in this bundle). **NEVER use requestAnimationFrame for animation** — use Tweens (or setInterval for non-visual polling).
- **Server:** **Node.js + ws**, authoritative PHASE state machine (`server/GameManager.js`).
- **Phones:** plain **HTML/JS** (`src/phone/`), Pointer Events for touch (HTML drag-and-drop does NOT fire from iOS finger touch).
- **Audio:** WebAudio `AudioManager` with bgm/sfx/voice gain buses + ducking (plays ogg/mp3/wav).

---

## 3. Current state — ALL 6 GAMES PLAYABLE ✅

| Game (display name) | Engine | Status | Tests |
|---|---|---|---|
| **EL COUSÓN** (Fibbage) | invent a lie about Pablo, hide it among the false, find the truth | ✅ | 249 |
| **DIVIDE A COUSO** (Split the Room) | impossible dilemma, vote SÍ/NO, win by splitting the room 50/50 | ✅ | 123 |
| **COUS-ORDEN** (Quixort) | drag-sort REAL ranked lists about Pablo, least→most | ✅ | 222 |
| **SOBREVIVE A COUSO** (Survive the Internet) | twist answers into fake websites; uses 4 REAL Pablo memes | ✅ | 64 |
| **LA COUSA MAYOR** (Bracketeering) | answer → seeded bracket → coin betting → champion | ✅ | 140 |
| **COUSO K.O.** (Tee K.O., the FINALE) | draw shirts → gauntlet vote → heart finale | ✅ | 80 |

**Total: 878 unit tests green.** Build clean.

### Supporting systems (all built + verified)
- **The BOARD / lobby** (`src/tv/scenes/LobbyScene.js`): pure game-select board. One-line title "DESPEDIDA DE PABLO", **infinite vertical carousel** of square "board-game box" covers (`GameBox.js`), breadcrumbs on the RIGHT, whole-screen bg morphs to the selected game's palette, per-game **JUGAR button FX** (`JugarButton.js` — Split shatters, Quixort compiles, etc.), left info panel whose card encloses a wide sneak-peek.
- **Per-game LOBBY** (`GameLobbyScene.js`, PHASE.GAME_LOBBY): each game's own world; **QR + code on the right**, **players CENTER** as `PlayerCharacter` cards (their picked avatar + name + a gold **crown** for the VIP), an **emote queue** (join/pick → the avatar plays an emote one-at-a-time, watchdog-guarded). The **VIP** (first joiner) presses **EMPEZAR**.
- **TUTORIAL** (PHASE.TUTORIAL, `TutorialScene.js`): after EMPEZAR → per-game how-to steps + a **per-game countdown** (`Countdown.js` — Survive=browser loading bar, Quixort=terminal, etc.); VIP can press **SALTAR**; auto-advances.
- **Per-game ENTER reveals** (`enterReveals.js`): box-morph + themed reveal (terminal/glitch/spotlight/needle/lines/ink) on game start.
- **Escape PAUSE menu** (`PauseMenu.js`): Seguir · Volver al lobby del juego · Volver al tablero · Ajustes — everywhere.
- **CPU BOTS** (`server/BotDriver.js`): press **B** on the TV to add a CPU bot (no socket; auto-answers every screen via the same onIntent path). Lets you **playtest all 6 games solo or as a pair**. Bots count toward minPlayers.
- **Readiness feedback:** picking a game always advances to its lobby (no minPlayers gate there); "Faltan N jugadores" counts down live; EMPEZAR enforces minPlayers with a phone toast + TV flash.

### Host hotkeys (TV)
`S`=start night · `1`=Fibbage `2`=Split `3`=Quixort `4`=Survive `5`=Bracketeering `6`=Tee K.O. · `N`=next/continue · `B`=add bot · `Esc`=pause menu · `F`=fullscreen.

---

## 4. Architecture cheat-sheet (files the next session will touch most)

- **Wire protocol:** `src/shared/protocol.js` — `msg(t,d)`/`parse`; enums `ACTION` (player intents), `SCREEN` (phone screens), `SCENE` (TV scenes), `CUE`, `HOST` (host/VIP actions), `PHASE` (LOBBY, GAME_SELECT, GAME_LOBBY, INTRO, TUTORIAL, GAME, SCOREBOARD, PORTAL, CEREMONY), `S2C`, `LIMITS`, `TIMING`.
- **Theme:** `src/shared/theme.js` — `THEMES[gid]={bg,surface,a,b,c,text,display,body}`, `NEUTRAL`, `hex()`. `gameMeta.js` — `GAME_META[gid]={id,name,original,tagline,desc}`, `BOARD_ORDER`.
- **CHARACTERS (the file to change for personas):** `src/shared/characters.js` — `CHARACTERS = [{id,name,sheet,tint}]` (currently 8 recolored dinos). `DINO_ANIM` (idle/move/kick/hurt/crouch). The avatar renderer is `src/tv/core/DinoSprite.js` (frame-flip sprite-sheet + tint). The roster card is `src/tv/core/PlayerCharacter.js` (builds a DinoSprite + name + crown; has the spawn/emote hooks).
- **Server core:** `server/GameManager.js` (PHASE machine, emote queue, tutorial, empezar/skip), `server/context.js` (the `ctx` games use: players/promptPlayer/tv/cue/addScore/addCoins/bank/resolveTokens/after/flagCallback...), `server/Room.js` (+`addBot`), `server/Player.js` (+`isBot`), `server/index.js` (hooks, ADD_BOT), `server/send.js` (`toPlayer` routes bot prompts to BotDriver), `server/lifecycle.js` (join → spectator only if a game is actively running; JOINABLE = LOBBY/GAME_SELECT/GAME_LOBBY).
- **TV entry:** `src/tv/main.js` (scene registry, host keys, `lastTV` cache + `sm.onSettled` replay, the GAME_SCENES no-wipe set). `SceneManager.js` (goTo + transition + `onSettled`).
- **Game modules:** `server/games/<game>.js` + `<game>.test.mjs`, registered in `server/games/index.js`. Pattern: default-export `{id,minPlayers,init,onIntent,onPlayerLeave?,teardown?}` + exported pure helpers for tests; use `ctx.resolveTokens` on displayed text, `ctx.after` for timers.
- **Content banks:** `content/banks/<game>.json` (prompts/items + token glossary). Real partner content marked `real_partner:true`; invented filler marked `invented:true`.

---

## 5. Content status

- **Quixort:** 7 REAL partner ranked lists (vida, ligues, momentos, atributos, **traumas, odio, enfermedades**) + 3 invented lists.
- **Fibbage:** 9 REAL partner questions (despertar/libro/teólogo/casa/baloncesto/práctica...) + 20 invented.
- **Survive:** 4 REAL Pablo meme photos wired (`public/assets/survive_memes/`).
- **Tee K.O.:** the partner's **14 real shirt-draw ideas** (playa nudista, PSOE, "wrong hole", M de Mouso, ve tetas, Pokémon caramelos, Braña 6 meses+Covid...) + 3 as slogans.
- **Split / Bracket:** invented Couso dilemmas/superlatives.
- **The "play blind" mechanic:** the two content-authors know the real answers, so a pool of **invented** questions (marked `invented:true`) was added so they can also play and be surprised. (The crowd-source Google Form idea was SCRAPPED — the partner doesn't want the other friends seeing answers/AI ideas.)

---

## 6. THE NEXT BIG THING — Couso personas + media layer (P10)

The partner generated **9 Couso persona images** (in `content/assets/couso_characters_raw/`, the `WhatsApp Image ...jpeg` files). They REPLACE the dino avatars as the real selectable characters. Each is a roast persona:

| # | file (time) | persona | art type |
|---|---|---|---|
| 1 | 09.24.44 | **Couso Bebé / Renacuajo** (chibi, running) | clean sprite ✅ |
| 2 | 09.25.05 | **El Cazador** (sofa, gafas, cubata; "30 year olds hunter") | poster |
| 3 | 09.25.33 | **Sexual Chainsaw Massacre** (horror poster) | poster |
| 4 | 09.25.39 | **Viejoven / Jubilao** (pijama, "mañana entreno") | poster |
| 5 | 09.25.48 | **Couso Judío** (Israel, "100% legendario") | poster |
| 6 | 09.25.58 | **Comunista** (hoz y martillo, bandana) | clean sprite ✅ |
| 7 | 09.26.56 | **The Acne Warrior** (caballero, espada) | poster |
| 8 | 09.27.07 | **El Accidentado** (moto, vendas, thumbs up) | clean sprite ✅ |
| 9 | 09.30.55 | **M de Mouso** (movie poster) | poster |

### The full design is ALREADY DONE — see `docs/prompts/HIGGSFIELD_COUSO_PERSONAS_PLAYBOOK.md`
It has, per persona: the **sprite prompt** (Higgsfield), the **spawn animation** (as PixiJS tweens — Accidentado skids in + wipes out, Comunista rises with a fist, Cazador slides in on the sofa, Viejoven shuffles in yawning, Acne Warrior charges, Chainsaw door-kick zoom, Mouso poses, Judío hops, Bebé toddles), the **signature SFX** (moto skid+crash, brass triumph, cubata ice-clink, old-man yawn+kettle, dreidel+oy, sword shing, horror+chainsaw, dramatic synth, baby giggle — each with a `generate_audio` prompt), the **ability/flavor**, the **one-liner** (Spanish, cloned-Couso voice), and **which game** each fits as a cameo host.

### Two more playbooks already written
- `docs/prompts/HIGGSFIELD_COUSO_HOST_PLAN.md` — the broader "Couso as animated host" production analysis (host-line rotation pool for "different script every time", music beds, the engine-integration P10 plan).
- `docs/prompts/HIGGSFIELD_COUSO_PERSONAS_PLAYBOOK.md` — the per-persona sprite/anim/sound/ability spec (the actionable one).

### The asset pipeline (from the research)
1. **Sprites:** Higgsfield **Nano Banana Pro**, single-reference **img2img**, generate 4 poses per persona individually (idle/talk/celebrate/hurt) on a solid green bg, same seed/style/framing → **remove_background** → upscale → de-fringe → trim+pad to uniform size → PNGs. For poster personas, crop to the figure first. (Soul ID is the fallback for consistency.)
2. **SFX/music:** Higgsfield `generate_audio` (web app) → top-and-tail loops in Audacity → ogg.
3. **Voice:** clone Couso (+ friends) from 30–90s clean audio → element `voice_id` (`list_voices`) → TTS one-liners. **voice_change/dubbing ARE callable in-session** (need media already uploaded to Higgsfield).
4. **Intros:** image→video (web app) for 2–3 hero clips; play in Pixi via a video texture.

### Engine integration (least new code, all swap-ready)
- Replace `CHARACTERS` in `src/shared/characters.js` with the 9 Couso personas `{id,name,img,spawn,sound,ability,oneliner,game}`.
- `PlayerCharacter.js`: render a **static/animated Couso PNG** (Assets.load → Sprite) instead of the DinoSprite; the **spawn animation** hooks the card's entrance (coded Tweens per persona); the **signature sound** fires via AudioManager.sfx on spawn (client on-spawn, or a server CUE).
- Character-select on the phone shows the 9 Cousos.
- Per-game Couso **intro MP4** plays via a Pixi video texture in the tutorial/enter scene.
- Host **voice-lines** = a server-side rotation pool (extend the `commentator_lines`/token system) → CUE → `AudioManager.voice()`.

### TOOLING REALITY (do not re-discover this)
- Higgsfield **generation tools are NOT in the assistant's MCP toolset** this session (only `list_voices`, `voice_change`, `dubbing`). Confirmed via `select:` by exact name → nothing. The docs say they should appear once connected (`https://mcp.higgsfield.ai/mcp`, "just ask Claude to generate an image") — so either the connector needs a full reconnect, OR they're indexing-lagged. **Do not waste turns re-checking** — either (a) the **user generates in higgsfield.ai** and drops files in, or (b) the assistant **drives higgsfield.ai via the Chrome MCP** (`mcp__Claude_in_Chrome` — available). `rembg` + Pillow are installed locally (a fallback background remover, but the user prefers Higgsfield — local cutouts of the poster personas were rough, so they were reverted).
- **Canva MCP** (`generate-design`) is also available (could make poster-style art).
- **Consent flag:** cloning real friends' voices + using Pablo's face → get explicit per-person OK, keep LAN-only, deletable.

---

## 7. Suggested EXPERT SUB-TEAM for the restart (Workflow agents)

When resuming, spin a workflow with these lanes (the project benefits from parallel specialists):
1. **Pixi character-system engineer** — replace dinos with the 9 Couso personas in `characters.js` + `PlayerCharacter.js`; code the per-persona spawn-animation tweens from the playbook; ability/one-liner/SFX hooks; phone character-select. (Pure engine, no assets needed.)
2. **Higgsfield asset operator (Chrome-driven)** — drive higgsfield.ai via the Chrome MCP to generate the 9 sprites (Nano Banana Pro img2img per the playbook prompts), remove bg, download; OR prep the exact copy-paste prompt sheet if the user generates.
3. **Audio/voice producer** — the per-persona SFX `generate_audio` prompts; the Couso voice-clone + one-liner TTS plan; wire `AudioManager.sfx`/`.voice` cues. (voice_change/dubbing are callable.)
4. **Game-host/script writer** — the "different funny script every time" host-line rotation banks per game/beat (Spanish, in-vibe), extending `commentator_lines`.
5. **QA/playtest engineer** — full 6-game bot playthrough, screenshot each, fix live issues (Tee K.O. + Bracketeering have only been bot-smoke-tested).
6. **Ceremony/P9 builder** — the Australia send-off (champion shirt + final standings + Couso goodbye) + `start.sh` polish.

Always: build → browser-verify (with the engine-pump gotcha) → run the 6 unit suites → commit. Keep the roast affectionate. Match the existing flat-sticker look.

---

## 8. Open threads / pending
- P9: **Australia ceremony** + final `start.sh` polish (a `start.sh` exists from early on; verify it).
- P10: the **Couso persona/media layer** above (the active focus).
- Tee K.O. + Bracketeering: only **bot-smoke-tested** — do a real playtest.
- The `docs/prompts/*` playbooks are the blueprints; the partner's raw persona art is in `content/assets/couso_characters_raw/`.
- Minor cosmetic: the box-morph transition can briefly leave the lower screen dark on lobby entry.

---

_Last updated at the end of the session that built all 6 games + bots + invented content + the Higgsfield playbooks. The pack is PLAYABLE; the next phase is making it look/sound like a real Jackbox show with Couso as the star._
