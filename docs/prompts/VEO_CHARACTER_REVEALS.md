# VEO Character Reveals — "The F.A.B.I.O of one Pablo: The Game" (Smash Bros style)

> Three sections: (1) the MASTER TRAILER, (2) the 9 individual REVEALS, (3) the 9 per-character
> WINNER/VICTORY clips (play in-game when that Couso wins the night — drop them at
> `public/assets/video/win_{sprite}.mp4` and the CeremonyScene plays them automatically).

---

## ★ MASTER TRAILER — single VEO prompt (~15s, "everyone is here" finale)

**Game title (on-screen):** "The F.A.B.I.O of one Pablo: The Game"
**Vibe:** epic + funny videogame trailer, Super Smash Bros "everyone is here" energy.
**Note on one-shot generation:** VEO can't fit 9 perfectly-distinct characters in one clip —
this prompt is written so it reads as a *high-energy ensemble montage* that lands on the hero
finale. If a character blurs, that's fine for the montage; the finale lineup is the money shot.
For a polished result, generate this AND your 9 existing reveals, then intercut. If you want
maximum fidelity on the lineup, feed the 9 green-screen Couso PNGs as references.

> **PROMPT (paste into VEO):**
> A bombastic videogame launch trailer, Super Smash Bros "new challengers" energy, ~15 seconds, 16:9.
>
> OPENING (0–2s): black screen, deep bass rumble; the words "9 CHALLENGERS… ONE PABLO" flash and
> shatter. A driving epic orchestral-trap beat kicks in.
>
> RAPID-FIRE MONTAGE (2–9s): a fast, rhythmic montage of NINE comedic cartoon-hero versions of the
> SAME curly-haired, blue-eyed Spanish man, each bursting into frame for under a second with a hard
> whip-cut and a color-flash on the beat — a hyperactive chibi TODDLER sprinting; a smug guy in
> sunglasses raising a cocktail on a sliding sofa; a disco-slasher revving a chainsaw made of pink
> hearts; a sleepy man in plaid pajamas yawning with a cane and mug; a guy in an Israel-flag t-shirt
> hopping with a spinning dreidel; a revolutionary in a blue bandana raising a fist under a red
> hammer-and-sickle flag; an armored KNIGHT charging with a glowing sword and shield; a dazed man
> giving a thumbs-up beside a crashed blue scooter; and a moody figure leaning on a giant glowing
> neon letter "M". Each gets a one-word name-flash in a bold accent color and a punchy clang.
>
> SHOWDOWN (9–12.5s): hard cut to a wide HERO SHOT — all NINE Cousos assembled together in an
> epic group lineup on a rooftop in Gijón, Spain at golden hour (the city, the Asturian coast and
> the Cantabrian sea behind them), striking confident Smash-style poses, capes and flags blowing,
> god-rays and lens flares, a triumphant brass-and-choir swell.
>
> WORLD PULL-OUT FINALE (12.5–15s): the camera ROCKETS upward off the rooftop, the nine heroes
> shrinking below, soaring up through clouds and into space to reveal the spinning Earth; a glowing
> golden arc draws across the globe from GIJÓN, SPAIN all the way down to AUSTRALIA, where the
> camera swoops in to find one tiny lone Couso standing in the red Outback, waving cheerfully with a
> little "g'day" shrug. The huge beveled game logo "The F.A.B.I.O of one Pablo: The Game" SLAMS onto
> the world-view shot with an impact zoom and screen shake, accent-colored and gold-trimmed. A hype
> Spanish male announcer bellows the final line; a small card reads "PRÓXIMAMENTE… EN AUSTRALIA"
> (coming soon… in Australia). Freeze on the logo over the Spain-to-Australia arc, confetti and
> embers raining.
>
> Style: cinematic 3D videogame-trailer render, Smash Bros "everyone is here" grandeur, dramatic
> rim lighting, volumetric haze, fast beat-synced cuts with subtle handheld shake, high contrast,
> bold saturated color, epic orchestral-trap + brass-and-choir score, deep bass impacts on every
> name-flash and the logo slam, a Spanish male hype announcer. Affectionate, raunchy-comedic roast
> tone — a loving send-off, never mean. Consistent face across all nine: curly dark hair, blue eyes.
>
> Announcer final line (hype Spanish, over the world shot): "¡Nueve Pablos… un solo Couso… y se nos va a Australia, cabrones!"

