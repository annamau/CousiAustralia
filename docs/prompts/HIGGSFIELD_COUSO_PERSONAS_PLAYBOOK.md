# Higgsfield Couso-Personas Playbook (sprites + spawn anims + sounds + intros)

_8-agent research + persona design. How to turn the partner's 9 Couso images into in-game characters with persona spawn animations, signature sounds, abilities, and intros. 18+ guys roast vibe._

> TOOLING NOTE: Higgsfield image/video/audio GENERATION is web-app/Chrome only (not callable from the assistant session — confirmed). Only voice clone/revoice/dub are scriptable here. Sprite generation = the human or Chrome automation drives higgsfield.ai.

---

## PART 1 — RESEARCH (5 lanes)


I now have a complete, current picture across all dimensions. Here is the research deliverable.

---

# sprite_pipeline — Making 2D character sprites with Higgsfield (current to 2026-06-26)

## The honest tooling gap (read first)
In THIS Claude session, only the Higgsfield **voice** subset is callable (`voice_change`, `dubbing`, `list_voices`). The image/video/3D/`remove_background` generators did **not** surface as callable tools, so **every sprite step below is done in the Higgsfield WEB APP** (higgsfield.ai) or driven via the connected Chrome browser. Treat sprite generation as web-app/offline. The only in-session-scriptable art-adjacent step is voice/revoice for the persona spawn sounds — not the visuals. Plan the playbook accordingly: the human (or Chrome automation) clicks through the web app; Claude can prep prompts, rename/pack outputs locally, and wire them into PixiJS.

