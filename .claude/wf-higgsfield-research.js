export const meta = {
  name: 'higgsfield-game-asset-research-and-couso-personas',
  description: 'Deep research: how to build game sprites/character-art/intro-video/SFX with Higgsfield, + a full design for the 9 Couso personas (abilities, spawn animations, characteristic sounds, per-game intros) in our 18+ guys roast vibe',
  phases: [
    { title: 'Research', detail: '5 parallel research lanes: sprite pipeline, character-from-ref, game intro video, SFX/voice, motion/animation' },
    { title: 'Personas', detail: 'design the 9 Couso personas: ability + spawn anim + signature sound + which game' },
    { title: 'Synthesize', detail: 'one playbook: exact Higgsfield workflow + per-persona spec + engine integration' },
  ],
}

const TODAY = '2026-06-26'

const VIBE = [
  "PROJECT: 'Despedida de Pablo' — a Jackbox-style party-game pack (6 games, all code-complete & playable) for Pablo Couso's farewell roast (moving to Australia). Spanish, 18+ AFFECTIONATE-but-savage ROAST, ~6-8 close GUY friends, one laptop (PixiJS TV) + phones (HTML) over LAN, Node/ws server. The humor is filthy, absurd, raunchy, loving — drunk-Spanish-guys energy. Gijón/Galicia/Australia running gags. Recurring people: Rancaño, Braña, Moris, his sister Marta, Amandi, Pruden.",
  "",
  "WHAT JUST HAPPENED: the partner generated 9 Couso CHARACTER/POSTER images (one persona each). They will REPLACE the current placeholder 'recolored dino' avatars as the real selectable characters. The 9 personas:",
  "1. COUSO BEBÉ / RUNNER — clean chibi cartoon, curly hair, sporty, running pose (sprite-ready).",
  "2. EL CAZADOR ('the 30 year olds hunter') — on a blue sofa, sunglasses, cubata; stats CARISMA/MIRADA/CUBATA/SABIDURÍA/EXPERIENCIA (poster).",
  "3. SEXUAL CHAINSAW MASSACRE — horror movie poster, chainsaw of hearts, 'la noche es mi terreno, las treintañeras mi misión'.",
  "4. VIEJOVEN — in pajamas in an armchair, 'hoy no salgo, mañana entreno', 'reglas del viejoven', 'plan de jubilado' (poster).",
  "5. COUSO JUDÍO — Israel flag tshirt, menorah, dreidel, '100% legendario desde siempre' (poster).",
  "6. COMUNISTA — hammer-and-sickle flag, blue bandana, triumphant mountain pose (sprite-ready).",
  "7. THE ACNE WARRIOR ('guerrero de la piel') — knight with 'spot destroyer' sword + 'acné? derrotado' shield (poster).",
  "8. EL ACCIDENTADO — fallen off a blue moto, bandages, thumbs up, dazed (sprite-ready).",
  "9. M DE MOUSO — moody movie poster, lounging on a giant neon 'M', 'no es inicial, es identidad'.",
  "",
  "THE GOAL (what this research enables): (a) turn these into in-game CHARACTER SPRITES that replace the dinos in character-select + the per-game WAIT/lobby rooms; (b) when a player's Couso SPAWNS in the wait room, play a SPAWN ANIMATION + a CHARACTERISTIC SOUND that matches that persona (e.g. El Accidentado crashes in with a moto skid + crash; Comunista rises with a triumphant brass sting; Cazador slides in with a cubata clink + a smooth bass line); (c) give each persona a per-game ABILITY/flavor; (d) Couso-persona GAME INTROS (short hosted videos presenting/explaining each game).",
  "",
  "TOOLING REALITY (be honest, this matters): HIGGSFIELD is the AI media platform. Its server documents generate_image, generate_video, generate_audio (music+SFX+TTS), generate_3d, motion_control (puppeteer/recast/motion-transfer), remove_background, outpaint_image, reframe, upscale, models_explore. BUT in this Claude session only the VOICE subset is directly callable (voice_change, dubbing, list_voices); the generators did NOT surface as callable tools — so generation happens in the HIGGSFIELD WEB APP (the user can also drive it via a connected Chrome browser). So the research must produce: the EXACT web-app workflow + the EXACT prompts, treating generation as web-app/offline, with voice clone/revoice as the only in-session-scriptable part.",
  "",
  "ENGINE REALITY: TV is PixiJS 8. It renders PNG sprites (Assets.load → Sprite), animated sprite-sheets (existing DinoSprite code-animator does frame-flipping + tint), and MP4 via a Pixi VideoSource/HTMLVideoElement texture. Audio = a WebAudio AudioManager with bgm/sfx/voice buses + ducking (plays ogg/mp3/wav). The character system is server-authoritative (CHARACTERS = array of {id,name,sheet,tint}); players pick one; the TV shows their dino in select + the game-lobby roster (PlayerCharacter card). So a 'Couso character' = a sprite (static PNG or a few-frame sheet) + a name + metadata. Spawn anim + sound = code in the PlayerCharacter card + an AudioManager cue.",
].join("\n")

