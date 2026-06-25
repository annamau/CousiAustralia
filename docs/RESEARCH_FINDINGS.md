# Expert Research Findings (2026-06-25) — implementation cross-check

6 experts researched the web + read our specs/code. This captures the load-bearing
findings + the corrections they forced. Feeds the v2 plan and CONTRACT updates.

## A. Server architect (sonnet) — VERIFIED + found real bugs
- **MUST use BOTH ws ping/pong AND app heartbeat.** `ws@8` has NO built-in pingInterval —
  hand-roll `isAlive + setInterval` (~10s), `terminate()` (not close) zombies. App-only
  heartbeat misses half-open sockets (`ws.send` queues silently, never throws).
- **MUST `visibilitychange→visible` → force reconnect** on the phone (socket reads OPEN but
  is dead after Safari lock; the 3-missed-ACK path is the backstop).
- **MUST serve correct MIME for `.mjs`(application/javascript), `.ogg`(audio/ogg),
  `.woff2`(font/woff2)** or ESM/audio/fonts silently break. Path-traversal guard required.
- **MUST set `maxPayload` on WebSocketServer (~500KB)** — Tee K.O. PNG dataURLs (150-400KB
  base64) can blow the frame; reject+terminate oversize.
- **BUG: protocol.js vs spec mismatches** — `ACTION.BET` payload `{matchId,pick,coins}` vs
  spec `{matchId,side,amount}`; `HOST.START_GAME="start_game"` vs spec `start`;
  `HOST.TO_CEREMONY="to_ceremony"` vs spec `ceremony`. PICK ONE each (I'll keep protocol.js
  values as canonical, fix the spec narrative).
- **BUG: ctx has no coins API** — Player.coins exists but no `ctx.addCoins`. ADD
  `ctx.addCoins(id,delta)`/`ctx.getCoins(id)` for Bracketeering.
- **MUST call `module.onPlayerJoin` on RESUME** (not just first join) to re-push prompt.
- RESUME race: clearTimeout(graceTimer) → unbind old socketId → bind new → THEN broadcast.
- Open Q: `ctx.config` origin undefined — lock it (decision: merge module.config defaults +
  bank timers). `endGame` vs `toScoreboard` distinction — lock it.

