export const meta = {
  name: 'higgsfield-couso-host-production-analysis',
  description: 'Full analysis: what we can build with Higgsfield to make Despedida de Pablo look like real Jackbox — Couso as animated host, cloned voices, music, video-like art, dynamic funny scripts per game',
  phases: [
    { title: 'Audit', detail: 'Higgsfield capability audit + Fibbage reference video decode' },
    { title: 'PerGame', detail: '6 parallel per-game production specs (Couso host, voice, music, art, dynamic script)' },
    { title: 'Synthesize', detail: 'production roadmap + integration plan + cost/time + risks' },
  ],
}

const REPO = '/Users/andresnavesmauri/Desktop/My_o_My/CousiAustralia/.claude/worktrees/elastic-pasteur-d6017c'

const VISION = [
  "PROJECT: 'Despedida de Pablo' — a Jackbox-style party-game pack (6 games) for Pablo Couso's farewell roast (he moves to Australia). Spanish (Castilian + some Galician), 18+ roast, ~6-8 close guy friends, one laptop (TV) + phones over LAN. Stack: PixiJS TV + Node/ws server + HTML phones. All 6 games are CODE-COMPLETE and playable. The look is a warm flat 'sticker' Jackbox style (no neon, no emoji).",
  "",
  "THE USER'S VISION (this analysis): make it RESEMBLE REAL JACKBOX but with COUSO as the animated host/mascot character who presents and explains each game, does animations/reactions, and stars in video-like intros — built with HIGGSFIELD (the connected AI media MCP) + voice cloning. Specifically: (1) Couso as a recurring animated CHARACTER (caricature) who hosts/explains/reacts; (2) CLONED VOICES — the friends' voices AND Couso's voice — used for narration/host lines; (3) MUSIC like in the reference Fibbage video (a bed per game + stings); (4) IMAGES/ART in the games that feel like you're watching a video (animated intros, reveal art, backgrounds); (5) a DIFFERENT, FUNNY SCRIPT EVERY TIME you play (the host's lines vary per session so it never feels canned).",
  "",
  "REFERENCE: the user shared a 5-min Fibbage 4 gameplay video. Frames decoded show: an animated dark logo intro ('FIBBAGE 4'), player avatars as stone sculptures sliding in with names (Charlie/Calvin/Abby/Anne/Chase/Matt/Lev), a 'Choose Category / WE ARE LEGION / ARTIFACTS' category screen, prompt-with-{blank} screens on animated gradient backgrounds, a green 'THE TRUTH' reveal bar, \"<NAME>'S LIE\" callouts with the avatar, a room-code corner badge, bold kinetic typography, and a continuous upbeat music bed with stingers. THAT polish + motion + music + a host voice is the target.",
  "",
  "HIGGSFIELD MCP (connected this session) documented capabilities: generate_image, generate_video (image->video, text->video), generate_audio (TTS via text2speech_v2 models + music/SFX), generate_3d (image->GLB), models_explore(action:'recommend') to pick a model for a goal, upscale_image/upscale_video, outpaint_image, reframe (video aspect), remove_background, motion_control (recast/puppeteer/motion transfer), virality_predictor, list_voices + voice cloning (custom voices as 'element' voice_ids), voice_change (revoice a video), dubbing (translate+lipsync to another language incl Spanish 'spa'). CAVEAT to call out: in THIS session only the voice subset (list_voices, voice_change, dubbing) surfaced as directly callable tools; generate_image/video/audio are documented by the server but did not surface via tool-search — so the plan must distinguish 'documented platform capability' from 'confirmed-callable right now' and note that image/video/audio generation likely needs the Higgsfield web app or a re-auth, while voice clone + revoice + dub appear callable here.",
  "",
  "GAMES (display name / engine / current TV look): EL COUSON (Fibbage / walnut+mustard, Shrikhand) — lie-and-find-the-truth. DIVIDE A COUSO (Split the Room / indigo+teal, Fredoka) — impossible-dilemma, split the room 50/50. COUS-ORDEN (Quixort / slate+lime, Bungee, terminal vibe) — drag-sort ranked lists (real roast lists about Pablo). SOBREVIVE A COUSO (Survive the Internet / cream+blueberry, Fredoka, retro-web) — twist answers into fake websites; uses 4 REAL Pablo meme photos. LA COUSA MAYOR (Bracketeering / teal+orange, Anton, boxing-arena) — answer->seeded bracket->coin betting->champion. COUSO K.O. (Tee K.O. / cream+tomato, Bangers, comic-ink) — draw shirts, gauntlet vote, heart finale (the FINALE game). There's also a LOBBY/board, per-game lobbies (players center as 'Pablo-dino' avatars), a pre-game TUTORIAL per game, and an Australia send-off CEREMONY (P9, partly built).",
  "",
  "ENGINE INTEGRATION REALITY (so the plan is buildable): the TV is PixiJS. It can render: PNG/JPG images (Pixi Sprite, via Assets.load), VIDEO via a Pixi VideoSource/HTMLVideoElement texture (mp4/webm) — so pre-rendered Higgsfield video CAN play inside a scene. Audio: a WebAudio bus (bgm/sfx/voice gains, ducking) already exists (AudioManager) — it plays ogg/mp3/wav and can route TTS voice clips. So: generated MP4 intros, generated PNG art, generated music loops (ogg/mp3), and generated TTS voice lines (mp3/wav triggered by CUE) all drop into the existing engine. The 'different script every time' = a library of N pre-generated host voice-lines per beat (or per-session TTS) that the server picks from a rotating pool (like the existing commentator_lines / token system).",
].join("\n")

