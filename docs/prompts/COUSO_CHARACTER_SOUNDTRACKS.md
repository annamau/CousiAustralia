# Couso Character Soundtracks — the 9 Signature Stings (music-supervisor bible)

_Each of the 9 recurring Couso personas gets its OWN short signature soundtrack: a tiny, COOL, produced-sounding leitmotif that plays when that character struts into the lobby or when **QUE DIGA ALGO / SAY_PHRASE** fires. **NOT 8-bit. NOT chiptune.** Real genre, real production, the song that'd play when that guy walks in. 18+ drunk-Spanish-guys roast energy, affectionate, swaggy._

> **Scope:** this is a **design doc + ready-to-paste generation prompts ONLY**. No audio is generated here. The human (or Chrome automation) takes each prompt to Suno/Udio, tops-and-tails the loop in Audacity, and drops the OGG into the engine slot named per character below.

---

## How these are wired into the engine (ground truth — don't guess)

I read the actual code so the filenames below are **true drop-in**, not aspirational:

- **`src/shared/characters.js`** — each persona declares a `sound:` cue key. These are the 9 cues you're scoring (exact strings, do not rename):
  `couso_spawn_bebe`, `couso_spawn_cazador`, `couso_spawn_chainsaw`, `couso_spawn_viejoven`, `couso_spawn_judio`, `couso_spawn_comunista`, `couso_spawn_warrior`, `couso_spawn_accidentado`, `couso_spawn_mouso`.
- **`src/tv/audio/AudioManager.js`** — `cue(name)` → `_tryOgg(name)` fetches **`/assets/audio/sfx/{name}.ogg`** first; if present + decoded it plays the real sample, else it falls through to the procedural `_spawnSting()` placeholder. So the moment you drop a real OGG at that path, that persona's entrance upgrades automatically. **No code change required.**
- Playback path: each sting plays through **`sfxGain`** (the SFX bus). The **`voice()`** path ducks BGM to ~22% for the cloned one-liner; spawn stings on the SFX bus do **not** auto-duck BGM, so a sting must be **mix-forward and frequency-focused** to read over the hub loop on its own (see Mix notes per character). Files are normalized on import.

**→ Canonical asset path (drop-in, zero code):** `public/assets/audio/sfx/{cue}.ogg`
e.g. `public/assets/audio/sfx/couso_spawn_cazador.ogg`

**→ Optional cleaner "theme" home (needs a 1-line loader tweak):** if you'd rather file these as character *themes* than SFX, create `public/assets/audio/theme/{slug}.ogg` and point `_tryOgg` (or a new `theme()` helper) at `/assets/audio/theme/`. Recommendation: **use the `sfx/` slot** — it's already wired, and these ARE spawn stings. The `theme/` slot is only worth it if you later want full-length character music elsewhere.

### Shared spec for ALL 9 (so they feel like one family, not nine randoms)
- **Length:** 8–15s, **target ~12s**, **seamlessly loopable**. Intro-less or **quick-in** (the hook IS the downbeat). Loop seam = a bar boundary with the kick on "1", reverb/delay tails trimmed or cross-faded so the wrap is inaudible.
- **Format:** stereo OGG (mono fine), engine normalizes on import — generate a bit hot but **leave headroom (~-3 dB peak)** so the top-and-tail doesn't clip.
- **First 2 seconds = the HOOK.** It must read INSTANTLY as that character across a noisy party room. No slow builds, no 4-bar intros.
- **Sit in a focused band** (each character "owns" a frequency zone below) so it cuts through ducked BGM without a full mix war.
- **No vocals by default** — these loop and stack with the MC voice. Where a shouted Spanish chop is the whole gag (¡COUSO!, mazel tov, oy), it's specified as a **one-shot tag at the top of the loop only**, not a repeating vocal.
- **A faint shared "Couso" DNA** ties them together: a small 2-note motif (down a 4th, e.g. C→G) hidden in each tune's instrumentation — sometimes the bassline, sometimes a horn stab, sometimes a synth pluck. Optional but it's the secret sauce that makes the roster feel composed.

---

# 1 · Couso Bebé / El Renacuajo — `couso_spawn_bebe`
**Persona:** hyperactive curly chibi toddler, runs before he thinks, pure chaos. _"¡Soy el más rápido, cabrones!"_