## B. PixiJS engine (opus) — CRITICAL stale-API findings (installed Pixi is 8.19, gsap 3.15)
- **TV_ENGINE_SPEC §5.3 Particles.js is BROKEN against Pixi 8.19.** ParticleContainer v8 does
  NOT take Sprites/`addChild` (throws); needs `Particle` objects + `addParticle`, flat
  `scaleX/scaleY/anchorX/anchorY`, no `.visible`, no `.scale.set()`. **DECISION: for ≤200
  particles use a plain `Container` of `Sprite`s (the spec's own escape hatch) — simplest,
  perf fine.** Rewrite that section.
- **Custom filters MUST be `new Filter({glProgram:new GlProgram({fragment,vertex}), resources})`
  — NOT `Filter.from(...)` (v7, doesn't exist for custom in v8).** GLSL ES 3.00: `in/out/
  texture()/finalColor`, NO `#version`, sampler `uTexture`, sample `vTextureCoord`. NOT
  texture2D/gl_FragColor/varying. Premultiplied alpha: un-premul (rgb/=a) then re-premul in
  color math or edges halo.
- GSAP mutates uniforms via `filter.resources.<group>.uniforms.<name>` (only writable path);
  set resting values first (avoid tween-from-undefined). FilterClock must hold a NAMED group
  ref, not `Object.values(f.resources)[0]` (fragile — Pixi adds its own resources).
- `resolution: Math.min(dpr,2)` cap is correct + important (4K = 4× filter textures).
- `@pixi/sound` autoplay needs `sound.context.resume()` in a user gesture or opening sting is
  silent on Chrome.
- DECISION: accept latest (8.19/gsap 3.15), pin via lockfile. WebGPU stays OFF (webgl only).

## C. Mobile controller (sonnet) — VERIFIED, hard Safari/touch MUSTs
- **MUST NOT use HTML Drag-and-Drop API for Quixort sort — it does NOT fire from finger
  touch on iOS Safari (2026).** Use `pointerdown/move/up` + `setPointerCapture` + CSS
  `touch-action:none` (set at mount, not after pointerdown). Handle `pointercancel` ==
  pointerup (system gesture steals the touch mid-drag).
- **MUST NOT use `getCoalescedEvents()` for Tee K.O. draw — unsupported on iOS Safari.**
  Accumulate pointermove + flush in rAF.
- **MUST cap the draw PNG ≤150KB** before send (512×512 sparse PNG ~110KB base64; downscale
  to 256 or webp q0.85 if heavy). `toDataURL` BLOCKS main thread 150-400ms on old iPhones →
  show "Enviando…" lock; or `toBlob` async + send Blob (ws supports binary).
- **MUST wrap ALL localStorage in try/catch** (Safari private mode throws SecurityError on
  access, not just quota) → degrade to in-memory session.
- WS URL = `ws[s]://${location.host}/ws` (location.host already has the LAN ip:8080; never
  inject IP server-side). Read `?r=CODE` from location.search to pre-fill room code.
- 10s connect timeout before showing error (Safari 26 has a 5-6s first-open delay).

## D. Game systems (opus) — math VERIFIED + the big gap
- **Sattolo (exact):** `for i=0..N-2: j=randInt(i+1,N-1); swap(a[i],a[j])` → single N-cycle,
  no fixed point, for N≥2. CONTRACT min=3 ⇒ safe. Route author order[i]'s answer to author
  order[(i+1)%N]. Confirmed vs danluu/Rosetta.
- **Bracket seeding (exact):** 8 slots, order [1,8,5,4,3,6,7,2] → R1 pairs (1,8)(5,4)(3,6)(7,2).
  Reals into seeds {1,5,3,7} first; Arn fillers into {8,4,6,2} (one per pair) → two fillers
  NEVER meet in R1. 4 reals→4 fillers OK (Arn can win, intended). k=3→{8,4,6}, k=2→{8,4},
  k=1→{8}. Confirmed vs printyourbrackets/score7.
- Fibbage 500/fool-vote + 1000 truth: matches real Jackbox R1. Survive 100/twist-vote, 20
  pity, 150 best-burn: matches. Split 500*(1-|50-SI|/50), 1000 super: internally consistent.
- **GAP (BLOCKER): Bracketeering bank has ZERO scoring constants.** No match-win points, no
  bet stake/payout math, despite protocol BET intent. MUST define the economy. DECISION (lock):
  start each player 1000 coins; per match bet 100-500 on a side; correct prediction pays 2×
  stake (win +stake, lose -stake); author of a winning answer +500 author points/round won.
  Arn/Gene never receive cumulative night score.
- **Split parity trap:** odd voters → exact 50/50 impossible → SUPER SPLIT unreachable at
  3/5/7 voters. DECISION: author does NOT vote; "super split" = the closest-possible even
  split given voter count (define by counts, not %). At N=3 (2 voters) 1/1 always = super.
- Tee K.O. gauntlet pairing + odd-shirt bye + sudden-death timer: UNDERSPECIFIED — lock in design.
- Fibbage: dup-lie fuzzy merge (Levenshtein≤~0.2) both authors paid; lie==truth = "¡Trampa!" 0pts.

## E. AI art director (sonnet) — Couso identity + maximize-AI plan
- **Pablo's real features (from the 3 photos), correcting the prompt sheet's WRONG Identity
  Block:** lean late-20s, **tight springy dark CURLY hair** (not wavy/scruffy-beard as written),
  **very light patchy stubble (NOT a full beard)**, large expressive eyes, lean long face,
  olive-tan skin, **signature prop = dark navy hoodie tied around the shoulders** + olive-green
  tee. The current ART_PROMPTS Identity Block (jersey/riñonera/full beard) is WRONG → produces
  a stranger. MUST rewrite before any generation.
- **Mascot pipeline:** use `couso_face_side.jpeg` as primary char-ref (NOT the duckface/Marx
  one — older, flatter, flag pollutes). Generate a caricature TURNAROUND first (anchor), then
  pass THAT as char-ref for idle/roast/finale poses so identity stays locked. Style: thick
  black-outline cel-shaded "South-Park-meets-Shaggy". The Shaggy-mirror meme IS the canon vibe.
- **FLUX ignores negative prompts (CFG=1).** Our ART_PROMPTS negative block only helps on
  SD-family; on FLUX rephrase exclusions positively ("clean image, no text") in the FIRST ~60
  tokens (FLUX weights early tokens). Move dark-center/vignette language EARLY too.
- **AI CANNOT do 9-slice/tiling/in-image-text (VAE GroupNorm seams, no periodic boundary, edge
  vignette baked in).** So: UI frames/cards/brackets/tickers/templates STAY CSS (they also hold
  live player text). Logos: generate glow-shape only, typeset words in-engine (Lilita One etc.).
  Slots that CAN be AI: backgrounds (full-bleed, dark calm center), logos(shape), mascot poses,
  static icons (coin), static gauge face (split dial), decorative stickers (stars/verified/breaking).
- Generate order to lock style: mascot turnaround+idle → portal bg+logo → 6 game bgs (one
  session, shared 7-slot template, vary only theme token) → 6 logos → props/stickers → finale.
- **survive_memes/*.jpeg ARE the Survive content** (the 4 user photos) → survive__template_photo
  uses real photos, no AI needed there.

## F. Audio director (sonnet) — music/SFX/ducking + Castilian QA
- **⚠️ BLOCKER-ish: verify Higgsfield `generate_audio` actually outputs MUSIC loops.** Its audio
  stack is TTS/voice-centric; music historically routed via Suno. If it can't do 60-90s music,
  pivot to Suno/Udio. Prompts are tool-agnostic and transfer.
- **Music loop workflow:** gen 15-20s longer than target → find zero-crossing on a bar boundary
  → trim whole bars → equal-power crossfade 30-60ms at seam → confirm gapless → `ffmpeg -c:a
  libvorbis -q:a 5` to OGG. (No native loop output from most tools.)
- **Browser ducking (no WebAudio sidechain):** GainNode on BGM bus; on voice start
  `exponentialRampToValueAtTime(0.2, t+0.15)`, on end `→1.0 over t+0.4`. NEVER ramp expo to 0
  (use 0.001 floor). Linear ramps sound abrupt on music — use exponential.
- **countdown_30 @136BPM has NO clean CC0 source** — time-stretch a 128BPM CC0 click (ffmpeg
  atempo=1.0625) or synth a woodblock. SFX from Kenney CC0 (Interface/UI/Casino/Digital packs).
- **vote_tick fatigue** — must be LOW/soft (<-18dBFS vs music) or it grates on a drunk room in 30s.
- **Castilian QA PASSED:** no region-trap words (coño/concha/coger/pendejo/marica) anywhere in
  the 6 banks. Tuteo consistent. Galician seasoning (carallo/malo será) on-register. One flag:
  survive `vl_best_burn` "...Bravo, hijo de puta" — Castilian-safe but aimed at the PLAYER not
  Pablo; deliver as affectionate hype (note for voice direction, not a content change).

## Cross-cutting decisions to fold into CONTRACT v2
1. Pin Pixi 8.19/gsap 3.15 via lockfile; rewrite Particles to Container+Sprite; filters = new Filter({glProgram,resources}), GLSL ES 3.00.
2. ws ping/pong + app heartbeat both; maxPayload 500KB; MIME map; visibilitychange reconnect.
3. Quixort sort + Tee K.O. draw via Pointer Events (no DnD API, no getCoalescedEvents); PNG ≤150KB; localStorage try/catch.
4. Add ctx.addCoins/getCoins; fix protocol-vs-spec name mismatches (protocol.js canonical); onPlayerJoin on RESUME; lock ctx.config origin + endGame/toScoreboard.
5. Define Bracketeering scoring/betting economy (coins 1000 start, bet 100-500, 2× payout, author +500/round); Arn/Gene never score.
6. Split: author doesn't vote; super-split = closest even split by voter count.
7. Tee K.O. gauntlet pairing/bye/sudden-death — specify.
8. Art: rewrite Couso Identity Block (curly hair, light stubble, navy-hoodie-on-shoulders); mascot via turnaround→char-ref; FLUX positive-only exclusions early; UI/logos stay CSS+typeset; survive uses the 4 real photos.
9. Audio: verify Higgsfield music capability before committing (else Suno/Udio); loop-edit workflow; GainNode ducking; soft vote_tick.