phase('Audit')
const audit = await agent(
  "You are a generative-media producer auditing HIGGSFIELD for a specific project. " + VISION + "\n\n" +
  "TASK: Produce a precise CAPABILITY AUDIT that the per-game specs will build on. Cover:\n" +
  "1) For each thing the user wants — (a) Couso animated host character, (b) cloned voices for the friends + Couso, (c) per-game music beds + stings, (d) video-like in-game art/intros, (e) dynamic-funny-script-every-time — map EXACTLY which Higgsfield model/tool produces it, the input it needs (text prompt / reference image / reference audio), the output format, and whether it's 'confirmed-callable in this session' vs 'documented platform capability (likely needs the web app / re-auth)'. Be honest about the gap: in this session only list_voices / voice_change / dubbing surfaced as callable; generate_image/video/audio are documented but did not surface.\n" +
  "2) The COUSO CHARACTER pipeline options, concretely: (A) generate a Couso caricature IMAGE from reference photos (generate_image with the real Pablo photos as reference) -> then image->video (generate_video) or motion_control/puppeteer to animate him talking/reacting -> export short MP4 clips the Pixi TV plays; (B) a cheaper 2D route: a few static Couso poses (PNG, transparent via remove_background) that the engine animates with code (the existing DinoSprite-style approach) + a TTS voice; (C) a 3D route (generate_3d -> GLB) — assess if worth it. Recommend the route that best matches 'resemble real Jackbox' for THIS team's timeline.\n" +
  "3) VOICE cloning specifics: how to clone the friends' + Couso's voices (reference audio length, the 'element' voice_id model, which text2speech_v2 model for Spanish, Castilian/Galician accent handling), how voice_change could revoice a generated Couso video so HE speaks in HIS cloned voice, and the consent/privacy note (these are real people's voices — flag it).\n" +
  "4) MUSIC + SFX: can generate_audio produce loopable music beds per game theme + stings? Format/length/loop seams. Fallback = the CC0 plan already in the repo.\n" +
  "5) The 'DIFFERENT SCRIPT EVERY TIME' engineering pattern: pre-generate a POOL of host lines per beat (TTS to mp3) that the server rotates (extend the existing commentator_lines/token system), vs live per-session TTS (latency/cost). Recommend.\n" +
  "ALSO decode the Fibbage reference video's STRUCTURE into a reusable 'show format' (intro logo sting -> avatar roll-call -> category pick -> prompt -> answer collection -> reveal bar -> per-player callout -> scoreboard) with approx timings and what's MOTION vs STATIC vs AUDIO at each beat — this becomes the template each Couso-hosted game mimics.\n" +
  "Output ~900-1300 words, structured, concrete, honest about callable-vs-documented. This is the foundation doc.",
  { label: 'capability-audit', phase: 'Audit', effort: 'high' }
)