**Concept (leitmotif):** a sugar-rush double-time groove that literally can't sit still — the music sprints in before the listener's ready, exactly like he does. The hook is a frantic, cute-but-feral synth riff that trips over its own feet.

**Genre & references:** **breakbeat / UK donk-meets-future-bass, cartoon-frantic** — think the kinetic chaos of **Sonic Mania**'s faster zones reimagined as a real produced track, the bounce of **Knife Party "Internet Friends"** drop energy at half the menace, with the candy-melodic top of **Madeon**. Toy-box timbres, but *produced*, never chiptune.

**Spec:**
- **BPM/feel:** 150 (or 75 half-time felt as double-time) — relentless, skippy.
- **Key/mode:** C major, bright and naive; cheeky major-7 stabs.
- **Lead:** plucky detuned super-saw + a "toy xylophone" sampled layer doubling the melody an octave up; rubbery acid-ish 303 bass underneath.
- **Groove:** chopped breakbeat (amen-lite), busy hats, the odd reversed cymbal "whoosh" as he darts.
- **2-sec HOOK:** four fast ascending pluck notes that *overshoot* into a comedic squeak/slide-up, then the breakbeat slams in.
- **Dynamics:** flat-out from bar 1, one micro tape-stop hiccup mid-loop (the "runs before he thinks" stumble) then back to full sprint.
- **Loop:** 2 bars @150 ≈ 3.2s — too short; use **4 bars ≈ 6.4s** or **8 bars ≈ 12.8s** (target). Seam on the downbeat after the stumble resolves.

**Mix notes:** owns the **2–6 kHz** sparkle zone (the toy-xylo cuts over everything) + a tight **80–120 Hz** acid bass blip. Keep low-mids scooped so it doesn't fight BGM bass; brightness is what makes it pop across the room.

```text generation-prompt (Bebé)
Instrumental cartoon breakbeat / future-bounce, ~150 BPM, C major, hyperactive sugar-rush energy. Plucky detuned super-saw lead doubled by a bright toy-xylophone an octave up, rubbery acid 303 bassline, chopped amen-style breakbeat with busy hi-hats and reverse-cymbal whooshes. Cute but feral, comedic, like a chibi toddler sprinting before he thinks. Strong hook in the first 2 seconds: four fast ascending pluck notes that overshoot into a comic pitch-slide squeak, then the drums slam in. One tiny tape-stop hiccup mid-track, then back to full sprint. Clean, modern, produced — NOT chiptune, NOT 8-bit. Instrumental, no vocals, seamless loop, about 12 seconds, mixed bright with sparkle in the 2-6kHz range.
```

---

# 2 · El Cazador — `couso_spawn_cazador`
**Persona:** smug lounge predator, sunglasses indoors, perpetual cubata, _"la noche es mía."_ Seductive, sleazy-cool.

**Concept (leitmotif):** the lights dim and a slinky bassline slides in like he just sat down uninvited at your table. Pure self-satisfied seduction — the musical equivalent of a raised eyebrow over sunglasses.

**Genre & references:** **reggaeton-noir / lounge-trap** — the smoky cool of **Bad Bunny "Yonaguni"** at its most after-hours, the predator-swagger of **The Weeknd "The Hills"** synth-noir, a wink of **Austin Powers** brass-lounge sleaze. Dem-bow groove but dressed in a velvet jacket.

**Spec:**
- **BPM/feel:** 92, head-nod, hips-only.
- **Key/mode:** F minor — sultry, a little dangerous.
- **Lead:** a slow sax/muted-trumpet lounge lick (or warm Rhodes), answered by a deep sine sub.
- **Groove:** soft dembow (reggaeton "tah · ka-tah") with brushed snare and finger-snaps; a glass-clink foley accent ("cubata").
- **2-sec HOOK:** three lazy descending sax notes + a single finger-snap, then the dembow kicks. Instantly "ladies' man enters."
- **Dynamics:** smooth, confident, never rushes; a filtered swell as if he lowers his sunglasses.
- **Loop:** 4 bars @92 ≈ 10.4s (target). Seam after the snap-and-bass resolve on the one.

**Mix notes:** owns the **150–500 Hz** warm low-mid (the seductive Rhodes/sax body) + a clean sub at **50–70 Hz**. The finger-snap/glass-clink lives at **3–5 kHz** to cut through. Keep it un-busy on top so it's pure smolder over ducked BGM.