**Build tips for the master trailer**
- VEO's clip ceiling is usually ~8s, so generate this as TWO ~8s gens — (A) opening + montage,
  (B) showdown + world pull-out — and cut them together; or generate the **showdown + Gijón→Australia
  finale alone** (9–15s description) as the hero clip and prepend your 9 existing reveals as the montage.
- For the **Gijón→Australia** geography to read, you can also generate the world-pull-out as its own
  shot ("camera rockets from a Gijón rooftop up to space, a golden arc traces Spain→Australia, swoop
  down to a lone Couso waving in the Outback, logo slam") and composite the lineup onto it.
- Keep the **same logo animation + announcer voice** as the 9 reveals so the whole package feels like
  one game. The 18+ word "cabrones" may get softened by VEO — drop the announcer line in afterward
  with the cloned voice if so.

---

# VEO Character Reveals — the 9 individual reveals (Smash Bros style)

9 character-reveal trailers, one per Couso persona. ~8s each, Smash-Bros-cinematic
reimagining (polished 3D-ish hero render, NOT the flat sprite), with a name slam +
Spanish hype announcer + the character's own one-liner. Spanish (Castilian), 18+ roast.

## The shared formula (every clip = same 5 beats in 8s)
1. **0.0–1.5s — DARK + TEASE.** Black/smoky void, a single rim light. Silhouette or a
   signature prop glints. Bass rumble + a rising whoosh.
2. **1.5–3.5s — ENTRANCE (the persona's signature move).** Hero bursts into frame doing
   their thing. Dynamic camera (push-in / orbit / low hero angle). This is where each
   character differs most.
3. **3.5–5.0s — SIGNATURE POSE + the "VS-flash".** Hero lands a confident pose; a bright
   color-flash in the persona's accent color washes the frame (Smash's "challenger" flash).
4. **5.0–6.5s — NAME SLAM.** Their name SLAMS onto screen in huge bold type (impact zoom +
   screen shake), accent-colored, with a metallic clang. Announcer SHOUTS the name.
5. **6.5–8.0s — ONE-LINER + freeze.** Hero delivers their one-liner to camera; freeze-frame
   on a grin, confetti/embers in the accent color, logo sting.

**Reusable style block (paste at the END of every prompt):**
> Style: cinematic 3D character-reveal trailer, Super Smash Bros "new challenger" energy,
> dramatic rim lighting, shallow depth of field, volumetric haze, punchy camera moves with
> subtle handheld shake, high contrast, bold saturated accent color grade. Aspect 16:9, 8
> seconds. Audio: epic hype orchestral-trap sting, deep bass impact on the name slam, a
> Spanish male hype announcer, and the character's spoken line in a cocky Spanish (Castilian)
> male voice. On-screen name typography: massive, bold, beveled, accent-colored, slams in
> with an impact zoom and screen shake. Tone: affectionate, raunchy, comedic roast — never
> mean. Curly dark hair, blue eyes (consistent face across all characters).

**Tip:** if VEO supports a reference image, feed the matching green-screen Couso PNG
(`public/assets/characters/couso/{sprite}.png`) so the face stays consistent, even though
the render is upgraded to 3D-cinematic. Generate all 9, then top-and-tail to a clean 8s.

---

## 1 · COUSO BEBÉ — "El Renacuajo"  (accent: light blue #7ec8e3)
> A smoky black void. A tiny pair of light-up sneakers blinks in the dark. WHOOSH — a
> hyperactive curly-haired chibi toddler in a blue-and-white sporty kit SPRINTS into frame
> at ridiculous speed, leaving cartoon motion-trails, skids to a hard stop kicking up dust,
> and throws a cocky little dance move. The camera whip-pans to keep up, then snaps to a
> low hero angle. A bright LIGHT-BLUE flash washes the frame. The name **"COUSO BEBÉ"** SLAMS
> in, huge and bold, with a bouncy impact and screen shake; a hype Spanish announcer bellows
> "¡COUSO BEBÉ!". The toddler points at camera, grins, and shouts his line. Freeze-frame on
> the grin with light-blue confetti.
> Spoken line (cocky toddler): "¡Soy el más rápido, cabrones! Couso versión beta… ¡y ya os meto un baile!"
> [+ shared style block]

## 2 · EL CAZADOR — "El Cazatreintañeras"  (accent: amber gold #c99a3b)
> Dim neon-lounge haze, a slow bassline. Sunglasses glint in the dark. A smug curly-haired
> man in an open blue shirt and white trousers SLIDES into frame lounging back as if a sofa
> materialized under him, lowers his sunglasses with one finger, and raises a tall cubata
> (highball) drink — ice clinking. Smooth lateral camera dolly, then a slow push-in on the
> smirk. A warm AMBER-GOLD flash. The name **"EL CAZADOR"** SLAMS in, gold and beveled, with
> a deep clang and shake; announcer shouts "¡EL CAZADOR!". He winks at camera and delivers
> his line, supremely self-satisfied. Freeze on the smirk, gold embers drifting.
> Spoken line (arrogant, lounge-cool): "Sentaos, treintañeras… digo, jugadores. Caza el Cazador, y el cubata lo pago yo."
> [+ shared style block]

## 3 · SEXUAL CHAINSAW MASSACRE — "El Carnicero del Amor"  (accent: blood red #b5302a)
> Total black. A horror-movie string stinger. A pull-cord rips and a chainsaw made of pink
> HEARTS sputters to a menacing rev, lighting a curly-haired man's grinning face from below
> in red. He KICKS through an unseen door and stalks into frame in a disco-slasher pose,
> the heart-chainsaw raised, red light pulsing. Jittery handheld camera, a hard red color
> flicker. A violent BLOOD-RED flash. The name **"SEXUAL CHAINSAW MASSACRE"** SLAMS in,
> dripping horror type, with a chainsaw-rev clang and heavy shake; announcer shouts the name
> with mock dread. He leans into camera, grinning, and delivers his line. Freeze on the
> manic grin, red embers and heart-confetti.
> Spoken line (menacing but comedic): "La noche es mi terreno y las treintañeras mi misión… arrancad motores, hijos de puta."
> [+ shared style block]

## 4 · VIEJOVEN — "El Jubilao"  (accent: muted taupe #9c8f7a)
> A cozy dim void, a faint kettle whistle. Plaid-pajama slippers shuffle into a pool of warm
> light. A curly-haired man in checked blue pajamas shuffles in deliberately slowly leaning
> on a cane, lets out an enormous slow YAWN, and eases into an armchair that slides into
> frame, clutching a steaming mug. Lazy slow camera drift, an over-damped settle. A soft
> TAUPE flash (deadpan, the only un-hype flash). The name **"VIEJOVEN"** SLAMS in (then
> sags a pixel, like it's tired too), with a comedic sad-trombone-tinged clang; announcer
> shouts "¡VIEJOVEN!" with mock-grandiosity. He sips, looks at camera unbothered, and
> delivers his line. Freeze mid-sip under a cozy lamp glow.
> Spoken line (sleepy, grumpy-cozy): "Hoy no salgo, mañana entreno… traedme la manta y callaos ya, coño."
> [+ shared style block]

## 5 · COUSO JUDÍO — "El Elegido"  (accent: royal blue #4a78c9)
> Dark with a single warm spotlight; a klezmer clarinet flourish teases. A curly-haired man
> in a white Israel-flag t-shirt HOPS into frame with a joyful little leap, a dreidel
> spinning beside him, and lands with a triumphant shrug, arms out, "ta-da". Bouncy camera
> follows the hop, then a celebratory orbit. A bright ROYAL-BLUE flash with a "mazel tov"
> sparkle. The name **"COUSO JUDÍO"** SLAMS in, blue and gold-trimmed, with a festive clang
> and a dreidel-whir; announcer shouts "¡COUSO JUDÍO!". He grins, raises a celebratory toast,
> and delivers his line. Freeze on the toast, blue-and-gold confetti raining.
> Spoken line (triumphant, festive): "Cien por cien legendario desde siempre, mecagüen… ¡mazel tov y a beber, coño!"
> [+ shared style block]

## 6 · COMUNISTA — "El Camarada"  (accent: revolutionary red #d44a3a)
> Black with a hard low rim light; a rising Soviet-march brass swell. A curly-haired man in
> a blue bandana RISES dramatically into a low-angle hero shot atop a rocky ridge, a red
> hammer-and-sickle flag unfurling and snapping in the wind behind him, fist thrust to the
> sky. Heroic slow upward crane, the flag billowing. A blazing REVOLUTIONARY-RED flash. The
> name **"COMUNISTA"** SLAMS in, bold constructivist-poster type, with a triumphant brass
> clang and big shake; announcer shouts "¡COMUNISTA!" like a rally. He pumps the fist, looks
> to camera, and delivers his line. Freeze on the fist-pump, the flag mid-snap, red embers.
> Spoken line (triumphant, rallying): "¡Camaradas! El cubata es del PUEBLO… y el último también merece reírse, joder."
> [+ shared style block]

## 7 · THE ACNE WARRIOR — "El Guerrero de la Piel"  (accent: steel blue-grey #8a9bb0)
> Black with a cold blue rim; a metallic sword-unsheathe shing teases. A curly-haired knight
> in shining (slightly acne-speckled) armor CHARGES into frame, raising a glowing "spot
> destroyer" sword and a round shield reading "ACNÉ? DERROTADO". A shine-sweep races down the
> blade. Fast charging camera, a heroic brake into a firm stance. A gleaming STEEL-BLUE flash.
> The name **"THE ACNE WARRIOR"** SLAMS in, epic fantasy-game type, with a sword-clang and a
> shield-bash shake; announcer shouts "¡THE ACNE WARRIOR!". He points the sword at camera and
> delivers his line, valiant. Freeze on the heroic point, sparks raining off the blade.
> Spoken line (valiant, heroic): "¿Acné? Derrotado. ¿Vosotros? Los siguientes, valientes cabrones."
> [+ shared style block]

## 8 · EL ACCIDENTADO — "El Siniestrado"  (accent: bright blue #4b9ec9)
> Black, an engine revving teases. A blue scooter screeches in from the side at high speed,
> WIPES OUT in a comedic skid-and-crash with a dust cloud and flying bandages, and a dazed
> curly-haired man in a blue-and-white kit slides out to sit on the ground — little stars
> spinning over his head, one leg wrapped — and throws a triumphant thumbs-up. Crash-zoom
> then a wobbly dazed camera, then steady. A bright BLUE flash. The name **"EL ACCIDENTADO"**
> SLAMS in, slightly crooked/cracked type, with a metallic crash-clang and shake; announcer
> shouts "¡EL ACCIDENTADO!". He keeps the thumbs-up, grins woozily at camera, and delivers
> his line. Freeze on the thumbs-up, blue confetti and tiny spinning stars.
> Spoken line (dazed but upbeat): "Eh… ¿esto era el juego o la moto? Da igual, sigo vivo, hijos de puta. ¡Vamos!"
> [+ shared style block]

## 9 · M DE MOUSO — "El Misterioso"  (accent: deep purple #9b3bb0)
> Pure black, a moody trip-hop swell and a vinyl scratch tease. A giant neon letter "M"
> flickers to life with an electric buzz, and a curly-haired man leans against it in a cool
> stylish silhouette, slowly turning to camera with a smoldering movie-poster stare. Slow
> elegant dolly and a refined tilt; cinematic film-noir lighting. A rich DEEP-PURPLE flash.
> The name **"M DE MOUSO"** SLAMS in, sleek cinematic title type, with a deep synth-bass clang
> and a neon buzz; announcer intones "M… DE MOUSO" like a movie-trailer voice. He gives a
> single cool nod and delivers his line, dripping with drama. Freeze on the moody stare,
> purple neon haze and slow embers.
> Spoken line (dramatic, trailer-voice cool): "No es una inicial… es identidad. Y vosotros, mis queridos figurantes."
> [+ shared style block]

---

## Production notes
- **Consistency:** keep the same announcer voice + the same name-slam typography/animation
  across all 9 so they read as one roster (Smash does this). The only things that change per
  clip: the entrance action, the accent color grade, the prop, and the spoken line.
- **The 18+ language** (cabrones / coño / hijos de puta) is in the SPOKEN lines — VEO may
  soften or bleep profanity; if so, generate the visual + announcer name-slam in VEO and
  drop the spoken one-liner in afterward using the cloned Couso voice (the game already has
  the `say_phrase` voice pipeline for these exact lines).
- **Length:** if 8s feels rushed for the busier ones (Chainsaw, Accidentado), generate the
  entrance and the name-slam as two 8s gens and cut them together.
- **Set order for a montage:** Bebé → Cazador → Comunista → Judío → Warrior → Accidentado →
  Viejoven → Chainsaw → Mouso (builds energy, ends on the moody drama).

---

# ★ WINNER / VICTORY CLIPS — per character (in-game, plays when this Couso wins the night)

These fire in the CeremonyScene's winner slot when a player wins the whole night. **Drop the
file at `public/assets/video/win_{sprite}.mp4`** (the `{sprite}` ids below) and the game plays it
automatically — no code change. Muted in-game (the game adds the crown/confetti/one-liner around
it), so generate VISUAL-ONLY victory celebrations; on-screen "WINNER / GANADOR" text is optional
(the game already crowns them).

**Spec:** ~4–5s, 16:9, the SAME polished cartoon/3D Smash-style render as the reveals, consistent
curly-dark-hair blue-eyed face. Each is a triumphant VICTORY pose matching that character's
signature move — looping-friendly (start + end on a similar hold so the game can loop it). Bright,
celebratory, gold confetti/embers welcome. Reuse the persona's accent color as the grade.

**Reusable victory style block (paste at the end of each):**
> Style: cinematic victory celebration, Super Smash Bros winner-screen energy, golden hour
> spotlight, confetti and gold embers, dramatic rim light, triumphant orchestral-brass sting,
> shallow depth of field, 16:9, ~5 seconds, character centered facing camera, ends on a held
> victory pose (loop-friendly). Affectionate comedic roast tone. NO spoken dialogue (visual only).

| # | sprite id → file | Winning action (matches their signature) |
|---|---|---|
| 1 | `win_bebe.mp4` | The chibi toddler erupts into a hyperactive victory dance, double fist-pumps, then a cheeky little hip-wiggle, beaming. Confetti. |
| 2 | `win_cazador.mp4` | The sunglasses guy gives a slow smug nod, raises his cubata in a "salud" toast to camera, ice clinking, lounge-cool grin. |
| 3 | `win_chainsaw.mp4` | The disco-slasher revs the pink heart-chainsaw triumphantly over his head with a maniacal-but-comedic grin, red-and-gold confetti. |
| 4 | `win_viejoven.mp4` | The pajama'd man gives a slow, smug golf-clap from his armchair, raises his steaming mug, lets out a satisfied yawn — "won without leaving the sofa." |
| 5 | `win_judio.mp4` | The Israel-flag-tee guy does a joyful celebratory hop, arms thrown up "mazel tov!", the dreidel spinning, confetti raining. |
| 6 | `win_comunista.mp4` | The bandana revolutionary throws a triumphant raised-fist salute, the red hammer-and-sickle flag snapping behind him, heroic low angle, brass swell. |
| 7 | `win_warrior.mp4` | The armored knight raises his glowing "spot destroyer" sword to the sky, bashes the shield once, strikes a valiant hero stance as sparks fly. |
| 8 | `win_accidentado.mp4` | The bandaged guy gives a big wobbly triumphant thumbs-up, does a tiny dazed victory wobble (almost falls, recovers), grins woozily — winning by sheer luck. |
| 9 | `win_mouso.mp4` | The moody figure gives a slow, dramatic theatrical bow toward camera, the giant neon "M" flaring bright behind him, film-noir spotlight, cool half-smile. |

> Tip: keep these SHORTER and looser than the reveals — they may loop in-game while the host reads
> the final standings. A clean 4–5s loop of the victory pose is more useful than a busy one-shot.

---

# ★ GAME-SELECT PREVIEW LOOPS — per game (looping clip on the board's game card)

10-second seamless LOOPS that play on each game's card in the GAME SELECT board. They sell
the game's vibe in a glance, with a Couso acting it out. **Drop at
`public/assets/video/preview_{game}.mp4`** (the `{game}` ids below). Muted in-game (the board
has its own music). LOOP-FRIENDLY: start and end on the same framing/pose so it cycles cleanly.

**Spec:** ~10s, 16:9, seamless loop, the polished cartoon/3D Smash-style render, a curly-dark-
hair blue-eyed Couso featured, each graded in that game's accent palette, NO on-screen text
(the card already shows the game name), NO spoken dialogue (visual + ambient SFX feel only).

**Reusable preview style block (paste at end of each):**
> Style: looping game-preview clip, polished cartoon/3D render, vibrant and playful, the game's
> accent color grade, smooth camera, seamless loop (first and last frame match), 16:9, ~10
> seconds. A curly-haired blue-eyed cartoon "Couso" character featured. Affectionate comedic
> party-game energy. No on-screen text, no spoken dialogue — ambient SFX + mood only.

| game id → file | Game (mechanic) | Loop concept (with a Couso) |
|---|---|---|
| `preview_fibbage.mp4` | **EL COUSÓN** (invent a lie, hide it among the false) | Warm smoky pub-quiz table: a sly Couso (El Cazador, sunglasses) leans into a candlelit table and slides a fake "fact card" across, smirking, as question-mark cards flip and shuffle around him. Gold/brown grade. Loop on the smirk. |
| `preview_split.mp4` | **DIVIDE A COUSO** (impossible dilemma, vote SÍ/NO, split the room) | A Couso (Comunista) stands on a giant glowing scale/seesaw that tips SÍ vs NO; the room behind him splits into two color-coded crowds (teal vs gold) pulling each way while he shrugs, caught in the middle. Navy/teal grade. Loop on the balanced tip. |
| `preview_quixort.mp4` | **COUS-ORDEN** (drag-sort ranked lists least→most) | Vaporwave sorting terminal: a Couso (Bebé, hyperactive) frantically drags glowing ranked blocks up and down a neon ladder, they snap into order with satisfying clicks, scanlines flicker. Lime/rust CRT grade. Loop on the blocks settling. |
| `preview_survive.mp4` | **SOBREVIVE A COUSO** (twist answers into fake websites) | Y2K web desktop: a Couso (Mouso, moody) sits at a chunky old computer as cursed pop-up windows and fake-website cards bloom around him, one twisting his words into a meme; he facepalms. Cream/blue Web-1.0 grade. Loop on the popup bloom. |
| `preview_bracketeering.mp4` | **LA COUSA MAYOR** (bracket + coin betting) | Neon arena: a Couso (Acne Warrior, armored) stands in a boxing-style spotlight as a glowing tournament bracket lights up rung by rung behind him and gold coins rain/stack; he flexes triumphantly. Deep-green/orange arena grade. Loop on the coin shower. |
| `preview_tee_ko.mp4` | **COUSO K.O.** (draw shirts, gauntlet vote, the finale) | Punk screenprint studio: a Couso (Chainsaw, wild grin) slaps a freshly-printed absurd T-shirt onto a press, ink splats in red/cyan halftone, finished shirts fling out on a line; he holds one up like a trophy. Cream/red-cyan riso grade. Loop on the shirt slap. |

> Tips: keep each a TRUE 10s seamless loop (match first/last frame) since it cycles forever on
> the board. Match each clip's accent color to the game's palette (already in the table) so the
> board reads as one cohesive set. If a loop seam is visible, hold a 0.5s static beat at the
> start/end and crossfade in your editor.