phase('Research')
const LANES = [
  { key: 'sprite_pipeline', q: "HOW DO PEOPLE MAKE 2D GAME CHARACTER SPRITES WITH HIGGSFIELD (and adjacent AI image tools) in 2026? Research the real workflow: generating a character on a CLEAN/transparent background; getting CONSISTENT character across multiple poses/expressions (reference images, character-reference / consistent-character features, seed locking, image-to-image); making a SPRITE SHEET or a few-frame pose set (idle/talk/celebrate/hurt) from one reference; removing/keying the background to transparent PNG (remove_background, or chroma + tooling); upscaling + cleaning edges; sizing/normalizing for a game. Give the EXACT step-by-step a person follows in the Higgsfield web app (model names where known, the 'reference image' / character-consistency feature, settings), plus the prompt patterns that yield game-ready sprites (flat, clean silhouette, transparent bg, consistent style). Cite how indie devs / tutorials do AI sprite pipelines. Be concrete and current to " + TODAY + "." },
  { key: 'character_from_ref', q: "HOW TO TURN AN EXISTING CHARACTER IMAGE (the partner's 9 Couso drawings) INTO A CONSISTENT, REUSABLE GAME CHARACTER across new poses/expressions with Higgsfield. Focus: image-to-image / character-reference workflows that PRESERVE a given character's face+style while generating NEW poses (idle, talking, celebrating, shocked, sad); how to extract a clean character from a busy POSTER (the poster personas like Cazador/Chainsaw/Mouso have backgrounds+text) — outpaint/crop/regenerate-as-clean-sprite vs background removal; keeping all 9 personas visually a believable 'same guy, different costume'. Exact Higgsfield steps + prompts. Note the gap that only voice tools are callable in-session (so this is web-app)." },
  { key: 'game_intro_video', q: "HOW TO MAKE SHORT ANIMATED GAME-INTRO / HOST videos with Higgsfield (image→video, motion_control puppeteer, talking-head). Research: turning a static character image into a 3-6s animated clip (him talking, pointing, reacting, entering frame); lip-sync options and their limits; combining with a cloned VOICE (voice_change to revoice a generated clip in the character's cloned voice); how to get a LOOPABLE or punchy short clip for a game intro; output formats/length that drop into a Pixi MP4 video texture; the realistic quality bar + cost/time. Exact web-app workflow + prompt patterns for a funny character intro. Current to " + TODAY + "." },
  { key: 'sfx_and_voice', q: "HOW TO GENERATE GAME SOUND EFFECTS + CHARACTER VOICES with Higgsfield generate_audio (and how voice cloning works). Research: generating short SFX one-shots (a moto skid+crash, a brass triumph sting, a cubata/ice clink, a record scratch, a menorah/dreidel whimsy, a knight sword-shing, a sad-trombone) — prompt patterns, length, format, looping; generating short MUSIC stings; VOICE CLONING a real person from 30-90s reference audio → an 'element' voice_id → TTS lines (which is the ONLY part callable in this Claude session via list_voices + voice_change + dubbing). Give the exact approach for: per-persona signature SOUND, and per-persona TTS one-liner in the cloned Couso voice. Note Spanish/Galician handling. Consent flag for real voices." },
  { key: 'motion_animation', q: "BEST PRACTICES for ANIMATING 2D character sprites in a game engine (PixiJS specifically) given AI-generated source art, AND what Higgsfield motion_control (puppeteer/recast/motion-transfer) can add. Research: code-driven sprite animation (a few PNG frames flipped on a timer — the cheap reliable route, like the existing DinoSprite), squash/stretch/bounce entrance tweens, vs AI-generated motion (Higgsfield image→video or motion transfer) baked to a sprite-sheet/MP4; which is right for a SPAWN-IN animation that matches a persona (crash-in, rise-up, slide-in, stagger-in); how to keep it performant on one laptop driving PixiJS. Recommend the pragmatic split (code anim for spawns, AI video for hero intros). PixiJS-specific tips for sprites + video textures + transparent PNGs." },
]

const research = await parallel(LANES.map((L) => () => agent(
  "You are a generative-game-asset researcher. Today is " + TODAY + ". Use WEB SEARCH; cite sources with URLs + the search angle. " + VIBE + "\n\nRESEARCH MANDATE (" + L.key + "):\n" + L.q + "\n\nDeliver ~700-1100 words: concrete, current, with the EXACT step-by-step workflow and prompt patterns a person follows, source URLs, and honest notes on the callable-vs-web-app gap. This feeds a build playbook — be practical, not theoretical.",
  { label: 'research:' + L.key, phase: 'Research', effort: 'high' }
)))

const RESEARCH = LANES.map((L, i) => "## " + L.key + "\n" + (typeof research[i] === 'string' ? research[i] : JSON.stringify(research[i]))).join("\n\n---\n\n")
log('Research done — designing the 9 Couso personas.')