```text generation-prompt (Cazador)
Instrumental reggaeton-noir / lounge-trap, ~92 BPM, F minor, sultry sleazy after-hours seduction. Slinky muted-trumpet or smoky sax lounge lick over a warm Rhodes, deep sine sub-bass, soft dembow groove with brushed snare, finger-snaps and a glass-clink (cubata) accent. The vibe of a smug ladies'-man predator in sunglasses indoors lowering his shades. Strong hook in the first 2 seconds: three lazy descending sax notes plus one finger-snap, then the dembow drops. Confident, velvet, never rushed, a wink of cheesy lounge brass. Clean modern production, NOT chiptune. Instrumental, no vocals, seamless loop, about 12 seconds, warm low-mids around 150-500Hz with a tight sub.
```

---

# 3 · Sexual Chainsaw Massacre / El Carnicero del Amor — `couso_spawn_chainsaw`
**Persona:** disco-slasher horror-comedy, a chainsaw made of hearts, _"arrancad motores, hijos de puta."_ Menacing but campy.

**Concept (leitmotif):** a horror-disco banger where a roaring chainsaw IS a lead instrument, riding a glittery four-on-the-floor. Genuinely menacing for half a second, then so over-the-top it's hilarious — like a slasher who throws a disco party.

**Genre & references:** **synthwave / horror-disco** — the neon dread of **Carpenter Brut "Turbo Killer"** and **Perturbator**, the Italo-horror pulse of **Goblin (Suspiria)**, glossed with **2000s french-disco** (Justice "Genesis") sheen. Saturated, driving, campy-evil.

**Spec:**
- **BPM/feel:** 128, four-on-the-floor, unrelenting disco-stomp.
- **Key/mode:** E minor (harmonic minor flourishes for that horror-movie bite).
- **Lead:** a gated/saturated saw arp + a **chainsaw-rev synth** (heavily distorted detuned saw pulsing in rhythm) as the signature hook; gated reverb stabs.
- **Groove:** punchy disco kick, off-beat open hats, a heart-beat tom layer (boom-boom) under drops.
- **2-sec HOOK:** a **chainsaw pull-cord rev** (rrring-RRRAAANG) that resolves *in key* into the arp + four-on-floor — the "arrancad motores" gag in sound.
- **Dynamics:** strobing, relentless; one bar where the chainsaw idles (low pulsing) then revs back up.
- **Loop:** 4 bars @128 ≈ 7.5s, or **8 bars ≈ 15s** (cap). Seam on the kick after the rev resolves.

**Mix notes:** owns a **gnarly 300 Hz–1 kHz** mid (the chainsaw saw-buzz is unmistakable there) + disco kick at **60–90 Hz**. Glittery gated-reverb stabs at **5–8 kHz**. The buzz-mid is the identity — keep it forward.

```text generation-prompt (Chainsaw)
Instrumental horror-disco / dark synthwave, ~128 BPM, E minor with harmonic-minor menace, four-on-the-floor disco stomp. A heavily distorted detuned-saw "chainsaw rev" synth as the lead hook, glittery gated-reverb stabs, punchy disco kick, off-beat open hi-hats, a heartbeat tom pulse. Campy slasher energy — menacing for a second then gloriously over-the-top, like a disco-party serial killer revving engines. Strong hook in the first 2 seconds: a chainsaw pull-cord rev (rrring-RRAAANG) that resolves in-key into the arpeggio and the four-on-the-floor beat. One bar where the chainsaw idles, then revs back. Saturated, neon, cinematic, NOT chiptune. Instrumental, no vocals, seamless loop, about 12-15 seconds, gnarly buzzing mids around 300Hz-1kHz forward in the mix.
```

---

# 4 · Viejoven / El Jubilao — `couso_spawn_viejoven`
**Persona:** 30 going on 80, pajamas, _"hoy no salgo, mañana entreno."_ Cozy, lazy, sleepy-funny.

**Concept (leitmotif):** the ONE tune that refuses to hype up — a sleepy, slipper-shuffling lo-fi groove that yawns. Comedic precisely *because* everyone else's theme is a banger and his sounds like a nap. The deadpan of the roster.

**Genre & references:** **lo-fi hip-hop / "study beats" but a joke** — the cozy haze of **Nujabes** / **lofi-girl** loops, the bumbling warmth of an old **Vince Guaraldi (Peanuts)** Rhodes line, slowed to a shuffle. Vinyl crackle, dusty Rhodes, zero urgency.