const AUDIT = typeof audit === 'string' ? audit : JSON.stringify(audit)
log('Capability audit done — fanning out 6 per-game production specs.')

phase('PerGame')
const GAMES = [
  { id: 'fibbage', name: 'EL COUSON', desc: 'Fibbage — invent a believable lie about Pablo, hide it among the false ones, find the truth. Walnut+mustard, Shrikhand, game-show vibe.' },
  { id: 'split_the_room', name: 'DIVIDE A COUSO', desc: 'Split the Room — an impossible dilemma about Pablo; vote SI/NO; you win by splitting the room exactly 50/50. Indigo+teal, Fredoka.' },
  { id: 'quixort', name: 'COUS-ORDEN', desc: 'Quixort — drag-sort REAL ranked lists about Pablo (traumas, who he hates, diseases, ligues, life timeline) least->most. Slate+lime, Bungee, terminal vibe.' },
  { id: 'survive_the_internet', name: 'SOBREVIVE A COUSO', desc: 'Survive the Internet — write something innocent; someone twists it into a fake website (review/news/checkin/crowdfunding/photo); vote the worst humiliation. Uses 4 REAL Pablo meme photos. Cream+blueberry, retro-web.' },
  { id: 'bracketeering', name: 'LA COUSA MAYOR', desc: 'Bracketeering — answer a superlative prompt; answers seed a single-elim BRACKET; the room BETS coins on matchups; a champion is crowned. Teal+orange, Anton, boxing-arena, has a commentator.' },
  { id: 'tee_ko', name: 'COUSO K.O.', desc: 'Tee K.O. — draw two doodles + write two slogans; pieces are dealt to others who BUILD shirts; shirts battle in a gauntlet vote; the champion shirt freezes for the ceremony. THE FINALE game. Cream+tomato, Bangers, comic-ink, heart finale.' },
]

const perGame = await parallel(GAMES.map((g) => () => agent(
  "You are a creative producer writing the HIGGSFIELD PRODUCTION SPEC for ONE game, with Couso as the animated host. " + VISION + "\n\n" +
  "CAPABILITY AUDIT (the shared foundation — follow it; respect callable-vs-documented):\n" + AUDIT + "\n\n" +
  "YOUR GAME: " + g.name + " (" + g.id + ") — " + g.desc + "\n\n" +
  "Write a concrete, buildable production spec for THIS game covering:\n" +
  "1) COUSO-HOSTED INTRO (the 'watching a video' beat): the exact short sequence when the game starts (mirror the Fibbage reference show-format). What Couso says/does, the on-screen art/motion, the music sting. Specify it as producible assets: e.g. '1x Couso caricature MP4 (3-5s) generated via generate_image(reference: real Pablo photos)->generate_video, him doing X; 1x title card PNG; 1x 6-8s music sting'. Give the actual Higgsfield prompt text for each asset (the image prompt, the video/motion prompt, the music prompt).\n" +
  "2) HOST LINES / DYNAMIC SCRIPT: write 8-15 SAMPLE host voice-lines in SPANISH (Couso's voice, funny, roast-toned, on-brand for this game) for the key beats (intro, instructions, mid-game taunt, reveal, scoreboard). These are the rotation pool so it's different every play. Note which beat each line is for. Keep them short (TTS-friendly) and genuinely funny/roasty (18+ but affectionate, the real Couso roast register). Mark any {TOKEN} that the engine fills (e.g. {PABLO}, {WINNER}).\n" +
  "3) IN-GAME ART / VIDEO assets this game needs to feel video-like (beyond the intro): backgrounds, reveal art, per-state flourishes — each as a generate_image or generate_video asset WITH its prompt, and how it drops into the existing PixiJS scene (PNG sprite / MP4 video texture / loop).\n" +
  "4) MUSIC: the per-game bed (mood, BPM, instrumentation, loop length) + 2-3 stings (reveal/win/etc.), each as a generate_audio music prompt. Note the existing AudioManager just needs an ogg/mp3 loop.\n" +
  "5) VOICE: which cloned voice speaks here (Couso for host lines; maybe a friend's cloned voice for a bit), and how voice lines are triggered (server CUE -> AudioManager.voice(alias) plays a pre-generated mp3 from the pool).\n" +
  "6) ASSET CHECKLIST: a tight bulleted list of every asset to generate for this game (type, tool, count, est. effort), so it's a production to-do.\n" +
  "Be specific and FUNNY where it's host copy. ~700-1000 words. Output as readable markdown.",
  { label: 'spec:' + g.id, phase: 'PerGame', effort: 'high' }
)))