phase('Personas')
const personasDoc = await agent(
  "You are a comedy game designer. " + VIBE + "\n\nRESEARCH FINDINGS (use them to keep every recommendation buildable):\n" + RESEARCH + "\n\n" +
  "DESIGN THE 9 COUSO PERSONAS as playable characters. For EACH of the 9 (Bebé/Runner, El Cazador, Sexual Chainsaw Massacre, Viejoven, Couso Judío, Comunista, The Acne Warrior, El Accidentado, M de Mouso) specify:\n" +
  "1) NAME (the in-game character name, Spanish, funny) + a one-line personality.\n" +
  "2) SPAWN ANIMATION — how this Couso ENTERS the wait-room/roster when picked, matched to the persona (e.g. El Accidentado skids in on the moto and wipes out; Comunista rises triumphantly with a fist; Cazador slides in lounging on the sofa; Viejoven shuffles in slowly yawning; Acne Warrior charges in with sword; Chainsaw kicks the door with a horror zoom; Mouso poses dramatically; Judío does a little hop; Bebé toddles/runs in). Describe it as PixiJS-buildable tweens (squash/stretch, slide, rotate, bounce) so it can be coded with the existing tween engine.\n" +
  "3) SIGNATURE SOUND — the characteristic SFX that plays on spawn (moto skid+crash; brass triumph; cubata ice-clink + smooth bass; old-man yawn + teapot whistle; dreidel spin + 'oy'; sword shing; horror stinger + chainsaw rev; dramatic synth; baby giggle). Give the exact generate_audio prompt for each + length.\n" +
  "4) PER-GAME ABILITY / FLAVOR — a light, FUNNY 'ability' or flavor this persona brings (keep it cosmetic or a tiny scoring/voice-line flavor, NOT a balance-breaker — e.g. Cazador gets extra flirt-themed taunt lines; Accidentado's votes sometimes 'crash'; Viejoven's timer bar yawns; Comunista 'redistributes' a point on the scoreboard as a joke). Make it funny and on-vibe (18+, loving). Note which of the 6 games each persona fits best as a cameo host.\n" +
  "5) A SIGNATURE ONE-LINER (Spanish, cloned-Couso-voice TTS) this persona says on spawn — short, filthy-but-loving, in character.\n" +
  "6) SPRITE NEEDS — what poses/frames to generate for this persona (idle + 1-2 extras) and the exact Higgsfield image prompt to generate a CLEAN game sprite of this persona on a transparent background, consistent with the partner's existing art.\n" +
  "Be specific and genuinely FUNNY (this is the whole point — drunk Spanish guys must lose it). ~1100-1500 words, clean markdown, one section per persona.",
  { label: 'personas', phase: 'Personas', effort: 'high' }
)

phase('Synthesize')
const playbook = await agent(
  "You are the executive producer. Turn the research + persona design into ONE actionable PLAYBOOK. " + VIBE + "\n\nRESEARCH:\n" + RESEARCH + "\n\nPERSONA DESIGN:\n" + (typeof personasDoc === 'string' ? personasDoc : JSON.stringify(personasDoc)) + "\n\n" +
  "Produce a single markdown playbook:\n" +
  "1) EXECUTIVE SUMMARY (6-8 sentences): the exact pipeline to turn the 9 partner images into in-game Couso characters with spawn anims + sounds + intros, and the honest tooling split (web-app generation vs the voice tools callable in-session vs Chrome-driven web app).\n" +
  "2) THE HIGGSFIELD WORKFLOW (step-by-step, web app): how to (a) make a clean transparent sprite from each partner image keeping the same character, (b) generate the extra poses, (c) make a per-persona spawn-intro clip if wanted, (d) generate the per-persona SFX, (e) clone the Couso voice + render the one-liners. Exact order, model/feature names where known, and the prompt templates (reusable, with placeholders).\n" +
  "3) PER-PERSONA QUICK TABLE: persona | sprite prompt (short) | spawn anim (1 line) | SFX prompt (1 line) | one-liner | best game. All 9 rows.\n" +
  "4) ENGINE INTEGRATION (least new code): how the new sprites replace the dino in CHARACTERS (src/shared/characters.js) + the PlayerCharacter card (src/tv/core/PlayerCharacter.js) renders a static/animated Couso PNG instead of a DinoSprite; how the spawn animation hooks the card's entrance; how the signature sound fires (AudioManager.sfx on spawn via a server CUE or client on-spawn); how a per-game Couso intro MP4 plays via a Pixi video texture in the tutorial/enter scene. Name the files. Flag what's a static-PNG swap (easy, do first) vs animated/MP4 (later). Call this P10.\n" +
  "5) ASSET TODO LIST: every asset to generate (9 sprites + N extra poses + 9 SFX + 9 one-liners + optional intro clips), grouped, in generation order, with which are blocking for the 'characters in-game' milestone.\n" +
  "6) RISKS + CONSENT (real voice/likeness), the 18+ stays loving, perf budget (many PNGs + audio on one laptop), and the callable-tools gap + how Chrome could drive the web app.\n" +
  "Concrete, honest, funny where it's copy. The doc the user acts on to start generating + the doc I build the engine P10 from. Return full markdown.",
  { label: 'playbook', phase: 'Synthesize', effort: 'high' }
)

return { research, personasDoc, playbook }