**Spec:**
- **BPM/feel:** 68, lazy swung shuffle, slightly-behind-the-beat (drunk-sleepy).
- **Key/mode:** Bb major 7 / mellow jazz — pillowy.
- **Lead:** dusty Rhodes/Wurlitzer chord noodle + a single sleepy upright-bass walk; brushed lo-fi drums.
- **Groove:** swung boom-bap with vinyl crackle and a faint clock-tick; an actual **"yawn"-shaped pitch-bend** on a melodica/sax once per loop.
- **2-sec HOOK:** a soft Rhodes "ba-dum… *dah*" that trails off lazily, vinyl crackle blooming under it. Reads "I'm not getting up."
- **Dynamics:** flat, cozy, one tiny snore-like low brass blip mid-loop for the gag.
- **Loop:** 4 bars @68 ≈ 14s (target — at the long end, which suits the unhurried vibe). Seam on the downbeat where the Rhodes resolves; crackle bridges the seam invisibly.

**Mix notes:** owns the **200–800 Hz** woolly low-mid (Rhodes warmth) and soft **8–12 kHz** vinyl-crackle air. Deliberately *no* sharp transients — it should feel quieter/cozier than the others even after normalization (the comedy is in the contrast). Roll off above 12k.

```text generation-prompt (Viejoven)
Instrumental lo-fi hip-hop / cozy jazz-hop, ~68 BPM, Bb major 7, very lazy swung shuffle slightly behind the beat. Dusty Rhodes/Wurlitzer chord noodle, single sleepy upright-bass walk, brushed lo-fi boom-bap drums, warm vinyl crackle, a faint ticking clock. Deadpan-comedy energy: 30-going-on-80 in pajamas who refuses to get hyped — sleepy, slipper-shuffling, unhurried. Add a yawn-shaped pitch-bend on a melodica once, and a tiny snore-like low brass blip for a gag. Strong but mellow hook in the first 2 seconds: a soft Rhodes "ba-dum… dah" that trails off lazily under blooming vinyl crackle. Cozy, dusty, NOT chiptune, NOT energetic. Instrumental, no vocals, seamless loop, about 14 seconds, woolly low-mids 200-800Hz, no sharp transients.
```

---

# 5 · Couso Judío / El Elegido — `couso_spawn_judio`
**Persona:** _"100% legendario,"_ Israel-flag tee, dreidel, bar-mitzvah triumph. _"¡Mazel tov y a beber!"_ Klezmer-joy, celebratory.

**Concept (leitmotif):** an exploding-with-joy klezmer hora that accelerates like the moment they lift the chair at a wedding. Pure celebratory chaos — every entrance is a mazel-tov.

**Genre & references:** **klezmer-trap / festival klezmer** — the soaring clarinet of a classic **freylekh / hora**, the modern bounce of **Golem!** or **The Klezmatics** gone party-EDM, a dash of **balkan-brass (Goran Bregović)** stomp. Clarinet-led, accelerating, hands-in-the-air.

**Spec:**
- **BPM/feel:** 132 and pushing — that hora "getting faster" thrill.
- **Key/mode:** D freygish (Phrygian-dominant) — the unmistakable klezmer color.
- **Lead:** a wailing, bending **klezmer clarinet** doing the signature laugh-cry runs; tuba/accordion oom-pah underneath; optional 808 to modernize.
- **Groove:** fast hora 2-feel (oom-PAH oom-PAH), hand-claps, tambourine; a celebratory cymbal swell.
- **2-sec HOOK:** a rising clarinet glissando trill that bursts into the oom-pah — instantly "the party just leveled up."
- **Dynamics:** accelerating energy, a clap-along break, then full band slam.
- **Optional vocal gag (one-shot at loop top only):** a single shouted **"¡MAZEL TOV!"** or a klezmer **"oy!"** — not repeating.
- **Loop:** 4 bars @132 ≈ 7.3s, or **8 bars ≈ 14.5s** (target) to let the clarinet breathe. Seam after the clarinet phrase lands on the tonic.

