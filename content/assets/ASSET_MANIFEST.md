# Asset Manifest — Pablo Couso Farewell Roast Pack

> **Purpose:** every asset slot the pack needs, so the build proceeds with **placeholders now** and real assets drop in later. This is a dev/build spec (English); player-facing text is **Spanish** (the game is in Spanish — locked).
>
> **Three asset sources:**
> - 🟦 **PLACEHOLDER** — generic CC0/solid-color/text stand-in we ship now; works fully without real assets.
> - 🟨 **PARTNER** — real Pablo media gathered by the partner (see [PABLO_FACTS_CHECKLIST.md](../PABLO_FACTS_CHECKLIST.md)). Drops into the placeholder slot later.
> - 🟩 **SOURCED** — CC0/OFL asset we pull from a known source (Kenney, Pixabay, OpenGameArt, Google Fonts) — see the asset reconnaissance.
>
> **Folder layout:** `content/assets/placeholders/` (the stand-ins) · `content/assets/voices/` (cloned-voice OGGs) · `content/assets/pablo/` (real Pablo media, partner-filled) · per-game subfolders by `id`.
>
> **Naming:** `<game>__<slot>` e.g. `fibbage__bg`, `portal__logo`. Placeholder file = same name in `placeholders/`.

---

## 0. GLOBAL / SHARED (used by all games)

| Slot | Type | Source | Spec | Notes |
|------|------|--------|------|-------|
| `fonts/heading_*` | font | 🟩 SOURCED | OFL via Google Fonts | Per-theme (see each game). Bundle the .ttf/.woff2. |
| `fonts/body` | font | 🟩 SOURCED | Montserrat OFL | Body text all games. |
| `sfx/submit_blip` | sfx | 🟩 SOURCED | Kenney UI Audio, OGG | player locks an answer |
| `sfx/everyone_in` | sfx | 🟩 SOURCED | Kenney Interface, OGG | all players submitted |
| `sfx/drumroll` | sfx | 🟩 SOURCED | Freesound CC0, OGG, 2–2.5s | before every reveal |
| `sfx/reveal_sting` | sfx | 🟩 SOURCED | Kenney Casino, OGG | answer/winner shown |
| `sfx/correct_ding` | sfx | 🟩 SOURCED | Kenney Digital, OGG | right/point |
| `sfx/wrong_buzz` | sfx | 🟩 SOURCED | Kenney Digital, OGG | wrong — **distinct sample from correct** |
| `sfx/vote_tick` | sfx | 🟩 SOURCED | Kenney UI, OGG | each incoming vote |
| `sfx/countdown_30` | sfx | 🟩 SOURCED | Jeopardy-style 30s tick-tock (136 BPM), OGG loop | timed-thinking phase |
| `sfx/win_fanfare` | sfx | 🟩 SOURCED | Kenney Casino, OGG | round/game winner |
| `sfx/whoosh_transition` | sfx | 🟩 SOURCED | Kenney, OGG | scene/theme change |
| `sfx/crowd_ooh` | sfx | 🟩 SOURCED | Freesound CC0, OGG | brutal roast moment |
| `sfx/glitch_stab` | sfx | 🟩 SOURCED | Freesound CC0, OGG | Quixort error |
| `ui/button_states` | ui | 🟩 SOURCED | Kenney UI Pack, 9-slice | normal/hover/pressed/disabled, recolored per theme |
| `shaders/crt` | shader | 🟩 SOURCED | godotshaders.com CRT (MIT/CC0) | Split the Room + Quixort |
| `shaders/halftone` | shader | 🟩 SOURCED | godotshaders.com halftone (CC0) | Tee K.O. |
| `shaders/scanline_lite` | shader | 🟩 SOURCED | low-opacity, portal baseline | |
| `img/qr_join` | generated | 🟦 PLACEHOLDER→runtime | host generates from live IP | not a static asset |
| `img/group_photo` | image | 🟨 PARTNER | `IMG_GRUPO`, ~1920×1080 | finale/credits |

**Music beds (all 🟩 SOURCED, CC0, OGG seamless loops — Pixabay Music + OpenGameArt CC0; ≥2 variants per timed phase):** see each game.

---

## 1. PORTAL — "Farewell Neon Party" (pink #FF0055 / cyan #00FFCC / charcoal #111111)

| Slot | Type | Source | Spec |
|------|------|--------|------|
| `portal__logo` | image | 🟦 PLACEHOLDER | Neon "DESPEDIDA DE PABLO" wordmark, ~1200×600 PNG transparent. Placeholder = text in Lilita One. |
| `portal__bg` | image | 🟩 SOURCED | CSS/gradient neon bg or Kenney bg, 1920×1080 |
| `portal__heading_font` | font | 🟩 SOURCED | Lilita One / Fredoka (OFL) |
| `portal__music_lobby` | music | 🟩 SOURCED | synthwave/EDM loop, OGG |
| `portal__pablo_mascot` | **animation** | 🟨 PARTNER | **Couso animation — see §8.** Idle loop on the portal. |

