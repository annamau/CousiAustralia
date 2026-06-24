# Despedida de Pablo — MUSIC-GEN PROMPT SHEET + CC0 SFX SOURCING LIST

> **Scope.** All music is AI-generated (this sheet) → render → trim to a seamless loop → `ffmpeg -c:a libvorbis -q:a 5` to **OGG Vorbis** (engine spec is OGG-only; MP3 has an inherent edit click). All SFX are **CC0** pulls (this sheet's bottom half). Voices are user-supplied clones — **not covered here**.
>
> **Targets.** Music → `public/assets/audio/music/` · SFX → `public/assets/audio/sfx/`.
>
> **Loop-fatigue rule (from manifest + experience plan).** Any **timed phase** (write / vote / countdown) must ship **≥2 variants** so the engine's no-repeat randomizer has something to rotate. Reveal / scoreboard / win are short and one-shot-ish, so a single bed each is fine. Per game below, the **`_a` / `_b` suffix marks the required ≥2-variant beds**.
>
> **Energy arc to respect** (experience plan §6): warm-up (Portal low) → build → **laugh-peak at games 4–5 (Survive, Bracketeering — biggest, loudest beds)** → heart-finale softens. Tee K.O. is high-energy but the *ceremony after it* drops to a single warm bed — so do NOT over-bombast Tee K.O. into the close.
>
> **Universal generation directives** — append to EVERY prompt below:
> *"Instrumental only, no vocals, no voice, no lyrics. Composed as a seamless loop with matching head and tail and no fade-in/fade-out, no final ritardando or ending hit. Consistent tempo throughout, no tempo drift. Clean stereo mix, no DJ drops, no risers that don't resolve, headroom for a voice-over to sit on top (leave the 1–4 kHz midrange uncluttered). Mixed slightly dry so it loops cleanly."*
>
> **Loop-prep checklist (post-gen, all tracks):** render ~10–20 s longer than the target, find a zero-crossing bar boundary, trim to a whole number of bars, equal-power crossfade the seam (~30–60 ms), confirm the loop is gapless in a player, then encode to OGG.

---

## MUSIC — `public/assets/audio/music/`

### 0. PORTAL / LOBBY — "Farewell Neon Party" (home base, plays between every game)
Pink/cyan/charcoal neon. The warm-up bed and the recurring 7 s interstitial. Kept **low-energy/medium** so it never out-louds the games it sits between.

| Filename | Length | BPM / Mood |
|---|---|---|
| `portal_lobby_a.ogg` | 60–90 s loop | 110–118 BPM · bright nostalgic synthwave, welcoming |
| `portal_lobby_b.ogg` | 60–90 s loop | 110–118 BPM · same kit, more arp-forward (rotation variant for long lobbies) |

**Prompt (`portal_lobby_a`):**
> "An upbeat retro 1980s synthwave / outrun party loop at 114 BPM. Warm analog Juno-style pad, a punchy gated-reverb electronic drum machine, a bright plucky DX7-ish bell synth, a driving but rounded sawtooth bassline, and a hopeful sidechained arpeggio. Celebratory, neon, slightly nostalgic — a house-party-getting-started energy, friendly not aggressive. Pink-and-cyan neon at night. Medium energy, sits underneath people talking and laughing."

**Prompt (`portal_lobby_b`):** same as `_a` but append: *"More arpeggio-led and slightly busier than the main theme, fewer pad swells, so two versions can alternate without sounding identical. Same key, tempo, and instrument palette."*

---

### 1. FIBBAGE — 70s retro lounge (GAME 1, the opener — low barrier, warm-up)
Mustard/brown/old-lace, game-show register. Easygoing groove; this is where the cold room thaws.

| Filename | Length | BPM / Mood | Phase |
|---|---|---|---|
| `fibbage_lobby.ogg` | 40–60 s | 96 BPM · loose Rhodes vamp | pre-round idle |
| `fibbage_write_a.ogg` | 60–80 s | 100 BPM · funky, ticking-clock-but-cozy | **write (timed → variant 1/2)** |
| `fibbage_write_b.ogg` | 60–80 s | 100 BPM · same kit, clavinet-forward | **write (timed → variant 2/2)** |
| `fibbage_vote_a.ogg` | 40–60 s | 104 BPM · suspicious, eyebrow-raised wah | **vote (timed → variant 1/2)** |
| `fibbage_vote_b.ogg` | 40–60 s | 104 BPM · same, more horn stabs | **vote (timed → variant 2/2)** |
| `fibbage_reveal.ogg` | 12–20 s | 100 BPM · cheeky game-show button-music | reveal sting bed |
| `fibbage_scoreboard.ogg` | 20–30 s | 100 BPM · triumphant lounge tag | scoreboard |

**Prompt (`fibbage_write_a`):**
> "A 1970s lounge funk loop at 100 BPM in the style of a vintage TV game-show cue. Warm electric Fender Rhodes chords, a wah-wah clavinet, a slinky upright-funk electric bass, brushed-then-tight drum kit with a tambourine, and a soft muted-trumpet line. Smooth, cheeky, slightly cheesy, retro mustard-and-brown vibe — like the theme to a 1974 panel quiz where everyone is about to lie. Mid energy, groovy and confident."

**Prompt (`fibbage_write_b`):** as `_a` + *"Lead on the wah clavinet instead of Rhodes; thinner pads; alternate take of the same groove, same key and tempo."*

**Prompt (`fibbage_vote_a`):**
> "A 1970s lounge-funk 'who's lying?' interlude at 104 BPM. Same Rhodes-and-clavinet kit as a vintage game show, but tense and suspicious: a walking bass that keeps pausing, muted trumpet stabs, a vibraslap, light bongos, an eyebrow-raised wah guitar. Comedic suspense, mid energy, retro brown-and-mustard."

**Prompt (`fibbage_vote_b`):** as vote_a + *"Lead the horn section harder, drop the bongos; alternate take, same key and tempo."*

**Prompt (`fibbage_reveal`):**
> "A short 1970s game-show reveal/sting fragment at 100 BPM, ~16 seconds, that loops. Triumphant little Rhodes-and-horns flourish with a tambourine and a cheeky descending muted-trumpet wink, like the music under a panel host saying 'and the real answer is…'. Warm, comedic, retro."

**Prompt (`fibbage_scoreboard`):** as reveal + *"Slightly fuller and more celebratory, a satisfied lounge-funk tag for a scoreboard, ~24 seconds, loops."*

---

### 2. SPLIT THE ROOM — Twilight-Zone analog sci-fi (GAME 2, the "thinky" one)
Purple/sea-green/slate, CRT scanlines. Moody, unsettling, lots of space — the music *is* the tension while people make impossible choices.

| Filename | Length | BPM / Mood | Phase |
|---|---|---|---|
| `split_lobby.ogg` | 40–60 s | ~70 BPM · cold drifting pad | idle |
| `split_write_a.ogg` | 70–90 s | 72 BPM · eerie analog pad, slow pulse | **write (timed → 1/2)** |
| `split_write_b.ogg` | 70–90 s | 72 BPM · same, arp-led | **write (timed → 2/2)** |
| `split_vote_a.ogg` | 40–60 s | 80 BPM · rising dread, ticking | **vote (timed → 1/2)** |
| `split_vote_b.ogg` | 40–60 s | 80 BPM · same, heartbeat sub-pulse | **vote (timed → 2/2)** |
| `split_reveal.ogg` | 12–20 s | 80 BPM · suspended-then-resolve sting (the needle swing) | reveal |
| `split_scoreboard.ogg` | 20–30 s | 72 BPM · cool resolving pad | scoreboard |

**Prompt (`split_write_a`):**
> "A moody analog sci-fi ambient loop at 72 BPM, Twilight-Zone / Blade-Runner register. Slow detuned analog synth pads that drift in and out of tune, a lonely sine-wave lead, a slow vintage analog sequencer pulse low in the mix, occasional metallic shimmer and a distant deep sub-bass swell. Cold, suspenseful, purple-and-teal, the feeling of an impossible decision. Low-to-mid energy, lots of space, hypnotic. No drums or only a faint pulse."

**Prompt (`split_write_b`):** as `_a` + *"Lead with a slow evolving 16th-note analog arpeggio instead of pads; same key, tempo and cold mood; alternate take."*

**Prompt (`split_vote_a`):**
> "A moody analog sci-fi suspense loop at 80 BPM, building dread. Detuned pads now joined by a quiet ticking analog pulse and a slow ominous rising synth line, a deep heartbeat-like sub thump, and a faint oscilloscope whine. Tension climbing as votes come in, Twilight-Zone unease, purple-and-slate. Mid energy, eerie, unresolved."

**Prompt (`split_vote_b`):** as vote_a + *"Push the heartbeat sub-pulse to the front, thin out the pads; alternate take, same key and tempo."*

**Prompt (`split_reveal`):**
> "A short analog sci-fi reveal sting, ~16 seconds, loopable, 80 BPM. A suspended dissonant synth pad that swells, then a clean resolving chord with an oscilloscope-sweep whoosh and a soft electronic 'ping' of settling — the sound of a needle swinging and locking. Tense then satisfying, retro-futuristic, purple-teal."

**Prompt (`split_scoreboard`):** as reveal + *"Calmer and resolved, a cool analog pad tag for a scoreboard, ~24 seconds, loops, 72 BPM."*

---

### 3. QUIXORT — hacker-terminal glitch techno (GAME 3, sorting under pressure)
Neon-green-on-black, heaviest CRT, modem/datamosh flavor. Minimal, mechanical, fast, on-theme with the robotic terminal-AI host voice.

| Filename | Length | BPM / Mood | Phase |
|---|---|---|---|
| `quixort_lobby.ogg` | 40–60 s | ~124 BPM · idle terminal hum + modem | idle |
| `quixort_sort_a.ogg` | 70–90 s | 128 BPM · driving minimal glitch-techno | **sort/think (timed → 1/2)** |
| `quixort_sort_b.ogg` | 70–90 s | 128 BPM · same, different glitch pattern | **sort/think (timed → 2/2)** |
| `quixort_reveal.ogg` | 12–20 s | 128 BPM · data-verify sting | reveal |
| `quixort_scoreboard.ogg` | 20–30 s | 124 BPM · clean techno tag | scoreboard |

> Note: Quixort's signature error feedback is the **`glitch_stab` SFX** (sourced below), not a music variant — the bed stays steady under it.

**Prompt (`quixort_sort_a`):**
> "A driving minimal glitch-techno loop at 128 BPM with a retro hacker / dial-up-modem aesthetic. A tight four-on-the-floor electronic kick, crisp glitchy hi-hats, a punchy acid-y resonant bassline, bit-crushed stutter edits, granular modem-handshake noise textures, and a cold arpeggiated blip lead. Mechanical, focused, neon-green-terminal-on-black, the feeling of racing a countdown to sort data. Mid-to-high energy, hypnotic, propulsive."

**Prompt (`quixort_sort_b`):** as `_a` + *"Re-arrange the glitch and bit-crush pattern, swap the lead blip motif, keep the same kick and bassline; alternate take, same key and tempo."*

**Prompt (`quixort_reveal`):**
> "A short glitch-techno 'verifying…' reveal sting, ~16 seconds, loopable, 128 BPM. Rapid data-processing blips and a modem-handshake burst that resolves into a clean confirming synth chord with a digital chime. Mechanical, tense-then-satisfied, retro-terminal neon green."

**Prompt (`quixort_scoreboard`):** as sort_a but *"strip back the glitch, keep a clean steady minimal-techno groove as a scoreboard tag, ~24 seconds, loops, 124 BPM, lower energy."*

---

### 4. SURVIVE THE INTERNET — slowed vaporwave (GAME 4, the LAUGH-PEAK)
Hot-pink/aqua/purple Y2K. Slowed mall-muzak vaporwave. This is the comedic apex — the bed should be **funny-lush and ironic**, the kind of plasticky elevator music that makes the out-of-context Pablo quotes land harder.

| Filename | Length | BPM / Mood | Phase |
|---|---|---|---|
| `survive_lobby.ogg` | 40–60 s | ~70 BPM · dreamy mall ambience | idle |
| `survive_write_a.ogg` | 70–90 s | 68 BPM · pitched-down muzak, woozy | **write (timed → 1/2)** |
| `survive_write_b.ogg` | 70–90 s | 68 BPM · same, sax-forward | **write (timed → 2/2)** |
| `survive_vote_a.ogg` | 40–60 s | 72 BPM · ironic shopping-channel groove | **vote (timed → 1/2)** |
| `survive_vote_b.ogg` | 40–60 s | 72 BPM · same, more cowbell/chime | **vote (timed → 2/2)** |
| `survive_reveal.ogg` | 12–20 s | 70 BPM · dial-up-into-muzak sting | reveal (pairs w/ dial-up gag) |
| `survive_scoreboard.ogg` | 20–30 s | 68 BPM · blissed-out tag | scoreboard |

**Prompt (`survive_write_a`):**
> "A slowed-down vaporwave loop at 68 BPM in the 'mall muzak' / elevator-music style: a pitched-down sampled 1980s smooth-jazz chord progression, lush warm Rhodes and synth strings, a slinky fretless or pitched-down sax lead, a lazy gated drum machine, plenty of tape warble, wow-and-flutter and reverb. Dreamy, plasticky, ironic, nostalgic — hot-pink-and-aqua Y2K shopping-mall-at-3am vibe. Low energy, hazy, funny-sad, loops."

**Prompt (`survive_write_b`):** as `_a` + *"Lead with the pitched-down sax, drop the strings, add more tape warble; alternate take, same key and tempo."*

**Prompt (`survive_vote_a`):**
> "An ironic vaporwave 'home shopping channel' groove at 72 BPM. Slightly more upbeat than the write bed: a cheesy slap-bass-lite, a plinky marimba/FM-bell lead, soft cowbell, a smooth-jazz sax pad, heavy chorus and tape wobble. Plasticky, satirical, glossy and fake-happy, hot-pink Y2K. Mid-low energy, comedic, loops."

**Prompt (`survive_vote_b`):** as vote_a + *"Add a wind-chime/glockenspiel sparkle and an extra cowbell, thin the sax; alternate take, same key and tempo."*

**Prompt (`survive_reveal`):**
> "A short vaporwave reveal sting, ~16 seconds, loopable, 70 BPM. Starts with a brief retro dial-up modem connecting noise that melts into a lush pitched-down smooth-jazz chord and a sparkly FM chime — a webpage 'loading then revealing'. Dreamy, ironic, plasticky, hot-pink-and-aqua. Tape warble throughout."

**Prompt (`survive_scoreboard`):** as write_a + *"More resolved and blissed-out, a warm vaporwave scoreboard tag, ~24 seconds, loops."*

---

### 5. BRACKETEERING — stadium-organ hype (GAME 5, second laugh-peak / loudest)
Orange-red/dodger-blue neon-grid sports arena. Big, loud, dumb fun — head-to-head bracket battles with a hyped commentator. This is the **biggest, brashest bed in the pack.**

| Filename | Length | BPM / Mood | Phase |
|---|---|---|---|
| `bracket_lobby.ogg` | 40–60 s | ~120 BPM · arena warm-up organ | idle |
| `bracket_vote_a.ogg` | 50–70 s | 128 BPM · stadium hype, clap-along | **vote/bet (timed → 1/2)** |
| `bracket_vote_b.ogg` | 50–70 s | 128 BPM · same, brass-led | **vote/bet (timed → 2/2)** |
| `bracket_reveal.ogg` | 12–20 s | 128 BPM · goal-horn matchup sting | reveal |
| `bracket_scoreboard.ogg` | 20–30 s | 124 BPM · victory-lap organ | scoreboard |

**Prompt (`bracket_vote_a`):**
> "A high-energy stadium sports-hype loop at 128 BPM built around a massive Hammond / Wurlitzer ballpark organ playing the classic 'charge!' rally riff. Stomping arena kick and snare, big crowd claps and stomps on the backbeat, a punchy brass section, a rally cowbell, an electric-organ glissando, and an air-horn accent. Loud, dumb, triumphant, head-to-head competition energy, orange-and-blue neon arena. High energy, fist-pumping, loops."

**Prompt (`bracket_vote_b`):** as `_a` + *"Lead with the brass-section fanfare instead of the organ riff, push the crowd stomps harder; alternate take, same key and tempo."*

**Prompt (`bracket_reveal`):**
> "A short stadium matchup reveal sting, ~16 seconds, loopable, 128 BPM. A ballpark-organ 'da-da-da-DAA charge!' flourish, a goal-horn blast, a cymbal crash and a crowd roar swell — the sound of two contenders facing off. Loud, hyped, triumphant, arena."

**Prompt (`bracket_scoreboard`):** as vote_a + *"A victory-lap organ-and-crowd tag for a scoreboard, ~24 seconds, slightly relaxed at 124 BPM, still celebratory, loops."*

---

### 6. TEE K.O. — driving J-rock battle (GAME 6, before the soft ceremony)
Yellow/red/white halftone, anime/comic. Fast, distorted, melodic — a Saturday-morning anime fight theme for the t-shirt gauntlet. High energy, but it's the **last loud thing before the deliberate softening** of the ceremony, so it peaks here and hands off.

| Filename | Length | BPM / Mood | Phase |
|---|---|---|---|
| `teeko_lobby.ogg` | 40–60 s | ~150 BPM · revving anime intro | idle |
| `teeko_draw_a.ogg` | 80–110 s | 160 BPM · driving J-rock, melodic | **draw (timed → 1/2)** |
| `teeko_draw_b.ogg` | 80–110 s | 160 BPM · same, solo-led | **draw (timed → 2/2)** |
| `teeko_vote_a.ogg` | 40–60 s | 168 BPM · frantic battle build | **gauntlet vote (timed → 1/2)** |
| `teeko_vote_b.ogg` | 40–60 s | 168 BPM · same, half-time breakdown | **gauntlet vote (timed → 2/2)** |
| `teeko_reveal.ogg` | 12–20 s | 160 BPM · power-chord finishing-move sting | shirt reveal |
| `teeko_scoreboard.ogg` | 20–30 s | 150 BPM · heroic outro riff (hands off to ceremony) | scoreboard / crown |

**Prompt (`teeko_draw_a`):**
> "A driving, melodic J-rock anime battle theme at 160 BPM, like the opening of a Shonen fighting anime. Fast palm-muted distorted electric guitars, a galloping double-kick rock drum kit, a busy melodic electric-bass, a soaring synth-and-guitar harmony lead with an anime hook, and energetic power-chord stabs. Heroic, hyped, comic-book yellow-and-red, the feeling of powering up to draw your masterpiece. High energy, catchy, loops."

**Prompt (`teeko_draw_b`):** as `_a` + *"Replace the lead hook with a shredding lead-guitar solo, keep the gallop and chord progression; alternate take, same key and tempo."*

**Prompt (`teeko_vote_a`):**
> "A frantic J-rock battle build at 168 BPM. Same anime-fight kit, but more intense: double-kick gallop pushing forward, rising guitar tremolo, a tension-building synth arp, crash-cymbal accents, the feeling of two contenders squaring off before a finishing move. High energy, urgent, comic-book, loops."

**Prompt (`teeko_vote_b`):** as vote_a + *"Drop into a half-time breakdown groove halfway through for contrast, then back to gallop; alternate take, same key and tempo."*

**Prompt (`teeko_reveal`):**
> "A short anime 'finishing move' reveal sting, ~16 seconds, loopable, 160 BPM. A big held distorted power chord, a fast ascending guitar run, a cymbal choke and a triumphant harmonized lead hit — the sound of a special move landing. Heroic, loud, comic-book yellow-and-red."

**Prompt (`teeko_scoreboard`):**
> "A heroic but slightly winding-down J-rock outro riff for a scoreboard/crown moment, ~24 seconds, 150 BPM, loops. Triumphant melodic lead over palm-muted chords, a touch warmer and less frantic than the battle theme — the last loud beat before things go quiet for a heartfelt sendoff. Resolves nicely, leaves room to fade into a tender moment."

---

## SFX SOURCING LIST — `public/assets/audio/sfx/` (all CC0)

> **Format:** download → trim → `ffmpeg -c:a libvorbis -q:a 5 → .ogg`. **Filenames are the engine cue names** from the manifest/juice spec — keep them exact.
> **License discipline (experience plan §0):** the pack has **no credits screen**, so default to **CC0** (public-domain) only — no CC-BY. On Freesound, filter **License = Creative Commons 0**. Kenney packs are CC0 by default. Verify each file's license on its page before committing.
> Primary sources: **Kenney.nl** (CC0 SFX packs), **Freesound.org** (filter CC0), **Pixabay / Mixkit** (royalty-free, no-attribution) as fallbacks.

| Cue / filename | Spec & feel | CC0 source suggestion |
|---|---|---|
| `submit_blip.ogg` | crisp short confirm tick when a player locks an answer (~80–150 ms) | **Kenney – "Interface Sounds"** (`click_*`) or **"UI Audio"** pack — pick a clean single-tone confirm |
| `everyone_in.ogg` | warmer multi-note "all players submitted" chime (~0.5–0.8 s, rising) | **Kenney – "Interface Sounds"** (`confirmation_*` / `question_*`) — a 2–3 note ascending positive |
| `drumroll.ogg` | **2.0–2.5 s** snare drumroll into a soft hit; must hold tension before reveal | **Freesound (CC0)** search "drum roll" — e.g. short orchestral/snare roll; trim to 2.2 s, land the tail on the downbeat. Fallback: **Mixkit "Drum roll"** |
| `reveal_sting.ogg` | bright "ta-da" / casino-win stinger on answer or winner shown (~0.6–1 s) | **Kenney – "Casino Audio"** (jingle/win stings) |
| `correct_ding.ogg` | clean positive "correct!" ding (~0.3–0.5 s) | **Kenney – "Digital Audio"** or **"Interface Sounds"** — a bright positive `confirm`/`coin`-style tone |
| `wrong_buzz.ogg` | harsh negative buzzer — **must be a clearly distinct sample from `correct_ding`** (~0.4–0.6 s) | **Kenney – "Digital Audio"** (`error_*` / low buzz). Pick a low/dissonant tone so it's unmistakably "wrong" vs the ding. Fallback: **Freesound CC0** "wrong buzzer" |
| `vote_tick.ogg` | tiny tick/pop per incoming vote — short, low-fatigue, plays in rapid succession (~50–120 ms) | **Kenney – "UI Audio" / "Interface Sounds"** (`tick`/`tap`/`drop` minimal blip) |
| `countdown_30.ogg` | **30 s tick-tock loop at 136 BPM** (Jeopardy-style thinking-timer), seamless | **Freesound (CC0)** search "clock tick tock loop" / "metronome 136 bpm"; or generate a 136 BPM woodblock tick-tock and loop it. Verify the loop is gapless before encoding. (Do **not** use the actual Jeopardy! theme — not CC0; replicate the *tick-tock* feel only.) |
| `win_fanfare.ogg` | celebratory round/game-winner fanfare (~1.5–2.5 s) | **Kenney – "Casino Audio"** (big win jingle) or **Freesound CC0** "fanfare win" |
| `whoosh_transition.ogg` | fast swoosh for scene/theme change (~0.3–0.6 s) | **Kenney – "Interface Sounds"** (`whoosh`/`swish`) or **Freesound CC0** "whoosh transition" |
| `crowd_ooh.ogg` | small crowd "oooh!" reaction for a brutal roast moment (~1–1.5 s) | **Freesound (CC0)** search "crowd ooh" / "small crowd reaction" — pick a non-stadium, party-sized "oooh". Fallback: CC0 "audience reaction" |
| `glitch_stab.ogg` | sharp digital glitch/error stab for a Quixort wrong placement (~0.2–0.5 s) | **Freesound (CC0)** "glitch" / "error datamosh" or **Kenney – "Sci-Fi Sounds" / "Digital Audio"** (`glitch`/`zap`) |

### SFX sourcing notes
- **One pack, recolored:** Kenney's **"Interface Sounds," "UI Audio," "Digital Audio," "Casino Audio," "Sci-Fi Sounds"** packs (all CC0) cover ~9 of these 12 cues consistently — pulling from one author keeps the UI sound family coherent. Use Freesound CC0 only for the 3 organic/specialty cues (`drumroll`, `countdown_30`, `crowd_ooh`, and optionally `glitch_stab`).
- **`correct_ding` vs `wrong_buzz` must not be confusable** (manifest + juice AC): pick a *bright high consonant* ding and a *low dissonant* buzz; A/B them back-to-back before locking.
- **`countdown_30` and `vote_tick` are the fatigue risks** — they repeat most. Keep them short, clean, and not piercing; the 136 BPM tick-tock should sit *under* the music, not over it.
- **All SFX go to the `SFX` bus** (juice spec bus tree `Master ← BGM ← SFX ← Voice`); they're not ducked, only the **BGM** ducks under the **Voice** bus. So mix SFX a touch hot relative to music but leave them un-compressed.

---

## Delivery summary

- **Music:** 7 tracks/games × the per-game file lists above = **~40 OGG loops** total into `public/assets/audio/music/`. Every **timed phase has its `_a`/`_b` pair** per the loop-fatigue rule.
- **SFX:** **12 CC0 OGG cues** into `public/assets/audio/sfx/`, filenames = exact engine cue names.
- **Not in scope:** cloned voices (user-supplied), the Pablo mascot animation, fonts/shaders/images (separate manifest tracks).