phase('Synthesize')
const roadmap = await agent(
  "You are the executive producer. Synthesize the capability audit + 6 per-game specs into ONE production roadmap the user can act on. " + VISION + "\n\n" +
  "CAPABILITY AUDIT:\n" + AUDIT + "\n\n" +
  "PER-GAME SPECS (6):\n" + perGame.map((s, i) => "### " + GAMES[i].name + "\n" + (typeof s === 'string' ? s : JSON.stringify(s))).join("\n\n---\n\n") + "\n\n" +
  "Produce a SINGLE markdown roadmap doc with:\n" +
  "1) EXECUTIVE SUMMARY: in 5-8 sentences, what we CAN build with Higgsfield to make this feel like real Jackbox with Couso as host, and the ONE recommended character pipeline (2D-poses+TTS vs generated-MP4 vs 3D) with the reason.\n" +
  "2) WHAT'S CALLABLE NOW vs WHAT NEEDS THE WEB APP / RE-AUTH: an honest table (voice clone/revoice/dub appear callable here; image/video/music generation are documented but did not surface as callable tools this session — so likely produced in the Higgsfield web app, then dropped into the repo as files). Give the user the exact next action to unblock generation if they want it in-session.\n" +
  "3) THE COUSO CHARACTER BIBLE (short): his look (from the real photos), his 2-4 signature poses/reactions, his voice (cloned), his catchphrases, his comedic register — the consistent character across all 6 games + lobby + ceremony.\n" +
  "4) GLOBAL ASSET MANIFEST: a consolidated table of ALL assets across the 6 games + lobby + ceremony (Couso intro clips, host-line voice pools, music beds, stings, art), grouped by type, with rough counts and a generation order (what to make first for the biggest visual payoff).\n" +
  "5) ENGINE INTEGRATION PLAN: precisely how each asset type plugs into the existing code with the LEAST new code — MP4 via a Pixi video texture in the enter-reveal/tutorial scenes; PNG art via Assets.load sprites; music via AudioManager.music(gid); host voice-lines via a server-side rotation pool (extend commentator_lines/token system) -> CUE -> AudioManager.voice(). Name the files/scenes that would change. Flag that this is a NEW build phase (call it P10: Couso-host media layer) layered on the finished games.\n" +
  "6) DYNAMIC-SCRIPT-EVERY-TIME design: the concrete data model (a host-lines bank per game/beat, tiered, token-filled, no-repeat rotation like the existing banks) so the host feels fresh each session, plus how many lines per beat to generate for good variety.\n" +
  "7) PHASED PLAN with rough EFFORT + COST signals (Higgsfield credits/time order-of-magnitude, not exact): Phase A (voice clones + a Couso character test), Phase B (per-game intros + music), Phase C (host-line pools + dynamic rotation), Phase D (polish/ceremony). \n" +
  "8) RISKS + CONSENT: real-people voice/likeness consent (the friends + Couso), the 18+ roast staying affectionate, asset file-size/perf budget on the TV, and the callable-tools gap.\n" +
  "Make it the doc the user reads to decide what to generate first. Be concrete, honest, and keep the Couso roast spirit. Save nothing — just return the full markdown.",
  { label: 'roadmap', phase: 'Synthesize', effort: 'high' }
)

return { audit, perGame, roadmap, games: GAMES.map(g => g.name) }