Portal is the **"home base" interstitial** between games (5–10s palate-cleanser).

---

## 2. FIBBAGE — 70s retro lounge (mustard #D4AF37 / brown #8B4513 / old-lace #FDF5E6)

| Slot | Type | Source | Spec |
|------|------|--------|------|
| `fibbage__bg` | image | 🟩 SOURCED | wood-panel/retro texture, OpenGameArt CC0, 1920×1080 |
| `fibbage__heading_font` | font | 🟩 SOURCED | Shrikhand (OFL) |
| `fibbage__card` | image | 🟦 PLACEHOLDER | game-show flip card frame, 9-slice |
| `fibbage__music_*` | music | 🟩 SOURCED | lounge funk/Rhodes — lobby/write/vote/reveal/scoreboard, OGG |
| `fibbage__shader` | shader | 🟩 SOURCED | sepia film-grain |
| **Voice lines** | voice | 🟨 PARTNER | Cloned-voice MC lines reading the Fibbage facts/lies (Spanish). See §7. |

Content bank exists: `content/banks/fibbage.json` (to be populated from partner facts).

---

## 3. SPLIT THE ROOM — Twilight-Zone sci-fi (purple #9370DB / sea-green #20B2AA / slate #2F4F4F)

| Slot | Type | Source | Spec |
|------|------|--------|------|
| `split__bg` | image | 🟩 SOURCED | starfield/nebula, Unsplash/OGA, 1920×1080 |
| `split__heading_font` | font | 🟩 SOURCED | Courier Prime (OFL) |
| `split__dial` | image | 🟦 PLACEHOLDER | oscilloscope/needle vote-split meter |
| `split__shader` | shader | 🟩 SOURCED | medium CRT scanlines |
| `split__music_*` | music | 🟩 SOURCED | moody analog sci-fi pads, OGG |
| **Voice lines** | voice | 🟨 PARTNER | MC reads dilemmas in a cloned voice (Spanish). |

Bank: `content/banks/split_the_room.json`.

---

## 4. QUIXORT — hacker terminal (neon green #39FF14 / silver #C0C0C0 / black)

| Slot | Type | Source | Spec |
|------|------|--------|------|
| `quixort__bg` | image | 🟩 SOURCED | terminal black + optional matrix-rain |
| `quixort__heading_font` | font | 🟩 SOURCED | VT323 / Fira Code (OFL) |
| `quixort__block` | image | 🟦 PLACEHOLDER | draggable sortable block, 9-slice terminal style |
| `quixort__shader` | shader | 🟩 SOURCED | heaviest CRT (scanline + chromatic aberration) |
| `quixort__music_*` | music | 🟩 SOURCED | glitch minimal-techno/modem, OGG |
| **Voice (terminal AI)** | voice | 🟨 PARTNER | **The robotic/processed cloned voice lives here** (on-theme). Also TTS-acceptable for system stings ("¡Tiempo!"). |

Bank: `content/banks/quixort.json` — includes the **🟥 real correct-order answer keys** for the roast-ranking lists (partner supplies order).

---

## 5. SURVIVE THE INTERNET — Y2K/vaporwave (hot-pink #FF6AD5 / aqua #42D9C8 / purple)

| Slot | Type | Source | Spec |
|------|------|--------|------|
| `survive__bg` | image | 🟩 SOURCED | Y2K texture (GGBotNet CC0), 1920×1080 |
| `survive__heading_font` | font | 🟩 SOURCED | Comic Neue (OFL) |
| `survive__template_review` | ui | 🟦 PLACEHOLDER | fake review card (stars + title + quote) |
| `survive__template_news` | ui | 🟦 PLACEHOLDER | fake news headline + attributed pull-quote |
| `survive__template_checkin` | ui | 🟦 PLACEHOLDER | fake check-in post |
| `survive__template_crowdfund` | ui | 🟦 PLACEHOLDER | fake fundraiser page |
| `survive__template_photo` | ui | 🟦 PLACEHOLDER | fake photo post (uses a Pablo photo slot) |
| `survive__dialup_gag` | sfx/anim | 🟦 PLACEHOLDER | dial-up loading transition |
| `survive__music_*` | music | 🟩 SOURCED | slowed mall-muzak vaporwave, OGG |
| **Pablo's voice** | voice | 🟨 PARTNER | **KILLER GAG: Pablo's own cloned voice "reads" the out-of-context quotes attributed to him.** |

Bank: `content/banks/survive_the_internet.json`.

---

## 6. BRACKETEERING — sports arena (orange-red #FF4500 / dodger-blue #1E90FF / black neon grid)