## What Higgsfield actually gives you (2026)
Higgsfield is a multi-model workspace: one canvas, **15+ models** including **Nano Banana Pro / Nano Banana 2, Seedream 4.0, FLUX (Kontext), GPT Image, Reve, and Higgsfield Soul 2.0** ([ai-image](https://higgsfield.ai/ai-image), [nano-banana-intro](https://higgsfield.ai/nano-banana-intro)). Three features matter for our 9 Couso personas:

1. **Soul ID** — train a locked character identity from **10–20+ reference images** (≥20 recommended), ~3–10 min training, then generate that *same* character in unlimited poses/expressions/lighting ([Soul ID consistency](https://higgsfield.ai/blog/sould-id-best-character-consistency), [Soul ID intro](https://higgsfield.ai/blog/SOUL-ID-Superior-Level-of-AI-Character-Consistency)). This is the rigorous path.
2. **Nano Banana (Pro/2)** — image-edit/multi-reference model: **up to ~5 characters / 14 objects** consistency, "draw-to-edit," pose editing, multi-reference composition, inpaint. Standard export is **PNG** ([Nano Banana intro](https://higgsfield.ai/nano-banana-intro)). This is the *fast* path and the better fit for us — see below.
3. **Image Reference tool / Canvas** — upload one image to set look/character, chain nodes (prompt → style → render) ([Canvas](https://higgsfield.ai/canvas-intro)).

**Universal 3-step UI** (every image model): **Upload reference image → Write prompt → Generate → download PNG** ([nano-banana-intro](https://higgsfield.ai/nano-banana-intro)).

## Recommended workflow for the 9 Couso personas
We already have ONE finished poster/character image per persona. We do **not** need to train 9 Soul IDs (slow, needs 20 photos each we don't have). The right path is **single-reference image-to-image with Nano Banana Pro**, which is purpose-built for "keep this exact character, change the pose."

**Step-by-step (web app), per persona:**
1. Open Higgsfield → **Image** (or Canvas) → pick model **Nano Banana Pro** (fallback **Seedream 4.0** or **FLUX Kontext** if a pose drifts).
2. **Upload the partner's persona image** as the reference (the "anchor"). For personas that are already "sprite-ready" (Bebé/Runner, Comunista, Accidentado) this works cleanly; for poster personas (Cazador, Viejoven, etc.) crop to just the character first so the model anchors on the figure, not the poster text.
3. **Generate a pose set, one pose per generation** (do NOT ask for a full sheet in one shot — turn-arounds drift; indie consensus is generate poses individually for consistency: [sprite-ai prompting](https://www.sprite-ai.art/blog/advanced-prompting-tips), [Scenario](https://www.scenario.com/blog/ai-sprite-generator)). We need 4 states matching the engine's DinoSprite animator: **idle, talk, celebrate, hurt**. Prompt template:

   > "Same character as reference, **full body, front view, idle standing pose**, **flat clean cartoon style, isolated single character on solid #00FF00 chroma-green background, no shadow, no text, no props besides [persona prop]**, consistent proportions and colors."

   Swap the pose clause per state: `…celebrating, arms raised, big grin…` / `…talking, mouth open, one hand gesturing…` / `…hurt, dazed, stars around head…`. Keep **everything else identical** (style, bg, framing) so frames align.
4. **Per-persona prop/flavor in the prompt** keeps identity: Cazador → sunglasses + cubata glass; Accidentado → bandages + thumbs-up; Comunista → red bandana + flag; Acne Warrior → knight helmet + sword. This is what `[persona prop]` is for.

**Prompt grammar that yields game-ready sprites** (from indie/AI-sprite sources): `[character] + game character sprite + [style keywords] + front view + full body + isolated + [solid/transparent background]`; high-signal tokens are **"game sprite/game asset," "isolated character," "flat," "clean silhouette," "consistent proportions," "no text"** ([sprite-ai](https://www.sprite-ai.art/blog/advanced-prompting-tips), [ZSky how-to](https://zsky.ai/blog/how-to-make-ai-game-assets-free), [imagetoprompt game art](https://www.imagetoprompt.dev/blog/image-to-prompt-for-game-art/)). Use **seed locking** where the model exposes it, and reuse the same seed across the 4 poses.

## Background → transparent PNG
Two routes, in order of preference:
- **Higgsfield's Image Background Remover / `remove_background`** in the web app — cutout to transparent PNG directly ([ai-image feature list](https://higgsfield.ai/ai-image)). Web-app only here (not callable in-session).
- **Chroma fallback** (more reliable for clean edges): generate on a solid **#00FF00 green** (or grey) background as in the prompt above, then key it out. This is exactly the pipeline dedicated tools use — they "generate artwork on a chroma key background designed for clean extraction" ([Gamelabs](https://gamelabstudio.co/), [spritesheets.ai](https://www.spritesheets.ai/)). Locally, `rembg` (offline, free) or ImageMagick `-fuzz 15% -transparent '#00FF00'` does the key; PixiJS needs transparent PNG, so this step is mandatory regardless of route.

## Upscale, clean, normalize for PixiJS 8
- **Upscale** in Higgsfield (`upscale_image`, 2K/4K) for crisp edges, or local Real-ESRGAN.
- **Edge cleanup**: after keying, run a 1px de-fringe / matte-defringe (rembg's alpha-matting, or ImageMagick `-channel A -morphology Erode`) to kill green halos.
- **Normalize**: trim each PNG to the sprite's bounding box, then **canvas-pad all 4 frames of a persona to one identical size** with the feet/baseline aligned — otherwise the character jitters between idle/talk/celebrate/hurt. Power-of-two final dimensions help GPU but aren't required for Pixi.
- **Sheet assembly**: the existing `DinoSprite` code-animator does frame-flipping, so either (a) keep **4 separate PNGs** and let the card pick by state, or (b) pack a horizontal strip (e.g. 4×256px) with consistent padding to avoid texture bleed and feed it as a sprite-sheet ([dev.to sprite-sheet guide](https://dev.to/code280fox/how-to-build-sprite-sheets-for-2d-games-a-practical-guide-for-indie-devs-46ib)). Output then plugs straight into `CHARACTERS = [{id,name,sheet,tint}]` (tint can be left neutral since these are pre-colored).

## If a persona needs many poses / true animation
For heavier motion (e.g. Accidentado's moto-skid spawn), the most consistent 2026 method is **image → video → extract frames**: take the clean sprite, animate with a video model (Seedance/Veo/Kling in Higgsfield), then pull key frames into a strip ([Scenario](https://www.scenario.com/blog/ai-sprite-generator)). Overkill for idle/talk/celebrate/hurt; reserve it for the spawn-animation hero moments.

## Bottom line for the playbook
Per persona: **Nano Banana Pro, single-reference img2img, 4 poses generated individually on green, same seed/style/framing → remove_background (or local chroma key) → upscale → de-fringe → trim+pad to uniform size → 4 PNGs (or one padded strip) → wire into CHARACTERS**. Soul ID is the fallback only if a persona refuses to stay consistent. All visual steps are **web-app/Chrome**, not callable here; only voice cloning for the spawn SFX is in-session-scriptable.

**Sources** (with search angle):
- Higgsfield consistency/Soul ID — *"Higgsfield character consistency reference workflow"*: [sould-id-best-character-consistency](https://higgsfield.ai/blog/sould-id-best-character-consistency), [SOUL-ID-Superior](https://higgsfield.ai/blog/SOUL-ID-Superior-Level-of-AI-Character-Consistency), [How-to-Achieve-Character-Consistency](https://higgsfield.ai/blog/How-to-Achieve-Character-Consistency-Higgsfield-Popcorn)
- Higgsfield models / Nano Banana / UI — *"Higgsfield Nano Banana Seedream image edit reference pose"*: [ai-image](https://higgsfield.ai/ai-image), [nano-banana-intro](https://higgsfield.ai/nano-banana-intro), [canvas-intro](https://higgsfield.ai/canvas-intro)
- AI sprite prompt patterns / transparent bg — *"AI character sprite prompt white/transparent full body front view remove background"*: [sprite-ai prompting](https://www.sprite-ai.art/blog/advanced-prompting-tips), [ZSky](https://zsky.ai/blog/how-to-make-ai-game-assets-free), [imagetoprompt](https://www.imagetoprompt.dev/blog/image-to-prompt-for-game-art/)
- Sprite-from-reference pose consistency / video-to-frames — *"AI sprite generator consistent poses 2026"*: [Scenario](https://www.scenario.com/blog/ai-sprite-generator)
- Chroma-key / transparent PNG sprite tooling — *"AI sprite sheet transparent background pipeline indie 2026"*: [spritesheets.ai](https://www.spritesheets.ai/), [Gamelabs Studio](https://gamelabstudio.co/), [AutoSprite](https://www.autosprite.io/)
- Sprite-sheet assembly/packing — *"build sprite sheets 2D games padding transparent PNG"*: [dev.to guide](https://dev.to/code280fox/how-to-build-sprite-sheets-for-2d-games-a-practical-guide-for-indie-devs-46ib)

---

I now have a full, current picture. Writing the deliverable.

---

# character_from_ref — Higgsfield workflow to turn the 9 Couso drawings into reusable game sprites

## Honest tooling gap (read first)
In THIS Claude session only the Higgsfield **voice** subset is callable as tools (`voice_change`, `dubbing`, `list_voices`, plus `show_marketing_studio_generations`). The image/video/audio generators (`generate_image`, `remove_background`, `outpaint_image`, etc.) did **not** surface as callable tools — so every image step below is done in the **Higgsfield web app** (`higgsfield.ai`), either by the user directly or via the connected Chrome browser. Voice cloning/revoicing of the MC and Couso intros is the only part scriptable inside this session. Treat this whole doc as a **web-app SOP**, not an automatable pipeline.

A second honest caveat: Higgsfield's flagship consistency engine, **Soul ID**, is tuned for **photoreal humans** and wants **20–70 photos** from varied angles ([Soul ID docs / Scribe](https://scribehow.com/page/Higgsfield_Soul_ID_The_Best_Tool_for_AI_Character_Consistency_in_2026__i1nfbuF-TcalH-r-LeNQgg), [training guide](https://digitalzoomstudio.net/2026/03/train-a-consistent-character-in-higgsfield-soul/)). We have **one cartoon drawing per persona**, not photos. So Soul ID training is the wrong primary tool here. The right tool is **single-image Image Reference + a shared Moodboard**, with Soul ID as an optional booster only for the runner/base face. This is the core practical finding.

## The model of the problem
You have 9 drawings. 3 are already near-sprite (Runner, Comunista, Accidentado). 6 are **busy posters** with text + backgrounds (Cazador, Chainsaw, Viejoven, Judío, Acne Warrior, Mouso). The build needs, per persona: one clean idle PNG (transparent) + a few expression frames (talking, celebrating, shocked, sad) that read as **"same guy, different costume."** Two levers do almost all the work: **(1) Image Reference** preserves *that character*; **(2) a Moodboard** preserves *the shared art style* so all 9 look like one set.

## Step 0 — Lock the house style (do once)
1. Web app → **Moodboards** → **Create**. Upload the 3 cleanest drawings + 5–8 more in the same chibi/cartoon look (10–30 images is the sweet spot; up to 80) ([Moodboards guide](https://higgsfield.ai/blog/create-custom-ai-moodboard-soul-2)). Note the guide's caveat: **avoid uploading faces** into a moodboard — it's for *style*, not identity. So feed it the linework/shading/palette, and carry identity via Image Reference instead.
2. Name it `couso_chibi`. Every later generation selects this moodboard → all 9 personas share one render style.

## Step 1 — Extract each character off its poster
For the 6 poster personas, you want the *guy*, not the title text or background.
- **Background Remover** (`higgsfield.ai/apps/image-background-remover`): upload the poster → **Generate** → download a **transparent PNG**. One click, no settings; it traces hair/fine edges and **never alters the subject** ([Background Remover](https://higgsfield.ai/apps/image-background-remover)). Good when the character is cleanly separable from the backdrop.
- When text/props overlap the figure (Chainsaw's heart-chainsaw, Mouso's neon "M", Cazador's sofa), background removal alone leaves junk. Instead use **Soul Inpaint** (`higgsfield.ai/edit`): paint over the text/logo/unwanted prop, prompt `clean plain background, remove all text and logos`, generate — it edits uploaded images, not just Higgsfield-made ones ([Soul Inpaint](https://higgsfield.ai/blog/Higgsfield-SOUL-Inpaint-Editing-with-AI-Realism)). Keep the *costume* props that define the persona (sunglasses+cubata for Cazador, knight armor for Acne Warrior); strip only set dressing and typography.
- Result: 9 clean, transparent-ish "character plates."

## Step 2 — Regenerate as a clean sprite via Image Reference (the heart of it)
Don't ship the cropped poster — regenerate it clean so style matches Step 0.
1. Soul 2.0 generator → set **Moodboard = `couso_chibi`**, **Aspect 1:1** (or 3:4 for full-body), and add the cleaned plate as an **Image Reference** (the tool "analyzes framing, color and vibe to generate a new version with your character" ([Image Reference Tool](https://higgsfield.ai/blog/Try-the-New-Image-Reference-Tool-Browser-Extension))).
2. Prompt pattern (idle):
`full-body chibi cartoon of the SAME character as reference, [persona costume], neutral idle standing pose, facing camera, centered, plain flat background, clean vector linework, no text`
- e.g. El Accidentado: `…bandaged, dazed thumbs-up, next to a fallen blue scooter…`; Comunista: `…blue bandana, red flag, triumphant stance…`
3. Generate 4 variants, pick the one that best reads as the same face.

## Step 3 — Expression/pose set (per persona)
Reuse Step 2 output as the new Image Reference (cleaner than the poster) and only swap the action verb. Keep prompt skeleton identical so the 5 frames stay consistent:
- `…talking, mouth open, gesturing…`
- `…celebrating, arms up, big grin…`
- `…shocked, wide eyes, leaning back…`
- `…sad, slumped shoulders…`
Generate all 5 with the same Moodboard + Aspect. This is the "lock outfit/pose, keep identity" loop Soul is built for ([Soul character consistency](https://higgsfield.ai/character)).

## Step 4 — "Same guy, different costume" sanity pass
The believability trick: pick **one canonical Couso face** (the clean Runner is best — already chibi, neutral). Use *it* as a secondary Image Reference on the trickier poster personas so the underlying face/proportions converge. Optional Soul ID: train one ID on multiple angles of the Runner face if you generate ~20 from Step 3, then apply that ID to harmonize all 9 — but only if budget/time allows; single-image Image Reference is enough for a party game.

## Step 5 — Make engine-ready assets
- **Background Remover** again on each final frame → transparent PNG. Crop/center to a square canvas (e.g. 512×512).
- For PixiJS: either ship 5 separate PNGs (idle/talk/celebrate/shock/sad) and switch textures per state, or tile them into one horizontal **sprite-sheet PNG** that the existing `DinoSprite` frame-flipper can step through. Static idle PNG is the minimum viable replacement for the recolored-dino avatar.
- Use **Upscale** on the final sprite if edges are soft before sheeting.

## Voice piece (the only in-session-scriptable part)
For the spawn lines / Couso game-intros, you *can* call the session voice tools: `list_voices` to pick/confirm a clone, `voice_change` to recast a recorded Spanish VO into the chosen Couso voice, `dubbing` for language passes. Generate the *text/SFX/music and the intro videos in the web app* (`generate_audio`, `generate_video`), then revoice in-session.

## Build-order recommendation
1 Moodboard → 2 sprite-ready personas first (Runner, Comunista, Accidentado: skip Step 1, go straight to Step 2–3) → then the 6 posters through the full Background-Remover/Inpaint → Image-Reference loop. That front-loads the easy wins and validates the style lock before the hard cutouts.

**Sources** (search angles in parens):
- [Soul ID — image count & training](https://scribehow.com/page/Higgsfield_Soul_ID_The_Best_Tool_for_AI_Character_Consistency_in_2026__i1nfbuF-TcalH-r-LeNQgg) (Soul ID consistency workflow)
- [Train a consistent character in Soul](https://digitalzoomstudio.net/2026/03/train-a-consistent-character-in-higgsfield-soul/) (reference-photo prep, 10–50 images)
- [Image Reference Tool](https://higgsfield.ai/blog/Try-the-New-Image-Reference-Tool-Browser-Extension) (single-image reference, new poses)
- [Moodboards guide](https://higgsfield.ai/blog/create-custom-ai-moodboard-soul-2) (style lock, avoid faces, 10–30 imgs)
- [Background Remover app](https://higgsfield.ai/apps/image-background-remover) (clean cutout from poster, transparent PNG)
- [Soul Inpaint](https://higgsfield.ai/blog/Higgsfield-SOUL-Inpaint-Editing-with-AI-Realism) (paint-out text/props on uploaded images)
- [Characters / Soul consistency](https://higgsfield.ai/character) (lock identity across poses/outfits)
- [Expand/Outpaint](https://higgsfield.ai/apps/expand-image) (uncrop if a poster crops the body)

Relevant engine files for wiring these in are the existing character system (`CHARACTERS` array + `DinoSprite` animator + `PlayerCharacter` card) referenced in the project's TV code — the new Couso PNGs/sheets drop into the same `{id,name,sheet,tint}` slots (tint set to white/none so the art shows true color).

---

The voice tools are confirmed live and callable. I have everything needed. Here is my research deliverable.

---

# GAME-INTRO / HOST VIDEOS WITH HIGGSFIELD — Build Playbook (current to 2026-06-26)

## The callable-vs-web-app gap (read this first)
In THIS Claude session, the only directly callable Higgsfield generators are the **voice subset**: `list_voices`, `voice_change`, `dubbing` (verified live — schemas loaded this session). The image/video/audio generators (`generate_video`, `generate_image`, `motion_control`, etc.) are described by the MCP server's instructions but did **not** surface as callable tools. So treat ALL visual generation as **web-app / Chrome-driven**, and treat **revoicing** as the one step a script can do in-session. The web-app "Change Voice" flow and the in-session `voice_change` tool are the same operation — so you can prototype revoicing here, then reproduce it in the app.

## What Higgsfield can actually do for a 3–6s host clip
Two distinct pipelines, pick per shot:

**A) Lip-Sync Studio (talking head)** — best for "Couso presents the game." One still image + a script (or audio) → a talking clip with synced lips, head bob, micro-expressions. Models in the studio: **Speak v2** (cinematic talking-head, camera moves), **lipsync-2**, **InfiniteTalk** (no length ceiling), **Kling AI Avatar 2.0** (up to ~5 min, 1080p/48fps), **Veo 3**. Output is **1080p, up to 48fps, MP4** — drops straight into a Pixi VideoSource texture. ([Lip-Sync Studio](https://higgsfield.ai/blog/Lipsync-Studio-Turn-Any-Script-Into-Performance), [Kling Avatar](https://higgsfield.ai/blog/Kling-AI-Avatar), [Speak](https://higgsfield.cc/higgsfield-speak))

**B) Image-to-Video + Motion Control** — best for "Couso enters frame / points / reacts" WITHOUT talking, i.e. the spawn animations. Wan 2.2 Animate / Kling Motion Control act as a "digital puppeteer": feed your persona PNG + a short motion-reference video, it transfers the movement while preserving identity. Good for El Accidentado stumbling in, Comunista's triumphant fist, Cazador's smooth slide. ([Wan Animate](https://higgsfield.ai/wan-animate-ai-video), [Motion Control](https://higgsfield.ai/ai/video/motion))

## EXACT web-app workflow — talking game-intro (per persona)
1. **Open** higgsfield.ai → **Speak / Lip-Sync Studio** (Flow → Avatar). Drive via Chrome MCP if you want it scripted from the browser the user has connected.
2. **Upload character image**: use the persona poster/sprite PNG (e.g. EL CAZADOR on the sofa). For talking heads, a clean front-ish face reads best — the chibi RUNNER and posters with a clear face (Cazador, Viejoven, M de Mouso) lip-sync better than busy horror/knight posters.
3. **Identity anchoring** (Higgsfield 2.0): if the face wobbles, upload 3–5 references of the same persona to lock features. ([Flowith on 2.0](https://flowith.io/blog/higgsfield-2-0-hyper-realistic-character-animation-brand-video-2026/))
4. **Script box**: type the Spanish intro line (see prompt patterns below). Either let Higgsfield TTS speak it, OR upload your own audio.
5. **Pick model**: for a punchy 3–6s intro use **Speak v2** (adds camera push-in) or **lipsync-2**. Use **Kling Avatar** only if you want longer/steadier. Keep scripts to ONE breath (~6–9 words) so the clip lands at 3–6s.
6. **Generate → download MP4** (1080p). Then **upscale**/**reframe** in-app if you need a specific aspect for the TV.
7. **Revoice in the cloned voice** (the in-session-scriptable bit): if the TTS voice isn't "Couso," run **Change Voice / `voice_change`**: pass the generated clip's `video_id` + the cloned `voice_id` (`voice_type:'element'` for a custom clone, `'preset'` otherwise). It keeps timing + visuals and re-merges audio. List clones first with `list_voices`.

## Cloning "Couso's voice" (web app, 2 min)
Voiceover/Change Voice → **Voice Preset → Add Voice** → upload MP3/WAV **or record up to 2 min** → **Clone Voice**. Clones are saved workspace-wide and reusable across Speak + Voice Swap, 74+ languages. So: clone once from any clean Couso audio clip, then revoice every intro + spawn line in his voice. ([Audio tools](https://higgsfield.ai/blog/higgsfield-audio-ai-voice-tools), [clone tweet](https://x.com/higgsfield/status/2028918606709572088))

## Spawn-animation workflow (the wait-room entrances)
Use **Image-to-Video** (text-prompt motion) for simple cases, **Motion Control** when you need a specific action:
- Upload persona PNG → motion prompt OR a 2–4s reference video → generate 3–5s → `remove_background` if you want him to enter over the lobby → download MP4.
- These pair with your AudioManager SFX cue (moto skid+crash, brass sting, cubata clink+bass). Generate the SFX separately via the web app's `generate_audio` (SFX), or source CC0.

## Prompt patterns (copy/adapt)
**Talking intro (Speak v2), script field** — keep to one line, in-character Spanish:
- Cazador: *"Bienveníos a Quixort, treintañeras… digo, jugadores. Sentaos, que invito a un cubata."*
- Comunista: *"¡Camaradas! Hoy se reparte… la diversión por igual. ¡A jugar!"*
- El Accidentado (dazed, thumbs up): *"Eh… ¿esto era el juego o la moto? Da igual. ¡Vamos!"*

**Speak v2 motion/camera prompt field**: `slow push-in, subtle head bob, confident smirk, looking at camera, eyes to lens, natural blinks, 5 seconds`

**Motion-control / image-to-video (spawn)**:
- Accidentado: `character stumbles into frame from a fallen motorbike, dazed wobble, gives a thumbs up, dust, 4s, loop-friendly start/end on same pose`
- Comunista: `low-angle hero shot, character raises fist triumphantly on a mountain ridge, flag waving, brass-sting energy, 3s`
- Cazador: `smooth lateral slide-in onto a blue sofa, lowers sunglasses, raises a cubata glass, cool bassline vibe, 4s`

**Loopable tip**: ask for "start and end on the same pose / idle hold at the end" and trim the tail in any editor — true seamless loops aren't guaranteed, so prefer a short hold + freeze-frame fallback in Pixi rather than relying on a perfect loop.

## Pixi integration notes
Download **1080p MP4** → load via `HTMLVideoElement`/`VideoSource` → Pixi texture. For game intros, play once then fire the "start game" beat. For spawn clips, either play-once on the PlayerCharacter card or loop a short idle. Keep clips ≤6s and H.264 MP4 for reliable WebAudio/`<video>` autoplay (muted-autoplay rules: route generated audio through your AudioManager, not the `<video>` element, to keep the bgm/sfx/voice ducking working).

## Honest quality / cost / time bar
- **Quality**: talking-head lip-sync on a *cartoon/poster* face is good but not flawless — expect occasional jaw/teeth weirdness on stylized art. Clean faces (RUNNER, Cazador, Viejoven, M de Mouso) win; the horror/knight posters are better as **silent motion-control entrances** than as talkers.
- **Length**: Speak v2/lipsync-2 ideal for your 3–6s targets; InfiniteTalk/Kling only if you want longer.
- **Cost**: credit-based. Tiers ~**$15 / $39 / $99** for ~**200 / 1,000 / 3,000** credits; ~**$5 per 100** overage. A short Veo3 8s ≈ 22–58 credits; lip-sync/i2v are in the same ballpark per clip, so 9 personas × (1 intro + 1 spawn) ≈ ~18–40 clips — budget a few hundred credits incl. re-rolls. ([pricing](https://higgsfield.ai/pricing), [imagine.art breakdown](https://www.imagine.art/blogs/higgsfield-ai-pricing))
- **Time**: seconds-to-minutes per render; plan re-rolls — first generation rarely nails lip-sync + identity together.

## Recommended pipeline per persona
1. (in-session/web) Clone Couso voice once. 2. (web) Speak v2 talking intro from persona PNG + one-line Spanish script. 3. (in-session `voice_change`) revoice to the clone if TTS isn't right. 4. (web) Motion Control spawn clip + `remove_background`. 5. Download MP4s → Pixi VideoSource + AudioManager SFX cue.

**Sources:** [Lip-Sync Studio](https://higgsfield.ai/blog/Lipsync-Studio-Turn-Any-Script-Into-Performance) · [Higgsfield Speak](https://higgsfield.cc/higgsfield-speak) · [Kling AI Avatar](https://higgsfield.ai/blog/Kling-AI-Avatar) · [Wan 2.2 Animate](https://higgsfield.ai/wan-animate-ai-video) · [Motion Control](https://higgsfield.ai/ai/video/motion) · [Higgsfield 2.0 animation](https://flowith.io/blog/higgsfield-2-0-hyper-realistic-character-animation-brand-video-2026/) · [Audio/voice tools](https://higgsfield.ai/blog/higgsfield-audio-ai-voice-tools) · [voice clone steps](https://x.com/higgsfield/status/2028918606709572088) · [pricing](https://higgsfield.ai/pricing) · [pricing breakdown](https://www.imagine.art/blogs/higgsfield-ai-pricing) · in-session tools verified: `list_voices`, `voice_change`, `dubbing` (loaded this session). Search angles used: "Higgsfield image to video character talking", "Speak lip sync talking head", "motion control puppeteer recast", "video duration credits cost 2026", "voice clone TTS", "Speak v2/InfiniteTalk/Kling max length mp4".

---

I have enough verified detail. Here is the research deliverable.

---

# sfx_and_voice — Higgsfield audio for "Despedida de Pablo"

## The honest tooling gap (read first)
In THIS Claude session, the only audio tools that surface are the voice subset — and even `list_voices` returned **"This tool has been disabled in your connector settings."** So practically: **`voice_change` and `dubbing` are the only in-session-scriptable audio calls right now**, and both operate on a *video_id* (a confirmed uploaded media_id or completed job_id), not on free text. There is **no callable text-to-SFX, no callable text-to-music, and no callable TTS-from-script** in-session. The MCP server instructions reference `generate_audio` (music+SFX+TTS) as a core tool, but it did not surface as callable here. **Conclusion: all generation happens in the Higgsfield WEB APP** (or driven via the connected Chrome browser); the in-session voice tools are useful only as a *post-process* on a clip you already generated/uploaded. Also note: to use `list_voices`/`voice_change` with an `element` voice you must first re-enable the connector (the disabled state blocks the only way to read your cloned voice_id).

## A) Per-persona signature SOUND (SFX + stings) — web-app workflow
Higgsfield has **no standalone text-to-SFX tool**. Its own GEO article states foley/SFX are handled by external tools (ElevenLabs Video-to-Sound, Stable Audio), and Higgsfield itself is positioned as visuals + dialogue. ([foley article](https://geo.higgsfield.ai/task/blog/what-tool-generate-realistic-foley-sound-effects-ai-video)) The one in-Higgsfield route to SFX/music is **WAN 2.5 native audio**, where you "describe the soundscape" in the video prompt and get synchronized audio in one pass. ([WAN 2.5](https://higgsfield.ai/blog/WAN-2.5-Text-to-Audio))

**Two viable paths:**

**Path 1 (recommended for clean one-shots) — external text-to-SFX.** Use Stable Audio or ElevenLabs "Sound Effects" (text→audio). You want short, isolated stems you can drop straight into the WebAudio `AudioManager` (ogg/mp3/wav). Prompt pattern: *`[event], [material/timbre], [space], dry, isolated, no music, mono, ~1.5s`*. Per persona:
- **El Accidentado:** `motorcycle tire skid on asphalt then metallic crash and clatter, comedic, dry, isolated, 2s`
- **Comunista:** `triumphant brass fanfare sting, Soviet-march flavor, short, heroic, 1.5s`
- **El Cazador:** `ice cubes clinking in a glass then a smooth electric-bass slide, lounge, 1.5s`
- **M de Mouso:** `neon sign electric buzz + slow vinyl record-scratch, moody, 1.5s`
- **Couso Judío:** `playful klezmer clarinet flourish + dreidel spin whir, whimsical, 1.5s`
- **Acne Warrior:** `metal sword unsheathe shing + small shield clang, heroic, 1s`
- **Sexual Chainsaw Massacre:** `chainsaw pull-start sputter into rev, horror-trailer, 2s`
- **Viejoven:** `slow sad trombone wah-wah, lazy yawn, 1.5s`
- **Couso Bebé/Runner:** `cartoon sneaker squeak + fast footsteps whoosh, upbeat, 1s`

**Path 2 (all-in-Higgsfield) — WAN 2.5.** In the web app, generate a tiny clip whose visual *is* the spawn animation and put the SFX in the prompt: e.g. *"Blue motorcycle skids and crashes, rider gives a dazed thumbs-up; AUDIO: tire skid, metal crash, clatter."* Use the WAN ambience/SFX/music phrasing from the docs ("describe the soundscape", be direct: "heavy rain pounding on a tin roof, thunder every few seconds"; for music "energetic jazz beat driving the scene"). Then in-session you can `voice_change`/`dubbing` it if a vocal layer is needed. WAN doesn't document audio-only/black-frame export or length limits — assume you keep the video and feed an MP4 texture to Pixi, OR extract the audio track to ogg via ffmpeg for the AudioManager.

**Practical:** stings 1–2s, keep mono, normalize, export and trim in Audacity/ffmpeg, deliver as `.ogg` (smallest for the WebAudio buses). Loop only ambient beds, not stings.

## B) Per-persona TTS one-liner in the cloned Couso voice
This is the part with a real (if web-app-gated) clone pipeline.

**Step 1 — Clone (web app, one-time).** Higgsfield Audio → "Voiceover" or "Change Voice" → Voice Preset → **Add Voice** → upload **MP3/WAV** or record. Doc says **"speak clearly for up to 2 minutes"**, quiet room, noise-free. Your 30–90s reference is fine. **Limit: up to 3 custom voices.** ([Audio blog](https://higgsfield.ai/blog/higgsfield-audio-ai-voice-tools)) This produces an `element` voice with a `voice_id` — that exact pair (`voice_id` + `voice_type:'element'`) is what `list_voices` would return and what `voice_change` consumes (once the connector is re-enabled).

**CONSENT FLAG (mandatory):** cloning a real person requires confirming consent in the UI ("Upload a short sample, confirm consent") — you're cloning Pablo, so get his (or the partner's) explicit OK and check the consent box; don't ship a clone of a non-consenting third party (Marta, Rancaño, etc.).

**Step 2 — TTS one-liners (web app).** Voiceover → paste script → pick model. **Use Eleven v3** for the best emotion/stage-direction control; MiniMax Speech 2.8 HD and VibeVoice are the other options. ([models](https://www.youtube.com/watch?v=7tOkc06rxrE)) Speak 2.0 prompt syntax works in the script box: **CAPS = emphasis, `…` = pause, `[brackets]` = emotion/stage cue, short lines = faster**, `Name:` for multi-speaker. ([Speak 2.0](https://higgsfield.ai/blog/Speak-2.0-Your-Guide-to-Voice-Creation)) Examples:
- Cazador: `[arrogante, arrastrando las palabras] La noche es mía… y las treintañeras también.`
- Comunista: `[grita triunfante] ¡El cubata es del PUEBLO, camaradas!`
- Accidentado: `[atontado, riéndose] Estoy… PERFECTAMENTE. *(thumbs up)*`

**Spanish/Galician note — important.** Higgsfield's docs are explicit: Spanish TTS exists in the 70+ TTS language set, BUT for the *voice-swap/dubbing* feature Spanish was listed as **"planned, coming soon"** alongside Arabic/German (the in-session `dubbing` tool DOES list `spa`). So: **do TTS via Voiceover (Spanish supported), not via dubbing, to be safe.** **Galician is NOT a supported language** — render Galician/Castilian-mixed lines as **Spanish** and let the cloned timbre carry the accent; if a line mangles a Galician word, spell it phonetically in Castilian (e.g. "carallo" → keep as-is, it usually reads fine). Test each one-liner; rephrase if mispronounced (docs: "rephrase lines to test variations").

**Step 3 — in-session revoice (the scriptable bit).** If you generate a persona intro VIDEO in the web app with a placeholder voice, you CAN, in-session, call `voice_change` with `{video_id: <job_id/media_id>, voice_id: <Couso element id>, voice_type:'element'}` to swap it to the cloned Couso voice, or `dubbing` with `target_language:'spa'` to localize — both keep timing/visuals and re-merge. This is the only generation-adjacent thing callable here, and it needs the connector re-enabled for `element` voices.

## Engine handoff
Deliver each persona as: one `.ogg` spawn sting (1–2s) + optionally one `.ogg`/`.mp4` TTS one-liner. Wire the sting into the `PlayerCharacter` spawn via an `AudioManager` sfx-bus cue (duck bgm on trigger); use the voice bus for the TTS one-liner so ducking already applies.

**Sources** (search angles: "Higgsfield generate audio SFX/music/TTS workflow", "Higgsfield voice clone element reference", "Higgsfield foley sound effects", "WAN 2.5 native audio prompts", "Higgsfield audio models Spanish"):
- https://higgsfield.ai/blog/higgsfield-audio-ai-voice-tools
- https://higgsfield.ai/blog/Speak-2.0-Your-Guide-to-Voice-Creation
- https://geo.higgsfield.ai/task/blog/what-tool-generate-realistic-foley-sound-effects-ai-video
- https://higgsfield.ai/blog/WAN-2.5-Text-to-Audio
- https://higgsfield.ai/audio
- https://www.youtube.com/watch?v=7tOkc06rxrE (models incl. Spanish)

---

Confirmed. The voice subset (list_voices, voice_change, dubbing) is callable; all generators are web-app only. I have what I need.

---

# motion_animation — Animating the 9 Couso personas in PixiJS 8

## The pragmatic split (the headline recommendation)

Do **NOT** AI-generate spawn animations. Use a **two-tier** pipeline:

- **Tier 1 — Spawn-ins & lobby idles = CODE animation.** Cheap, instant, deterministic, zero render budget, perfectly synced to your `AudioManager` cue. This is the same lever your existing `DinoSprite` already pulls (frame-flip + tint). Every one of the 9 personas gets its spawn from **a tween on a single static PNG** (plus optionally 2–4 extra PNG frames). This is the reliable route and should cover 100% of in-game character presence.
- **Tier 2 — Hosted GAME INTROS = AI video (Higgsfield), baked to MP4.** Pre-rendered offline, played as a Pixi video texture. Never real-time generated.

Reason: a spawn-in fires 6–8× per lobby, on one laptop also running ws + 6 games. A scale/rotation/position tween costs ~nothing; an MP4 per spawn means decoding 6–8 videos near-simultaneously. Keep video for the **once-per-game** hero intro, not the per-player spawn.

## Tier 1 — code-driven spawn animations (the workhorse)

In PixiJS 8 you have two source shapes:
- **Static PNG** → `Assets.load` → `new Sprite(texture)`; animate its transform. Sufficient for most spawns.
- **A few PNG frames** → `new AnimatedSprite({ textures:[...] })`, set `animationSpeed`, `loop`, `play()` — or build a sheet and read `sheet.animations['x']` ([AnimatedSprite docs](https://pixijs.download/dev/docs/scene.AnimatedSprite.html), [TexturePacker for Pixi 8](https://www.codeandweb.com/texturepacker/tutorials/how-to-create-sprite-sheets-and-animations-with-pixijs)).

For the *motion* itself, tween the sprite's `scale`, `position`, `rotation`, `alpha`. Use **GSAP + PixiPlugin** (it auto-maps `x,y,scale,rotation,alpha` and even `BlurFilter`/`ColorMatrixFilter` — [GSAP CustomBounce](https://gsap.com/docs/v3/Eases/CustomBounce/)), or the dependency-free **pixijs-actions** which ships `squash`, `stretch`, `squashAndStretch(1.25)` composables ([pixijs-actions](https://github.com/reececomo/pixijs-actions)), or **pixi-ease** ([pixi-ease](https://github.com/davidfig/pixi-ease)). The canonical juicy pop-in is scale `0.8→1` (or `0→1`) on **`Bounce.Out`**, with squash/stretch driven by running a position tween and a `scaleX/scaleY` tween simultaneously on a synced ease ([match-3 juice & polish](https://dev.to/roman_guivan_17680f142e28/match-3-game-in-pixijs-103-juice-and-polish-3fff)).

**Per-persona spawn recipes (transform tween + AudioManager SFX cue, ducking bgm):**
- **El Accidentado (crash-in):** sprite flies in from off-card X with high velocity + `rotation` wobble, hard stop, 2–3 violent squash bounces settling upright → SFX: moto skid + metal crash + comedic "ow". A tiny 2-frame sheet (upright ↔ dazed) sells it.
- **Comunista (rise-up):** start below card, `y` slides up on `Back.Out`, `scale` overshoots, small fist-pump frame → SFX: triumphant brass sting.
- **El Cazador (slide-in):** smooth lateral `x` slide on `Power2.Out`, slight tilt settle, sunglasses-glint via a quick `alpha` flash sprite → SFX: cubata ice clink + smooth bass.
- **Sexual Chainsaw Massacre (stagger-in):** jittery `x` shake (small random offsets) + red `ColorMatrixFilter` flicker → SFX: chainsaw rev.
- **Viejoven (slump-in):** drops in, over-damped settle, a slow `scale` "yawn" pulse → SFX: armchair creak + sigh.
- **Couso Bebé/Runner:** the sprite-ready running art → genuine 4–6 frame run-cycle `AnimatedSprite` looping in place; spawn = dash across then brake.
- **Judío / M de Mouso / Acne Warrior (poster types):** flip/scale-in with a shine sweep; posters animate worst as characters, so lean on the entrance tween, not internal motion.

Performance notes for the one laptop: keep all 9 sprites on **one shared sprite-sheet/atlas** (one GPU texture, batched draws); cap spawn tweens at the card level; prefer transform tweens over filters (filters force extra render passes); reuse a single `Ticker`.

## Source-art prep (between Higgsfield image gen and Pixi)

The 9 personas are full posters/scenes. To become sprites they need **cutouts**:
1. In the **Higgsfield web app**, for each persona use **Character / Soul ID** to lock identity, then **generate_image** for any extra poses you want (idle, fist-pump, dazed). Soul ID "locks facial structure, style, identity across generations" ([character consistency](https://higgsfield.ai/blog/How-to-Achieve-Character-Consistency-Higgsfield-Popcorn), [Characters](https://higgsfield.ai/character)).
2. Run **remove_background** (web-app tool) on each to get a transparent **PNG** cutout — that's the Pixi sprite. PixiJS renders transparent PNGs natively; trim to tight bounds so the card layout is predictable.
3. Optionally **upscale** before export.

## Tier 2 — AI-video hero game intros (Higgsfield, baked to MP4)

Web-app workflow (generators are **not** callable in this session — see gap below). Higgsfield **Motion Control / Kling 2.6** does image→animated-character video up to ~30s ([Motion Control](https://higgsfield.ai/ai/video/motion), [Kling 2.6 guide](https://higgsfield.ai/blog/Kling-2.6-Motion-Control-Full-Guide)):
1. **Upload the persona image** as the source/reference — *"ensure limbs are visible, leave breathing room around the subject"* so motion doesn't clip ([guide](https://higgsfield.ai/blog/Kling-2.6-Motion-Control-Full-Guide)).
2. **Choose a driving/reference motion video** (clean background, high-contrast silhouette) for **puppeteer** mode — it acts as a "digital puppeteer" matching gestures; or use **Recast** to keep an existing clip's motion/lighting and swap the character ([Recast prompt guide](https://higgsfield.ai/blog/Prompt-Guide-to-Cinematic-AI-Videos)).
3. **Prompt field** describes action/camera, e.g. *"El Cazador on his blue sofa raises his cubata to camera, leans in, sunglasses glint, smug grin, presenting a game show — handheld push-in, neon bar lighting."*
4. **Hit Generate**, iterate, then **download MP4**.

Play it in Pixi via an `HTMLVideoElement` → `Texture.from(videoElement, { resourceOptions:{ updateFPS:25 }})` / **VideoSource**; create the `<video>` with `<source type="video/mp4">`, `preload="auto"`, `muted`, `playsinline` ([VideoSource](https://pixijs.download/dev/docs/rendering.VideoSource.html), [Textures guide](https://pixijs.com/8.x/guides/components/textures)). **Transparency caveat:** if you want a transparent intro overlay, no single web codec is universal — Chrome wants **VP9-alpha WebM**, Safari wants **HEVC-alpha MOV** ([Rotato](https://rotato.app/blog/transparent-videos-for-the-web), [JakeArchibald](https://jakearchibald.com/2024/video-with-transparency/)). Since your TV is one known Chromium-class laptop, just target **VP9-alpha WebM** (smaller, ~1.1MB vs 3.4MB HEVC) — or skip transparency and play full-frame MP4 intros, which is simpler and what I recommend.

## Honest callable-vs-web-app gap

In **this Claude session only the voice subset is directly scriptable**: `list_voices`, `voice_change` (revoice a clip with a preset/element voice), `dubbing` (translate+lip-sync; **spa** = Spanish is supported). All confirmed callable. **`generate_image/video/audio/3d`, `motion_control`, `remove_background`, `upscale`, `outpaint` did NOT surface as callable** — treat every image/video/SFX generation step above as **web-app (or Chrome-driven) and offline**. The one in-session automation worth using: after the partner renders a hosted-intro MP4, you *can* run `voice_change` to slap a consistent Couso narrator voice on all 6 intros, or `dubbing(spa)` to clean up language — that's the only generation-adjacent step you can fire from code here.

**Bottom line:** code-tween every spawn (one shared atlas, GSAP/pixijs-actions, persona-matched ease + AudioManager SFX), AI-generate only the 6 hosted intros (Higgsfield Motion Control → MP4 → Pixi VideoSource), and use remove_background in the web app to turn the 9 posters into transparent-PNG sprites.

**Sources:** [AnimatedSprite](https://pixijs.download/dev/docs/scene.AnimatedSprite.html) · [TexturePacker/Pixi8](https://www.codeandweb.com/texturepacker/tutorials/how-to-create-sprite-sheets-and-animations-with-pixijs) · [VideoSource](https://pixijs.download/dev/docs/rendering.VideoSource.html) · [Textures](https://pixijs.com/8.x/guides/components/textures) · [pixijs-actions](https://github.com/reececomo/pixijs-actions) · [pixi-ease](https://github.com/davidfig/pixi-ease) · [GSAP CustomBounce](https://gsap.com/docs/v3/Eases/CustomBounce/) · [match-3 juice](https://dev.to/roman_guivan_17680f142e28/match-3-game-in-pixijs-103-juice-and-polish-3fff) · [Higgsfield Motion Control](https://higgsfield.ai/ai/video/motion) · [Kling 2.6 guide](https://higgsfield.ai/blog/Kling-2.6-Motion-Control-Full-Guide) · [Recast prompt guide](https://higgsfield.ai/blog/Prompt-Guide-to-Cinematic-AI-Videos) · [Character consistency](https://higgsfield.ai/blog/How-to-Achieve-Character-Consistency-Higgsfield-Popcorn) · [Characters](https://higgsfield.ai/character) · [Transparent video / Rotato](https://rotato.app/blog/transparent-videos-for-the-web) · [JakeArchibald transparency](https://jakearchibald.com/2024/video-with-transparency/)

---

## PART 2 — THE 9 COUSO PERSONAS (design)

I have all the research and persona briefs I need. Writing the deliverable directly.

# Las 9 Caras de Couso — Diseño de Personajes Jugables

Una nota de tono: todo esto es 18+, cariñoso-pero-salvaje, energía de panda de borrachos. Las habilidades son **cosméticas o un mini-guiño de marcador**, nunca rompen el balance. Cada spawn es una secuencia de tweens (scale/position/rotation/alpha + squash&stretch) que el animador de `DinoSprite` ya puede ejecutar, más una cue de `AudioManager` con ducking del bgm.

---

## 1. COUSO BEBÉ — "El Renacuajo"
**Personalidad:** Pura energía sin filtro, corre antes de pensar, se mete en todo. El Pablo niño que ya apuntaba maneras.

**Spawn — toddle-and-dash:** El sprite entra a toda hostia desde el borde izquierdo (`x: -120 → centro`, `Power3.Out`), run-cycle de 4-6 frames a `animationSpeed 0.4`. Frenazo: `scaleX 1.15 / scaleY 0.85` squash en el stop, luego rebote `Bounce.Out` a `scale 1`. Remata con un saltito de alegría (`y: -18 → 0`, `Back.Out`) y dos parpadeos.

**Sound — risa de bebé + correteo:**
> `generate_audio (SFX): high-pitched happy baby giggle then quick patter of tiny running footsteps on tile, playful, bright, cartoon, dry, isolated, no music, mono` — **1.4s**

**Ability / cameo:** El Renacuajo siempre **vota/responde el primero** (su input se registra con prioridad cosmética en el ranking de velocidad), y el MC le suelta líneas de "mira el crío, otra vez el primero". Cameo ideal en el juego más rápido/reflejo (el de pulsar/quiz).

**One-liner:**
> *"¡Soy el más rápido, cabrones! Couso versión beta… ¡y ya os meto un baile!"*

**Sprite needs:** idle (de pie, sonrisa, pelo rizado), run-frame (zancada), celebrate (brazos arriba).
> **Higgsfield:** `full-body chibi cartoon of the SAME character as reference, curly-haired sporty toddler Couso, clean flat vector linework, neutral idle standing pose facing camera, centered, isolated single character on solid #00FF00 chroma-green background, no shadow, no text, no props, consistent proportions and colors`

---

## 2. EL CAZADOR — "El Cazatreintañeras"
**Personalidad:** Depredador de sofá. Gafas de sol en interior, cubata perpetuo, mirada que ya te ha desnudado.

**Spawn — slide-in en el sofá:** Entra el sofá azul deslizando lateral (`x: +160 → centro`, `Power2.Out`) con Couso ya repanchingado encima. Asentamiento con tilt (`rotation: 4° → 0°`). Flash de brillo en las gafas: un sprite de glint con `alpha 0→1→0` en 200ms. Micro-bob de hombros al final.

**Sound — hielo en el cubata + bajo:**
> `generate_audio (SFX): ice cubes clinking in a glass, then a smooth slow electric-bass slide, lounge bar vibe, confident, dry, isolated, no drums, mono` — **1.6s**

**Ability / cameo:** Desbloquea un set extra de **taunts de ligoteo** (el MC mete frases de flirteo cuando él puntúa o gana). Cameo perfecto como host del juego de respuestas ingeniosas/Quixort, donde sus líneas babosas brillan.

**One-liner:**
> *"Sentaos, treintañeras… digo, jugadores. Que esta noche caza el Cazador, y el cubata lo pago yo."*

**Sprite needs:** idle (sentado, cubata en mano), smug (sonrisa de medio lado bajando gafas).
> **Higgsfield:** `full-body chibi cartoon of the SAME character as reference, Couso lounging on a blue sofa wearing sunglasses, holding a highball cubata glass, smug relaxed pose, clean flat vector linework, isolated single character on solid #00FF00 chroma-green background, keep sofa and glass, no other props, no text, no shadow`

---

## 3. SEXUAL CHAINSAW MASSACRE — "El Carnicero del Amor"
**Personalidad:** Slasher de discoteca. La noche es su terreno, las treintañeras su misión, la motosierra es de corazoncitos.

**Spawn — patada de puerta con zoom de terror:** Negro un frame (`alpha 0` overlay 80ms), entra de golpe a `scale 1.4 → 1.0` (`Power4.Out`) con jitter de cámara (offsets aleatorios ±6px, 250ms). Flicker rojo vía `ColorMatrixFilter` (tinte rojo `alpha 0.5→0` pulsado 2×). La motosierra "vibra" con micro-rotación oscilante.

**Sound — stinger de terror + motosierra:**
> `generate_audio (SFX): sharp horror trailer string stinger, then a chainsaw pull-start sputter into a revving idle, menacing but comedic, dry, isolated, mono` — **2s**

**Ability / cameo:** En la ronda de votación, sus votos llegan con un **flash rojo dramático** y el MC narra "masacre" cuando él destroza a alguien en puntos (puro flavor de marcador). Cameo en el juego más oscuro/gamberro o el de votar al peor.

**One-liner:**
> *"La noche es mi terreno y las treintañeras mi misión… arrancad motores, hijos de puta."*

**Sprite needs:** idle (pose de slasher, motosierra de corazones), attack (motosierra en alto).
> **Higgsfield:** `full-body cartoon horror-movie version of the SAME character as reference, Couso as a comedic slasher villain holding a chainsaw made of hearts, menacing pose, dramatic shading, isolated single character on solid #00FF00 chroma-green background, keep the heart-chainsaw, no text, no background, no shadow`

---

## 4. VIEJOVEN — "El Jubilao"
**Personalidad:** 30 años yendo para 80. "Hoy no salgo, mañana entreno". Pijama, sillón, plan de jubilado.

**Spawn — shuffle lento con bostezo:** Entra arrastrándose (`x` lento `Power1.Out`, ~1.2s, deliberadamente over-damped). Bostezo: `scaleY 1.0 → 1.12 → 1.0` (estiramiento perezoso) sincronizado con el sonido. Se "deja caer" en el sillón con un slump (`y: -10 → 0`, settle blando, sin overshoot).

**Sound — bostezo de viejo + silbido de tetera:**
> `generate_audio (SFX): long lazy old-man yawn, then a faint kettle whistle and an armchair creak, cozy and sleepy, dry, isolated, mono` — **1.8s**

**Ability / cameo:** Su **barra de tiempo bosteza** — se anima con un pulso lento de scale y el MC le mete coñas de abuelo ("venga Pablo, que se te enfría la manzanilla"). Cameo en el juego más tranquilo/de escribir, donde su lentitud es el chiste.

**One-liner:**
> *"Hoy no salgo, mañana entreno… traedme la manta y callaos ya, coño."*

**Sprite needs:** idle (sillón, pijama), yawn (bostezando, brazos estirados).
> **Higgsfield:** `full-body chibi cartoon of the SAME character as reference, Couso in pajamas sitting in a cozy armchair, sleepy relaxed pose, clean flat vector linework, isolated single character on solid #00FF00 chroma-green background, keep armchair and pajamas, no text, no shadow, no other props`

---

## 5. COUSO JUDÍO — "El Elegido"
**Personalidad:** "100% legendario desde siempre". Camiseta de la bandera de Israel, menorá, dreidel, energía de chico bar-mitzvah triunfal.

**Spawn — saltito con giro de dreidel:** Entra con un hop (`y: 0 → -24 → 0`, `Back.Out`), y un dreidel sprite gira al lado (`rotation` continua, `scale` decreciente como una peonza que se para). Pequeño shrug de hombros al aterrizar.

**Sound — peonza de dreidel + "oy":**
> `generate_audio (SFX): a spinning dreidel top whirring on a table, then a short playful klezmer clarinet flourish and a tiny comedic "oy", whimsical, bright, dry, isolated, mono` — **1.7s**

**Ability / cameo:** Cuando gana puntos suena un **flourish de clarinete** y el MC declara su "100% legendario". Guiño de "mazel tov" en pantalla. Cameo en el juego de quiz/trivia (el elegido lo sabe todo, supuestamente).

**One-liner:**
> *"Cien por cien legendario desde siempre, mecagüen… ¡mazel tov y a beber, coño!"*

**Sprite needs:** idle (camiseta, sonrisa), hop (saltando, dreidel en mano).
> **Higgsfield:** `full-body chibi cartoon of the SAME character as reference, Couso wearing an Israel-flag t-shirt doing a happy little hop, holding a dreidel, clean flat vector linework, isolated single character on solid #00FF00 chroma-green background, keep t-shirt and dreidel, no text, no shadow, no background`

---

## 6. COMUNISTA — "El Camarada"
**Personalidad:** Reparte la diversión por igual. Pañuelo azul, bandera de la hoz y el martillo, pose triunfal en la cima.

**Spawn — ascenso triunfal con puño:** Empieza bajo la tarjeta (`y: +90 → 0`, `Back.Out` con overshoot), `scale 0.8 → 1.05 → 1` rebote heroico. Levanta el puño (frame de fist-pump) y la bandera ondea (sprite con leve `skewX` oscilante). Brillo épico de fondo opcional con `alpha` flash.

**Sound — fanfarria de metales triunfal:**
> `generate_audio (SFX): short triumphant brass fanfare sting with a Soviet-march flavor, heroic and grand, dry, isolated, no drums, mono` — **1.5s**

**Ability / cameo:** El gag estrella: **"redistribuye" un punto** en el marcador del líder hacia el último — un chiste visual de un punto volando de cabeza a cola (cosmético, el MC lo narra como revolución). Cameo en el juego de marcador más competitivo, para sembrar el caos cariñoso.

**One-liner:**
> *"¡Camaradas! El cubata es del PUEBLO… y el último también merece reírse, joder."*

**Sprite needs:** idle (pose firme, pañuelo), fist-pump (puño en alto, bandera).
> **Higgsfield:** `full-body cartoon of the SAME character as reference, Couso in a triumphant low-angle hero pose raising a fist on a mountain ridge, blue bandana, red hammer-and-sickle flag waving, clean flat linework, isolated single character on solid #00FF00 chroma-green background, keep bandana and flag, no text, no shadow`

---

## 7. THE ACNE WARRIOR — "El Guerrero de la Piel"
**Personalidad:** Caballero que derrotó al acné. Espada "spot destroyer", escudo "acné? derrotado". Honor y poros limpios.

**Spawn — carga con espada:** Entra cargando desde un lado (`x` rápido `Power3.Out`) con leve `rotation` de inercia, frenazo con squash (`scaleX 1.2/scaleY 0.85`). Alza la espada: un sprite-shine sweep barre la hoja (`alpha 0→1→0` diagonal). Pose final firme con micro-bob.

**Sound — desenvaine de espada + escudo:**
> `generate_audio (SFX): metallic sword unsheathe shing, then a small heroic shield clang, knightly and triumphant, dry, isolated, mono` — **1.2s**

**Ability / cameo:** "**Destruye**" una respuesta fea en pantalla con un tajo cosmético (animación de corte sobre el texto perdedor) y el MC grita "¡acné derrotado!". Cameo en el juego de votar/destrozar al peor, donde el tajo encaja.

**One-liner:**
> *"¿Acné? Derrotado. ¿Vosotros? Los siguientes, valientes cabrones."*

**Sprite needs:** idle (caballero firme, espada y escudo), slash (espada en alto).
> **Higgsfield:** `full-body cartoon knight version of the SAME character as reference, Couso in shining armor holding a "spot destroyer" sword and a round shield, heroic ready pose, clean flat linework, isolated single character on solid #00FF00 chroma-green background, keep sword and shield, no text, no shadow, no background`

---

## 8. EL ACCIDENTADO — "El Siniestrado"
**Personalidad:** Se cayó de la moto azul y sigue dando el pulgar. Vendas, mareo, optimismo a prueba de costalazos.

**Spawn — derrape y costalazo:** Vuela desde fuera a alta velocidad (`x` con `Power4.In`), con la moto azul, `rotation` de bamboleo. Frenazo brutal: 2-3 rebotes violentos de squash&stretch (`scaleX/scaleY` alternados en `Bounce.Out`) hasta quedar de culo. Cambio a frame "dazed" (estrellitas girando, `rotation` lenta del sprite de estrellas) y… pulgar arriba.

**Sound — derrape de moto + hostia + "ow":**
> `generate_audio (SFX): motorcycle tire skid on asphalt then a metallic crash and clatter, followed by a small comedic dazed "ow", cartoonish, dry, isolated, mono` — **2.1s**

**Ability / cameo:** Sus **votos a veces "se estrellan"** — animación cosmética de su voto entrando torcido, rebotando y aterrizando bien igual (nunca pierde el voto de verdad; el MC bromea con "otra vez por los pelos"). Cameo en cualquier juego de votación, es el rey del desastre con final feliz.

**One-liner:**
> *"Eh… ¿esto era el juego o la moto? Da igual, sigo vivo, hijos de puta. ¡Vamos!"*

**Sprite needs:** idle (de pie magullado), dazed (sentado, estrellitas, pulgar arriba), moto-frame (junto a la moto caída).
> **Higgsfield:** `full-body chibi cartoon of the SAME character as reference, dazed Couso with bandages giving a thumbs-up next to a fallen blue motorcycle, comedic stunned expression, clean flat linework, isolated single character on solid #00FF00 chroma-green background, keep bandages and blue moto, no text, no shadow`

---

## 9. M DE MOUSO — "El Misterioso"
**Personalidad:** "No es inicial, es identidad". Póster de cine moody, repanchingado sobre una "M" de neón, drama puro.

**Spawn — pose dramática con neón:** Fade-in lento (`alpha 0 → 1`, 400ms) mientras desciende ligero (`y: -30 → 0`, `Power2.Out`). La "M" de neón hace buzz: `alpha` parpadea como tubo encendiéndose (3 flickers rápidos) y se queda fija. Pose final con tilt elegante (`rotation: -3°`).

**Sound — buzz de neón + rasgado de vinilo:**
> `generate_audio (SFX): electric neon sign buzz powering on, then a slow moody vinyl record-scratch and a deep synth swell, cinematic and dramatic, dry, isolated, mono` — **1.6s**

**Ability / cameo:** Entrada y nombre **siempre en mayúsculas dramáticas** con un flicker de neón en su tarjeta del roster; el MC lo presenta con voz de tráiler. Cameo como host "presentador" de cualquier intro de juego, su rollo de póster manda.

**One-liner:**
> *"No es una inicial… es identidad. Y vosotros, mis queridos figurantes."*

**Sprite needs:** idle (apoyado en la M, mirada moody), pose (brazos cruzados, dramático).
> **Higgsfield:** `full-body cinematic cartoon of the SAME character as reference, moody Couso lounging against a giant glowing neon letter "M", dramatic movie-poster lighting, cool stylish pose, clean flat linework, isolated single character on solid #00FF00 chroma-green background, keep the neon M, no text, no shadow, no background`

---

### Notas de build (handoff a ingeniería)
- **Todos los spawns = tweens de código** sobre PNG transparente (+ 1-2 frames extra), sincronizados con una cue de `AudioManager` (bus sfx, ducking de bgm). Cero vídeo en spawns — el laptop ya corre ws + 6 juegos.
- **Atlas compartido** para las 9 personas (una textura GPU, draws batcheados).
- **Habilidades = cosméticas/flavor de marcador**, jamás afectan puntos reales (Comunista "redistribuye" y Accidentado "se estrella" son animaciones, no lógica de score).
- **One-liners** → TTS en la voz clonada de Couso vía Voiceover (web app, español; `voice_change` in-session para recast). Gallego/castellano mixto: renderizar como español y dejar que el timbre clonado lleve el acento.
- **Sprites** → Nano Banana Pro img2img mono-referencia, fondo verde `#00FF00`, luego remove_background → de-fringe → trim+pad a tamaño uniforme con baseline de pies alineado → slots `{id,name,sheet,tint}` con `tint` neutro (blanco) para que el color real del arte se vea tal cual.

---

## PART 3 — PLAYBOOK (executive)

I have everything I need. The key engine facts are confirmed:

- `CHARACTERS` in `src/shared/characters.js` = `{id,name,sheet,tint}`, server-authoritative, shared by both clients.
- `PlayerCharacter.js` builds a `DinoSprite` in `_buildDino`, diffs in place, has `playEmote` + `update(dt)`.
- `DinoSprite.js` loads a 576×24 sheet, slices 24×24 frames, plays `DINO_ANIM` ranges; constructor is `(sheet, tint, scale, anim)`.
- `AudioManager` is a singleton with `cue(name)`, `voice(alias)`, `music(name)`, ducking; CC0 OGGs go in `public/assets/audio/`. SFX cues are procedural fallbacks today.
- Cue transport: server sends `S2C.CUE {cue, args}`; every scene's `onCue` maps `cue==="sfx"` → `AudioManager.cue(args.name)` and `cue==="voice"` → `AudioManager.voice(args.alias)`. `GameLobbyScene.js:198` creates `PlayerCharacter`, `:272` calls `playEmote`.

Now I'll write the playbook.

---

# PLAYBOOK — "Las 9 Caras de Couso" (Despedida de Pablo, P10)

Two docs in one: the **generation runbook** the user acts on in the Higgsfield web app, and the **engine spec** P10 is built from. Honest about what's web-app vs Chrome-driven vs callable in-session. Spanish where it's copy, 18+ cariñoso-pero-salvaje.

---

## 1) EXECUTIVE SUMMARY

The partner delivered 9 finished Couso persona images; this turns each into a playable in-game character that replaces the recolored dinos. **Per persona the pipeline is: (1) clean the partner image into a transparent sprite via Higgsfield web app (Background Remover / Soul Inpaint for the busy posters), (2) regenerate 2–4 extra poses with Nano Banana Pro single-reference img2img on `#00FF00` green at one fixed seed/style/framing so frames align, (3) chroma-key + de-fringe + trim/pad to one uniform size, (4) optionally render a hosted intro/spawn clip with Lip-Sync Studio / Motion Control, (5) generate a 1–2s signature SFX and a TTS one-liner in the cloned Couso voice.** The honest tooling split: **ALL visual + audio generation happens in the Higgsfield WEB APP** (the image/video/SFX generators did not surface as callable tools in this session) — the user clicks through it, or Chrome MCP (`mcp__Claude_in_Chrome__*`, browser already connected) drives the same web app: navigate higgsfield.ai, upload the reference, type the prompt, click Generate, download. **The only in-session-scriptable audio step is voice:** `voice_change`, `dubbing`, `list_voices` (note `list_voices` may be connector-disabled; re-enable to read your cloned `voice_id`). **Spawn animations are NOT AI video — they are code tweens** on the static PNG inside `PlayerCharacter`, synced to an `AudioManager` SFX cue; AI video is reserved only for the once-per-game hosted intros. Engine-wise this is a near-drop-in: a Couso character is just `{id,name,sheet,tint→white}` pointing at a PNG instead of a 24-frame dino sheet, so the **static-PNG swap is the easy P10-A milestone**; spawn juice + MP4 intros are **P10-B/C, additive**.

---

## 2) THE HIGGSFIELD WORKFLOW (web app — exact order)

> **Two ways to run every step below:** (A) the user clicks it in higgsfield.ai, or (B) Chrome MCP drives it — `navigate` to the tool URL, `file_upload`/`upload_image` the reference, `form_input` the prompt, `find`+`computer`/`left_click` Generate, then download. Same operations either way. Generation is **offline/web**; only Step E's revoice is callable in-session.

### Step 0 — Lock the house style (once)
1. Web app → **Moodboards → Create**. Upload the 3 cleanest sprite-ready personas (Runner, Comunista, Accidentado) + 5–8 more in the same chibi look. **Do NOT upload faces for identity** — moodboards are for *style* (linework, shading, palette); identity is carried per-generation by Image Reference. 10–30 images is the sweet spot.
2. Name it `couso_chibi`. Select it on every later generation so all 9 read as one set.

### Step A — Clean transparent sprite from each partner image (keep the same character)
- **Sprite-ready personas (Runner, Comunista, Accidentado):** skip extraction. Go straight to Step B.
- **Poster personas (Cazador, Chainsaw, Viejoven, Judío, Acne Warrior, Mouso):**
  1. Open **Background Remover** (`higgsfield.ai/apps/image-background-remover`) → upload poster → Generate → download transparent PNG. Best when the figure separates cleanly.
  2. If title text / set-dressing overlaps the figure (Mouso's neon "M", Chainsaw's heart-saw, Cazador's sofa): open **Soul Inpaint** (`higgsfield.ai/edit`), paint over the text/logo/unwanted prop, prompt `clean plain background, remove all text and logos`, Generate. **Keep the costume props that define the persona** (sunglasses+cubata, knight armor, bandages+moto); strip only typography and backdrop.
  - Result: 9 clean "character plates."

### Step B — Regenerate as a clean, style-matched sprite (the heart of it)
Don't ship the cropped poster — regenerate clean so style matches Step 0.
1. **Soul 2.0 / Nano Banana Pro** generator → set **Moodboard = `couso_chibi`**, **Aspect 1:1** (or 3:4 full-body), add the cleaned plate as **Image Reference**. Fallbacks if a pose drifts: **Seedream 4.0** or **FLUX Kontext**. **Lock the seed** and reuse it across all poses of this persona.
2. **IDLE prompt (reusable template):**
   ```
   full-body chibi cartoon of the SAME character as reference,
   {PERSONA_COSTUME}, neutral idle standing pose facing camera, centered,
   clean flat vector linework, isolated single character on solid #00FF00
   chroma-green background, no shadow, no text, no background,
   consistent proportions and colors
   ```
3. **Same-guy sanity pass:** on the trickier posters, add the clean **Runner** as a *secondary* Image Reference so the underlying face converges. Generate 4 variants, keep the one that best reads as the same face.

### Step C — Generate the extra poses (per persona)
Reuse the **Step B idle output** as the new Image Reference (cleaner than the poster). Keep the prompt skeleton identical and **only swap the action clause**, same moodboard/aspect/seed:
```
{IDLE_TEMPLATE with pose clause replaced by:}
…talking, mouth open, one hand gesturing…
…celebrating, arms raised, big grin…
…hurt/dazed, leaning back, stars around head…   (only personas that need it)
```
Minimum viable = **idle only** (static swap). Recommended = **idle + celebrate + talk**. The engine's state model maps to `idle / talk / celebrate / hurt`.

### Step D — Per-persona spawn/intro clip (OPTIONAL, P10-C only)
Two pipelines, pick per shot:
- **Talking host intro** → **Lip-Sync Studio** (Speak v2 / lipsync-2): upload the persona PNG, paste a one-breath Spanish script (~6–9 words → lands 3–6s), pick Speak v2 (adds push-in), Generate → download **1080p MP4**. Clean faces (Runner, Cazador, Viejoven, Mouso) lip-sync best; horror/knight posters look better silent.
- **Silent entrance** → **Motion Control / Kling** (puppeteer/recast): upload PNG (leave breathing room around limbs), give a motion prompt or 2–4s reference video, Generate 3–5s → `remove_background` if entering over the lobby → download MP4.
- **Reminder:** spawns in-game are CODE tweens (Section 4), not these clips. Use Step D only for the **6 once-per-game hosted intros** + optional hero entrances. Ask for "start and end on the same pose / idle hold at end" and trim — true seamless loops aren't guaranteed.

### Step E — Per-persona SFX + cloned-voice one-liner
**SFX (web app; Higgsfield has no standalone text-to-SFX — use external or WAN 2.5):**
- Preferred: external text-to-SFX (Stable Audio / ElevenLabs Sound Effects). Prompt pattern:
  ```
  {event}, {timbre/material}, {space}, dry, isolated, no music, mono, ~1.5s
  ```
- In-Higgsfield route: **WAN 2.5** native audio — describe the soundscape in the video prompt, then `ffmpeg` the audio track out to `.ogg`.
- Deliver each as a 1–2s **mono `.ogg`**, normalized, trimmed.

**Voice (the only in-session-scriptable part):**
1. **Clone once (web app):** Higgsfield Audio → Voiceover/Change Voice → Voice Preset → **Add Voice** → upload a clean 30–90s Couso clip (or record up to 2 min, quiet room) → **confirm consent checkbox** → Clone. Limit ~3 custom voices; reusable workspace-wide. Produces an `element` voice + `voice_id`.
2. **Render one-liners (web app):** Voiceover → **Eleven v3** (best stage-direction control) → paste script. Syntax: `CAPS`=emphasis, `…`=pause, `[brackets]`=emotion cue. **Use Voiceover for Spanish, not `dubbing`.** Galician isn't supported → write lines as Spanish and let the cloned timbre carry the accent; spell any Galician word phonetically in Castilian.
3. **Revoice in-session (callable):** if you generated an intro MP4 with a placeholder voice, call `voice_change({video_id, voice_id, voice_type:'element'})` to swap to the Couso clone, or `dubbing({target_language:'spa'})`. Both keep timing/visuals. (`element` voices need the connector re-enabled.)

### Step F — Engine-ready normalize (local, after each final frame)
- `remove_background` (or local chroma key: `rembg`, or `convert in.png -fuzz 15% -transparent '#00FF00' out.png`).
- De-fringe the green halo (rembg alpha-matting, or `-channel A -morphology Erode`).
- **Upscale** if edges are soft (Higgsfield Upscale or Real-ESRGAN).
- **Trim to bounding box, then pad ALL frames of a persona to one identical canvas with feet/baseline aligned** — otherwise the character jitters between states. Export `idle.png` (+ optional `talk/celebrate/hurt`).

---

## 3) PER-PERSONA QUICK TABLE

| # | Persona | Sprite prompt (costume clause) | Spawn anim (code tween) | SFX prompt (1 line) | One-liner (cloned voz) | Best game |
|---|---------|-------------------------------|--------------------------|---------------------|------------------------|-----------|
| 1 | **Couso Bebé / Renacuajo** | curly-haired sporty toddler Couso, no props | Toddle-dash in from left `Power3.Out`, squash on brake, joy-hop `Back.Out` | `high-pitched happy baby giggle then quick patter of tiny running footsteps on tile, playful, dry, mono ~1.4s` | *"¡Soy el más rápido, cabrones! Couso versión beta… ¡y ya os meto un baile!"* | Quiz / reflejos (Quixort) |
| 2 | **El Cazador** | Couso on a blue sofa, sunglasses, highball cubata, smug | Sofa slides in `Power2.Out`, tilt settle, glasses-glint `alpha` flash, shoulder bob | `ice cubes clinking in a glass then a smooth slow electric-bass slide, lounge, dry, no drums, mono ~1.6s` | *"Sentaos, treintañeras… digo, jugadores. Caza el Cazador, y el cubata lo pago yo."* | Fibbage / Quixort (líneas baboso) |
| 3 | **Sexual Chainsaw Massacre** | comedic slasher Couso, chainsaw made of hearts | One black frame, slam-in `scale 1.4→1` `Power4.Out`, ±6px cam jitter, red `ColorMatrixFilter` flicker | `sharp horror trailer string stinger then a chainsaw pull-start sputter into a rev, menacing comedic, dry, mono ~2s` | *"La noche es mi terreno y las treintañeras mi misión… arrancad motores, hijos de puta."* | Bracketeering / votar al peor |
| 4 | **Viejoven / Jubilao** | Couso in pajamas in a cozy armchair, sleepy | Slow shuffle-in (over-damped), yawn `scaleY 1→1.12→1`, soft slump (no overshoot) | `long lazy old-man yawn then a faint kettle whistle and an armchair creak, cozy sleepy, dry, mono ~1.8s` | *"Hoy no salgo, mañana entreno… traedme la manta y callaos ya, coño."* | Tee K.O. / juego de escribir |
| 5 | **Couso Judío / El Elegido** | Couso in Israel-flag t-shirt, holding a dreidel | Hop `Back.Out`, dreidel sprite spins down beside, shoulder shrug on land | `a spinning dreidel whirring then a playful klezmer clarinet flourish and a tiny "oy", whimsical, dry, mono ~1.7s` | *"Cien por cien legendario desde siempre, mecagüen… ¡mazel tov y a beber, coño!"* | Quiz / trivia |
| 6 | **Comunista / El Camarada** | Couso hero pose, blue bandana, hammer-and-sickle flag | Rise-up `y +90→0` `Back.Out`, fist-pump frame, flag `skewX` wave, epic `alpha` flash | `short triumphant brass fanfare sting, Soviet-march flavor, heroic, dry, no drums, mono ~1.5s` | *"¡Camaradas! El cubata es del PUEBLO… y el último también merece reírse, joder."* | Marcador competitivo (Split / Bracket) |
| 7 | **The Acne Warrior** | knight Couso, "spot destroyer" sword + round shield | Charge-in `Power3.Out` with inertia, squash-brake, diagonal blade shine-sweep, firm pose | `metallic sword unsheathe shing then a small heroic shield clang, knightly, dry, mono ~1.2s` | *"¿Acné? Derrotado. ¿Vosotros? Los siguientes, valientes cabrones."* | Votar/destrozar al peor |
| 8 | **El Accidentado / Siniestrado** | dazed bandaged Couso, thumbs-up, fallen blue moto | Fly-in `Power4.In` w/ rotation wobble, 2–3 violent `Bounce.Out` squashes, flip to dazed frame, thumbs-up | `motorcycle tire skid on asphalt then a metallic crash and clatter, then a small comedic dazed "ow", cartoonish, dry, mono ~2.1s` | *"Eh… ¿esto era el juego o la moto? Da igual, sigo vivo, hijos de puta. ¡Vamos!"* | Cualquier votación |
| 9 | **M de Mouso / El Misterioso** | moody Couso lounging on a giant neon "M", cinematic | Slow `alpha 0→1` fade + drop `Power2.Out`, neon "M" 3-flicker buzz, elegant `rotation -3°` tilt | `electric neon sign buzz powering on then a slow moody vinyl record-scratch and a deep synth swell, cinematic, dry, mono ~1.6s` | *"No es una inicial… es identidad. Y vosotros, mis queridos figurantes."* | Host/presentador de intros |

> All abilities are **cosmetic/scoreboard flavor only** (Comunista "redistribuye" un punto = animation, not score logic; Accidentado "se estrella" = vote-card bounce, never a lost vote). The MC narrates; real points never move.

---

## 4) ENGINE INTEGRATION — P10 (least new code)

**Confirmed APIs (file:line):** `CHARACTERS` = `{id,name,sheet,tint}` in `src/shared/characters.js:22`, server-authoritative + shared. `PlayerCharacter._buildDino` (`src/tv/core/PlayerCharacter.js:62`) constructs `new DinoSprite(sheet, tint, DINO_SCALE, "idle")`; `apply()` diffs in place; `update(dt)` (`:115`) pumps it. `DinoSprite` (`src/tv/core/DinoSprite.js`) slices a 576×24 sheet. `GameLobbyScene.js:198` does `new PlayerCharacter(p)`, `:272` `card.playEmote(...)`. Cue transport: server emits `S2C.CUE {cue,args}` (`protocol.js:70`); every scene's `onCue` maps `cue==="sfx"`→`AudioManager.cue(args.name)`, `cue==="voice"`→`AudioManager.voice(args.alias)` (e.g. `GameLobbyScene`/`SurviveScene.js:149`). `AudioManager` singleton has `cue/voice/music`, ducking; OGGs live at `public/assets/audio/*`.

### P10-A — Static-PNG character swap (EASY — do first, ships "Cousos in-game")
Goal: replace the dino with a static Couso PNG with **zero protocol changes** (server still just stores a character id).

1. **Assets:** drop `public/assets/characters/couso/{id}.png` (transparent, uniform-sized, feet-aligned) for all 9.
2. **`src/shared/characters.js`** — replace the 8 dino entries with 9 Couso entries. Reuse the existing shape so the server/no-dupes logic is untouched; add one field:
   ```js
   { id:"couso_accidentado", name:"El Accidentado", sprite:"accidentado", tint:"#ffffff" }
   ```
   Keep `sheet` absent/ignored; `tint:"#ffffff"` so true art color shows. `characterById` / `characterColor` keep working (give each a hue in `SHEET_HUE`-equivalent or add a `color` field for the phone pills).
3. **New `src/tv/core/CousoSprite.js`** (mirrors `DinoSprite`'s surface so `PlayerCharacter` barely changes): a `Container` that `Assets.load`s `/assets/characters/couso/{sprite}.png`, holds it in a `Sprite` with `anchor(0.5,1)` (feet at origin), exposes **no-op `setAnim()`** and **`update(dt)`** so the card's calls are safe. ~30 lines.
4. **`src/tv/core/PlayerCharacter.js`** — in `_buildDino` (rename to `_buildAvatar`), branch: if the character has a `sprite`, `new CousoSprite(sprite)`; else fall back to `DinoSprite` (keeps the "?" placeholder + dino path alive). `playEmote` no-ops gracefully (guard already returns if `_dino` lacks anim). **Phone:** `src/phone/screens/characterSelect.js` renders the same roster — point its thumbnail at the PNG.

That's the whole milestone: **9 PNGs + 1 new file + 2 small edits.** No server, no protocol, no audio work required.

### P10-B — Spawn animation + signature sound (MEDIUM — additive)
Spawns are **code tweens on the static PNG**, fired when a card first appears, synced to an SFX cue. Reuse existing tween util `src/tv/core/tween.js` + `Shake.js`.

1. **`PlayerCharacter`** — add `playSpawn(persona)`: a per-persona tween table (scale/position/rotation/alpha + squash, recipes in §3). `GameLobbyScene` already builds the card at `:198` — call `card.playSpawn(p.character)` right after first insert (only on first appearance, not on diff).
2. **Sound, two options — prefer client-local (no server change):**
   - **(Recommended) Client-local:** add `couso_spawn_{persona}` to `CUE` + the OGG at `public/assets/audio/sfx/couso_spawn_{persona}.ogg`; teach `AudioManager.cue` to look up the persona OGG (add a small loaded-buffer SFX path — today `cue` is procedural; add real-OGG playback on the `sfxGain` bus, which also future-proofs every other CUE). `PlayerCharacter.playSpawn` calls `AudioManager.cue("couso_spawn_"+persona)`. Duck handled by routing the voice one-liner through `AudioManager.voice`.
   - **(Alt) Server CUE:** server emits `S2C.CUE {cue:"sfx", args:{name:"couso_spawn_accidentado"}}` on roster join; the existing `onCue` mapping already routes it. Use this only if you want spawn audio centrally sequenced.
3. **One-liner (optional):** play the cloned-voice OGG via `AudioManager.voice` (voice bus already ducks BGM 1.8s) — gate it so 6–8 simultaneous spawns don't stack (queue, or only the local player's).

### P10-C — Per-game Couso hosted intro MP4 (LATER — video)
Plays once in the tutorial/enter scene before a game starts.
1. **Assets:** `public/assets/video/intro_{game}.mp4` (H.264, ≤6s, 1080p), Couso presenting that game.
2. **`src/tv/scenes/TutorialScene.js`** (already AudioManager-wired at `:18`, has `onCue`) — add an optional intro step: create an `HTMLVideoElement` (`muted`, `playsinline`, `preload="auto"`) → Pixi `VideoSource`/`Texture` → `Sprite`, play once, then proceed to the existing tutorial beat. Route any narration through `AudioManager.voice` (not the `<video>` element) to keep the bgm/sfx/voice ducking intact. Respect the existing `SKIP_TUTORIAL` (SALTAR) host action.
3. Target Chromium-class laptop → plain full-frame MP4 (skip transparent video). Only **6 clips**, one per game — not per persona, not per spawn (perf).

**Build order:** P10-A (static swap, blocking for "Cousos in-game") → P10-B (spawn juice) → P10-C (intros). A–B–C are independent; A alone ships the milestone.

---

## 5) ASSET TODO LIST (generation order; ★ = blocking for "Cousos in-game" = P10-A)

**Group 1 — Style + sprites (BLOCKING):**
1. ★ Moodboard `couso_chibi` (Step 0).
2. ★ **9 IDLE sprites** — `couso/{id}.png`, transparent, uniform, feet-aligned. Order: sprite-ready first (Runner, Comunista, Accidentado) to validate the style lock, then the 6 posters through Background-Remover/Inpaint → Image-Reference. **These 9 are the entire P10-A milestone.**

**Group 2 — Extra poses (non-blocking, enables P10-B emotes/states):**
3. Per persona: **celebrate** + **talk** (+ **hurt/dazed** for Accidentado, Chainsaw). ~18–27 frames. Generate with Step C (same seed/style).

**Group 3 — Audio SFX (non-blocking, enables P10-B sound):**
4. **9 spawn SFX** `.ogg` (1–2s mono) per §3 prompts.

**Group 4 — Voice (non-blocking):**
5. Clone Couso voice once (consent-gated).
6. **9 one-liner `.ogg`** in the cloned voice (Eleven v3, Spanish).

**Group 5 — Video (P10-C only, last):**
7. **6 per-game hosted intro MP4s** (≤6s, 1080p) — Couso presents each game.
8. (Optional) hero spawn entrance clips for the 2–3 showpiece personas — only if time/credits allow.

**Totals:** 9 idle ★ + ~18–27 extra poses + 9 SFX + 9 one-liners + 6 intros (+ optional). Re-roll budget: a few hundred Higgsfield credits (lip-sync/i2v ≈ 20–60 credits each; first gen rarely nails identity+lip-sync together).

---

## 6) RISKS, CONSENT, PERF, TOOLING GAP

**Consent / likeness (real):**
- Cloning **Pablo's** voice and rendering his likeness requires his (or the partner's authorized) **explicit OK** — check Higgsfield's consent box on clone. This is a private farewell among close friends, which is the right context, but get the yes on record.
- **Do NOT clone non-consenting third parties** (Marta, Rancaño, Braña, Moris, Amandi, Pruden) — they appear as *named running gags in copy*, never as cloned voices or generated faces. Marta especially: keep her as a name-drop, never a likeness.

**18+ stays loving:** the roast is filthy-absurd-raunchy but **cariñoso**. Couso is the hero of every persona, never the butt of cruelty; jokes punch *with* him (toddler-fast, dazed-but-alive, comunista-reparte) not *at* a vulnerability. Keep slurs/protected-class content out; "judío" persona is a triumphant bar-mitzvah bit (mazel tov, klezmer, dreidel), played as affection, not stereotype-as-insult — keep it warm or cut it.

**Perf budget (one laptop running ws + 6 games + TV):**
- Pack the **9 idle PNGs (+poses) into one shared atlas** → one GPU texture, batched draws (mirror the dino's single-sheet approach).
- **Spawns = transform tweens, not MP4** (decoding 6–8 videos at once on the host would stutter). Prefer transform tweens over filters; the `ColorMatrixFilter`/red-flicker on Chainsaw is the one filtered spawn — keep it to one.
- **MP4 intros: 6 max, once-per-game, H.264 ≤6s.** Route audio through `AudioManager`, not the `<video>` element, to keep ducking. Cap concurrent spawn one-liners (queue / local-player-only) so the voice bus doesn't pile up.
- Sprite PNGs: trim tight, pad uniform; nearest-scale only if you want pixel crunch (the Couso art is smooth vector → use linear).

**Callable-tools gap + Chrome automation:**
- **Callable in-session:** `voice_change`, `dubbing`, `list_voices` (the last may be connector-disabled → re-enable to read your `element` `voice_id`). These operate on a `video_id`/`media_id`, not free text — so they're a **post-process** on a clip you already generated/uploaded.
- **NOT callable here:** `generate_image/video/audio/3d`, `remove_background`, `upscale`, `outpaint`, `motion_control` — all **web-app only**.
- **Chrome can drive the web app:** the browser is connected (`mcp__Claude_in_Chrome__*`). Flow per asset: `navigate(higgsfield.ai/<tool>)` → `file_upload` the reference → `form_input` the prompt (templates in §2) → `find` + click Generate → wait → download. This lets the generation runbook be semi-automated even though the generators aren't MCP tools. The user can also just do it by hand — the prompts are copy-paste ready.

---

**Files P10 touches:** `src/shared/characters.js` (swap roster), **new** `src/tv/core/CousoSprite.js`, `src/tv/core/PlayerCharacter.js` (`_buildAvatar` branch + `playSpawn`), `src/tv/audio/AudioManager.js` (real-OGG SFX path for spawn cues), `src/shared/protocol.js` (add `couso_spawn_*` cues if server-driven), `src/tv/scenes/GameLobbyScene.js` (call `playSpawn` on first insert), `src/tv/scenes/TutorialScene.js` (intro MP4), `src/phone/screens/characterSelect.js` (PNG thumbnails). **Assets:** `public/assets/characters/couso/*.png`, `public/assets/audio/sfx/couso_spawn_*.ogg`, `public/assets/audio/voice/couso_line_*.ogg`, `public/assets/video/intro_*.mp4`.