**Mix notes:** owns the **1–3 kHz** zone (the clarinet's piercing, joyful cut) + oom-pah tuba at **80–160 Hz**. Claps/tambourine at **4–8 kHz**. The clarinet *is* the identity — keep it bright and forward; it'll slice over any BGM.

```text generation-prompt (Judío)
Instrumental klezmer-trap / festival hora, ~132 BPM accelerating, D Phrygian-dominant (freygish), explosive celebratory joy. Wailing bending klezmer clarinet doing laugh-cry runs as the lead, tuba and accordion oom-pah, hand-claps, tambourine, optional modern 808 kick. The feeling of lifting the chair at a wedding — a mazel-tov bursting in. Strong hook in the first 2 seconds: a rising clarinet glissando trill that bursts into the oom-pah groove. Build into a clap-along break then a full-band slam. Optionally ONE shouted "¡mazel tov!" or a klezmer "oy!" only at the very start, not repeating. Festive, soaring, NOT chiptune. Mostly instrumental, seamless loop, about 14 seconds, bright clarinet forward in the 1-3kHz range over oom-pah bass.
```

---

# 6 · Comunista / El Camarada — `couso_spawn_comunista`
**Persona:** red flag, _"el cubata es del PUEBLO,"_ triumphant revolutionary. Grand, marching, heroic-comic.

**Concept (leitmotif):** a glorious Soviet-anthem march — full brass, choir, snare-roll pomp — played 100% straight so the comedy lands hard. Every entrance is a victory parade for one drunk guy. Heroic, grand, gloriously absurd.

**Genre & references:** **epic Soviet-march / heroic orchestral** — the swelling pomp of the **"Red Army Choir,"** the cinematic brass of **Hans Zimmer**'s heroic mode, the triumphant-comic strut of **"The Internationale"** arranged like a movie trailer. Big, brassy, USSR-poster energy.

**Spec:**
- **BPM/feel:** 108, proud military march, boots-on-cobblestone.
- **Key/mode:** C minor → triumphant Eb major lift (minor pomp resolving to major glory).
- **Lead:** unison **brass section** (trumpets/horns) carrying a noble fanfare; male choir "ahh" pad; deep timpani + marching snare.
- **Groove:** dotted march snare (rat-a-tat), timpani downbeats, cymbal crashes on the lift.
- **2-sec HOOK:** a snare roll → **three rising brass-fanfare notes** landing on a crash — the "¡camaradas!" arrival, unmistakable.
- **Dynamics:** grand and building; a choir swell into the final triumphant brass cadence.
- **Loop:** 4 bars @108 ≈ 8.9s, or **8 bars ≈ 17.8s** → trim to **~14s** (target). Seam on the downbeat crash after the cadence resolves to Eb.

**Mix notes:** owns the **400 Hz–2 kHz** brass-body zone (heroic and present) + timpani at **60–100 Hz** and snare crack at **2–4 kHz**. Choir "ahh" fills **200–600 Hz** behind. It's a wall of pomp — keep brass and snare forward so the grandeur survives BGM ducking.

```text generation-prompt (Comunista)
Instrumental epic Soviet-style military march / heroic orchestral, ~108 BPM, C minor lifting to triumphant Eb major. Unison brass section (trumpets and horns) playing a noble fanfare, male choir "ahh" pad, deep timpani, marching snare with dotted rat-a-tat rhythm, cymbal crashes. Grand, triumphant, played completely straight so it's comically over-the-top — a one-man victory parade, USSR-poster glory. Strong hook in the first 2 seconds: a snare roll into three rising brass-fanfare notes landing on a cymbal crash. Build with a choir swell into a final triumphant brass cadence. Cinematic, pompous, heroic, NOT chiptune. Instrumental, no vocals (choir "ahh" only), seamless loop, about 14 seconds, brass forward in the 400Hz-2kHz range with punchy timpani and snare.
```

---

# 7 · The Acne Warrior — `couso_spawn_warrior`
**Persona:** cartoon knight who defeated acne, _"spot destroyer"_ sword. Epic-fantasy-hero, valiant, a little absurd.

**Concept (leitmotif):** a soaring fantasy-RPG hero theme — the music of a legendary boss kill — composed dead-serious for the noblest of quests: clear skin. Triumphant, valiant, gloriously disproportionate to the stakes.

**Genre & references:** **epic fantasy / cinematic JRPG hero theme** — the heroic sweep of **Final Fantasy "Victory Fanfare" / Nobuo Uematsu**, the trailer-grandeur of **Two Steps From Hell ("Victory")**, the valiant strings-and-horns of a **Skyrim**-style main theme. Strings, horns, choir, hero-on-a-cliff energy.

**Spec:**
- **BPM/feel:** 120, noble and striding, sword-raised-to-the-sky.
- **Key/mode:** D major — classic heroic brightness; a IV–V–I victory cadence.
- **Lead:** sweeping **string section** + soaring French-horn melody; an epic choir swell; a single shining "sword-draw" metallic shimmer (sword unsheathe foley) as a flourish.
- **Groove:** cinematic taikos/orchestral toms, no backbeat — it's a fanfare, not a dance.
- **2-sec HOOK:** a horn-and-string **rising heroic fanfare** (think the instant a quest completes) topped by the bright sword-shimmer. Reads "legendary hero arrives" immediately.
- **Dynamics:** building, climactic, a held triumphant chord with a cymbal/choir bloom.
- **Loop:** 4 bars @120 ≈ 8s, or **8 bars ≈ 16s** → **~14s** (target). Seam on the downbeat where the I-chord resolves and the choir tail is trimmed/cross-faded.

**Mix notes:** owns the **300 Hz–3 kHz** orchestral body (horns + strings, lush and present) + taiko at **70–110 Hz**; the sword-shimmer sparkles at **6–10 kHz**. Big and wide — keep the horn melody forward so the heroism cuts through.

```text generation-prompt (Acne Warrior)
Instrumental epic fantasy / cinematic JRPG hero theme, ~120 BPM, D major, a valiant IV-V-I victory cadence. Sweeping string section, soaring French-horn melody, epic choir swell, cinematic taiko drums and orchestral toms, a bright metallic sword-unsheathe shimmer as a flourish. The triumphant theme of a legendary knight who just won an epic quest — noble, heroic, gloriously over-serious for the stakes. Strong hook in the first 2 seconds: a rising horn-and-string heroic fanfare (quest-complete energy) topped by the sword shimmer. Build to a held triumphant chord with a choir-and-cymbal bloom. Grand, cinematic, like a movie-trailer victory, NOT chiptune. Instrumental, no vocals (epic choir "ahh" only), seamless loop, about 14 seconds, lush horns and strings forward in the 300Hz-3kHz range.
```

---

# 8 · El Accidentado / El Siniestrado — `couso_spawn_accidentado`
**Persona:** fell off his moto, bandaged, thumbs-up, _"sigo vivo."_ Disaster-with-a-happy-ending, comedic.

**Concept (leitmotif):** a track that crashes and recovers — it screeches, stumbles, *almost* falls apart… then nails the landing into an upbeat, thumbs-up groove. The arc of the whole gag in 12 seconds: catastrophe → "I'm fine!"

**Genre & references:** **surf-rock-meets-funk pratfall, Tarantino-cartoon** — the reverb-twang of **Dick Dale "Misirlou"** for the moto skid, the stumble-and-recover comedy of **Benny Hill "Yakety Sax,"** landing in a confident **funk-strut (à la "Pick Up the Pieces")**. Disaster comedy with a victory-lap groove.

**Spec:**
- **BPM/feel:** 138, frantic-then-cocky; a deliberate "trip" in the rhythm.
- **Key/mode:** E minor (skid/tension) resolving to **E major** (thumbs-up). Tension-to-relief in one phrase.
- **Lead:** twangy reverb **surf guitar** doing a screech/dive-bomb (the crash), then a clean **funk guitar + horn stab** for the recovery; crash-cymbal + comedic "boing" as he hits the deck.
- **Groove:** a tumbling tom-fill "wipeout," one beat of silence (the held breath), then a tight funk backbeat struts in.
- **2-sec HOOK:** surf-guitar **dive-bomb screech + crash** (the moto wreck) — instantly recognizable as "he just ate it."
- **Dynamics:** chaos → comedic dead stop → confident funk strut to the end (the thumbs-up).
- **Loop:** 4 bars @138 ≈ 7s, or **8 bars ≈ 14s** (target). Seam carefully: the loop point sits **after** the funk recovery so it reads crash→recover→(loop back to crash) like a running gag.

**Mix notes:** owns **bright 2–5 kHz** twang (surf guitar + horn stabs cut hard) + funk bass at **80–150 Hz**. The crash/boing foley spikes broadband — keep it brief so it punches without smearing. Forward-and-cheeky.

```text generation-prompt (Accidentado)
Instrumental surf-rock-meets-funk comedy, ~138 BPM, E minor resolving to E major. Opens with a twangy heavily-reverbed surf-guitar dive-bomb screech and a crash cymbal (a motorbike wipeout), a tumbling tom-fill, a comedic "boing", one beat of dead silence, then a confident funk strut takes over — clean funk guitar, tight horn stabs, punchy funk bass and backbeat (the thumbs-up recovery). Disaster-with-a-happy-ending comedy: he crashes, almost falls apart, then nails the landing and struts. Strong hook in the first 2 seconds: the surf-guitar dive-bomb screech and crash. Tarantino-cartoon energy, Benny-Hill pratfall to victory-lap funk, NOT chiptune. Instrumental, no vocals, seamless loop, about 14 seconds, bright twangy 2-5kHz guitar and horns forward, structured crash-then-recover so it loops like a running gag.
```

---

# 9 · M de Mouso / El Misterioso — `couso_spawn_mouso`
**Persona:** moody movie-poster icon, _"no es una inicial, es identidad."_ Cinematic, dramatic, enigmatic.

**Concept (leitmotif):** the most *restrained* and coolest of the nine — a brooding, cinematic noir cue, all shadow and reverb, like the title card of a film about a man too mysterious to explain. The opposite of a party theme, which makes it land as the suave one.

**Genre & references:** **neo-noir / dark cinematic trip-hop** — the smoky menace of **Massive Attack "Angel"** / **Portishead**, the moody-icon cool of a **Hans Zimmer "Batman" two-note** stalk-motif, the neon-noir gloss of **The Weeknd**'s darkest intros or a **Blade Runner (Vangelis)** synth haze. Slow, deep, dramatic, untouchably cool.

**Spec:**
- **BPM/feel:** 80, slow and deliberate, head-tilt-in-shadow.
- **Key/mode:** C# minor — brooding, cinematic.
- **Lead:** a **two-note brooding motif** (the "Couso DNA" interval, down a 4th) on deep cello/sub-synth — his signature stalk; sparse film-noir piano; a vast reverb pad.
- **Groove:** slow trip-hop boom-bap, lots of space, a single rim-click; reverse-reverb swells that "appear from the dark."
- **2-sec HOOK:** the **two ominous low notes** + a cinematic riser/whoosh — pure "movie-poster reveal." Reads dramatic and enigmatic before a single beat.
- **Dynamics:** minimal, tense, one dramatic stab/sting that blooms into reverb and decays — mysterious, never resolving fully (keeps you hooked).
- **Loop:** 4 bars @80 ≈ 12s (target). Seam in the reverb tail: cross-fade the pad so the loop feels endless/unresolved, fitting the "identity, not initial" mystique.

**Mix notes:** owns the **deep 40–120 Hz** sub (the two-note motif felt as much as heard) + a lonely **1–2 kHz** piano glint and **8 kHz+** reverb air. Sparse by design — the *space* is the cool. It'll read over BGM precisely because it's dark and uncluttered, not loud.

```text generation-prompt (Mouso)
Instrumental neo-noir / dark cinematic trip-hop, ~80 BPM, C# minor, brooding and enigmatic. A deep two-note stalking motif (descending a fourth) on cello and sub-synth as the signature, sparse film-noir piano glints, a vast reverb pad, slow trip-hop boom-bap with lots of space, a single rim-click, reverse-reverb swells appearing from the dark, a cinematic riser. The coolest, most restrained theme — a mysterious movie-poster icon, all shadow and reverb, untouchably suave. Strong hook in the first 2 seconds: two ominous low notes plus a cinematic whoosh, a movie-trailer reveal. One dramatic sting that blooms into reverb and decays, never fully resolving. Massive Attack / Blade Runner darkness, NOT chiptune. Instrumental, no vocals, seamless loop with a cross-faded reverb tail so it feels endless, about 12 seconds, deep sub 40-120Hz with sparse piano and airy reverb.
```

---

## Tooling reality (read before generating)

**Use Suno or Udio as the generation target.** They're the strongest tools for short, *produced-sounding* loops with genre control and they accept the prose+structure prompts above directly:
- **Suno** (suno.com) — paste the prompt into the style/description box, **toggle "Instrumental" ON** (so it won't add vocals), generate a couple of variations per character, keep the best. For the gag vocal tags (Bebé/Judío), either accept Suno's instrumental and add the shout as a separate one-shot in Audacity, or leave Instrumental off and put the single Spanish word in the lyrics box at the very top only.
- **Udio** (udio.com) — similar; its prompt-strength + manual-mode controls give tighter genre adherence. Generate ~32s, then crop the cleanest ~12s loopable window.
- **Why not Higgsfield:** Higgsfield's standalone music model is **walled off** — not usable for general SFX/character-theme generation from this workflow (only its voice clone/revoice/dub subset is scriptable, and that's for the cloned-Couso *spoken* one-liners, not music). Don't try to route these through Higgsfield.

**CC0 / royalty-free fallback** (if you'd rather not generate): hand-pick a clip per character from
- **Incompetech** (incompetech.com, Kevin MacLeod, CC-BY) — huge genre coverage; great for the Comunista march, Acne Warrior epic, Cazador lounge.
- **Freesound** (freesound.org, filter CC0) — loops + the foley one-shots (chainsaw rev, sword draw, glass clink, surf screech, finger snaps).
- **Pixabay Music / FreePD** (pixabay.com, CC0) — clean instrumental loops, no attribution.
Match by genre tag, then top-and-tail to ~12s. (CC-BY needs a credit line in the repo if you ship it.)

**Post-processing (every character, in Audacity):**
1. Import the generated/sourced clip.
2. Find a clean **bar boundary** for the loop; trim to **~12s** (8–15s range). Put the **downbeat on sample 0** so the first 2s hook hits instantly.
3. **Seamless loop:** either a tiny **cross-fade** of the tail into the head, or trim exactly on the kick and let reverb tails ring into the next loop (for Mouso/Viejoven, cross-fade the pad/crackle; for percussive ones, hard-cut on the kick).
4. Leave **~-3 dB headroom** (engine normalizes on import — don't pre-clip).
5. **Export → OGG Vorbis** (quality ~5–6 is plenty for a 12s sting).

## File / engine note (drop-in checklist)

- These are short, ~12s, **seamlessly looping character-theme OGGs** — one per persona.
- **Canonical drop-in path (zero code):** `public/assets/audio/sfx/{cue}.ogg`, where `{cue}` is the persona's `sound` key from `src/shared/characters.js`. The 9 files:

  | Persona | `sound` cue | File to create |
  |---|---|---|
  | Couso Bebé / El Renacuajo | `couso_spawn_bebe` | `public/assets/audio/sfx/couso_spawn_bebe.ogg` |
  | El Cazador | `couso_spawn_cazador` | `public/assets/audio/sfx/couso_spawn_cazador.ogg` |
  | Sexual Chainsaw Massacre | `couso_spawn_chainsaw` | `public/assets/audio/sfx/couso_spawn_chainsaw.ogg` |
  | Viejoven / El Jubilao | `couso_spawn_viejoven` | `public/assets/audio/sfx/couso_spawn_viejoven.ogg` |
  | Couso Judío / El Elegido | `couso_spawn_judio` | `public/assets/audio/sfx/couso_spawn_judio.ogg` |
  | Comunista / El Camarada | `couso_spawn_comunista` | `public/assets/audio/sfx/couso_spawn_comunista.ogg` |
  | The Acne Warrior | `couso_spawn_warrior` | `public/assets/audio/sfx/couso_spawn_warrior.ogg` |
  | El Accidentado / El Siniestrado | `couso_spawn_accidentado` | `public/assets/audio/sfx/couso_spawn_accidentado.ogg` |
  | M de Mouso / El Misterioso | `couso_spawn_mouso` | `public/assets/audio/sfx/couso_spawn_mouso.ogg` |

- `AudioManager.cue()` already prefers a real OGG via `_tryOgg()`; the moment a file exists at that path it **replaces the procedural placeholder automatically** — no code edit, just drop the file and reload.
- **Optional `theme/` slot (cleaner naming, tiny code change):** if you'd rather these live as `public/assets/audio/theme/{slug}.ogg` (e.g. `theme/cazador.ogg`), add `/assets/audio/theme/` as a lookup in `_tryOgg` (or add a small `theme(slug)` helper). Recommended only if you later add longer character music; otherwise the `sfx/` slot is the path of least resistance.
- Since these play on the SFX bus (no auto-duck), trust the per-character **Mix notes** — each owns a distinct frequency zone so all 9 read clearly over the ducked hub BGM and over each other in a loud room.