| Slot | Type | Source | Spec |
|------|------|--------|------|
| `bracket__bg` | image | 🟩 SOURCED | stadium/arena (Pexels) + neon grid, 1920×1080 |
| `bracket__heading_font` | font | 🟩 SOURCED | Anton (OFL) |
| `bracket__tree` | ui | 🟦 PLACEHOLDER | bracket tree slots (8-answer; 16 for ≥9 players) |
| `bracket__ticker` | ui | 🟦 PLACEHOLDER | sports-ticker scoreboard |
| `bracket__coin` | image | 🟦 PLACEHOLDER | betting coin/chip icon |
| `bracket__music_*` | music | 🟩 SOURCED | stadium-organ hype, OGG |
| **Voice (commentator)** | voice | 🟨 PARTNER | Hyped sports-commentator cloned voice. |

Bank: `content/banks/bracketeering.json` — includes house "filler" answers for small games.

---

## 7. TEE K.O. — anime/comic (yellow #FFFF00 / red #FF0000 / white halftone)

| Slot | Type | Source | Spec |
|------|------|--------|------|
| `teeko__bg` | image | 🟩 SOURCED | action/speed-line bg, OGA CC0 |
| `teeko__heading_font` | font | 🟩 SOURCED | Bangers (OFL) |
| `teeko__shirt_template` | image | 🟦 PLACEHOLDER | blank t-shirt mockup, ~1024×1024, recolorable |
| `teeko__onomatopoeia` | image | 🟦 PLACEHOLDER | "¡POW!" "¡JA!" comic bursts (Spanish) |
| `teeko__shader` | shader | 🟩 SOURCED | halftone-dot (CC0) |
| `teeko__brush_palette` | ui | 🟦 PLACEHOLDER | drawing-canvas brush/color/eraser strip |
| `teeko__music_*` | music | 🟩 SOURCED | driving J-rock battle, OGG |
| `teeko__suggestion_bank` | text | 🟦 PLACEHOLDER | Spanish "dame una idea" prompts (drawing about Pablo) |

Players draw live → no Pablo media required for the core, but the **finale tribute shirt** is the souvenir. Bank: `content/banks/tee_ko.json` (suggestion ideas only).

---

## 7b. VOICE ASSETS (cloned voices) — 🟨 PARTNER + local generation

| Slot | Type | Source | Spec |
|------|------|--------|------|
| `voices/VOZ_PABLO/*` | voice clips | 🟨 PARTNER→generated | Pablo's cloned voice, per-line OGG. The self-incrimination gag. |
| `voices/VOZ_<friend>/*` | voice clips | 🟨 PARTNER→generated | Each friend's cloned voice, per-line OGG. |
| `voices/_refs/` | reference audio | 🟨 PARTNER | The 10–20s **Castilian, in-character** sample per person (input to cloning). |

**Pipeline (offline, pre-party):** reference clips (Castilian!) → clone in **VoiceBox + Qwen3-TTS 1.7B** (fallback engine: Chatterbox Multilingual for es-ES) → write Spanish per-game scripts with per-line emotion instructions → batch-generate (2–3 takes on punchlines) → `ffmpeg -c:a libvorbis` to OGG → drop into `voices/`. See [EXPERIENCE_PLAN_v2.md §6](../plan/EXPERIENCE_PLAN_v2.md).

**Placeholder for now:** ship a single neutral TTS voice (or silent text) so the games are playable before clones exist. Real cloned OGGs swap in per slot.

---

## 8. COUSO ANIMATION (mascot) — 🟨 PARTNER references → we build

The Pablo caricature/mascot that appears in the intro, on roast beats, and stars in the **Australia send-off finale**.

| Slot | Type | Source | Spec |
|------|------|--------|------|
| `pablo_anim/idle` | animation | 🟨 PARTNER refs | Idle loop (portal + lobbies). |
| `pablo_anim/roast_beat` | animation | 🟨 PARTNER refs | Reaction when Pablo is singled out (Moment F). |
| `pablo_anim/australia_finale` | animation | 🟨 PARTNER refs | **The money shot:** Pablo boards a janky plane / surfs to Australia / abducted by a kangaroo. Plays at the ceremony. |
| `pablo_anim/_refs` | photos | 🟨 PARTNER | `REF_PABLO_CARA` (3–5 face angles), `REF_PABLO_CUERPO` (1–2 full-body), exaggerable features list, identity props. |

**Recommended style (fastest + funniest): animated photo cutout** — cut Pablo out of a real photo, rig simple bone/tween animation (mouth flap, plane ride, surf). Godot 4: `AnimationPlayer` + `Skeleton2D`/`Polygon2D` or simple sprite-sheet. Alternatives: meme/South-Park-style caricature, or pixel-art. **Decision pending from partner** (checklist §12).

**Placeholder for now:** a static Pablo silhouette or a stand-in cartoon image, so the finale slot exists and the build can wire it up. Real animation swaps in.

---

## Build order note

Assets are gathered **against the screen inventory** (which defines the slots), and the build proceeds **easiest→hardest game** (Split the Room first per build order). Every 🟨 PARTNER slot has a 🟦 PLACEHOLDER so **no game is blocked** waiting on real Pablo media or voices. See [games-spec] and [EXPERIENCE_PLAN_v2.md](../plan/EXPERIENCE_PLAN_v2.md).
