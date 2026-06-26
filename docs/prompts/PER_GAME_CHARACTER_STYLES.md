# PER-GAME CHARACTER STYLES — "Despedida de Pablo"
### Re-styling the 9 Couso personas into each of the 6 game worlds (Nano Banana / Gemini img2img bible)

> **What this is.** The pack has **9 recurring Couso personas** (the same character, different costume) and **6 games**, each game with its own *world* (palette + font + vibe). This doc defines **6 per-game visual STYLE directions** and gives the **exact Nano Banana img2img prompts** to re-render *every persona × every game* (= **54 sprites**) so each Couso looks like he was drawn *for that game's universe* — while still reading as one coherent pack.
>
> **You generate NOTHING here.** This is a design doc + prompt list. You (the user) run the prompts in Nano Banana yourself, feeding the existing green-screen persona PNG as the img2img reference.
>
> **Hard baseline that NEVER changes** (all 6 styles keep this — it's the pack DNA and the pipeline contract):
> - **Thick black ink outlines** (the sticker look). Bold flat fills. Curly dark hair, blue eyes — the *same face*.
> - **Full body, centered, single isolated character.**
> - **Solid pure green `#00FF00` chroma background**, **no shadow, no text, no banner/ribbon/title.**
> - We are varying the **STYLE TREATMENT painted on top of the character** — the color grade, shading, texture/grain, and rendering — *not* abandoning the flat-sticker silhouette. Think of it as the same sticker run through a different *print process* per game.
>
> **The contract reasoning** (so you don't over-stylize): the engine's `CousoSprite` (`src/tv/core/CousoSprite.js`) and phone `cousoThumb` load `/assets/characters/couso/{sprite}.png`, key the cutout off green, and render it small-to-medium across a room. So the treatment must **survive background-removal** (no green spill into the art, keep a clean ink edge against the green) and **read at ~200px tall** (no fine filigree that mushes; keep shapes chunky). Every clause below is written with that in mind.

---

## How the 6 worlds map (source of truth — do not invent palettes)

| Game (pun name) | Engine id | World palette | Display font | Vibe anchor |
|---|---|---|---|---|
| **EL COUSÓN** (Fibbage) | `fibbage` | bg `#3a2417` brown · gold `#e0a52e` · burnt-orange `#c0532b` | Shrikhand | smoky pub quiz, chalkboard, a liar's tells |
| **DIVIDE A COUSO** (Split the Room) | `split` | bg `#1f2740` navy · teal `#3fa89b` · gold `#e8b04b` | Fredoka | courtroom/debate, scales, split down the middle |
| **COUS-ORDEN** (Quixort) | `quixort` | bg `#23282b` slate · lime `#c4d84a` · rust `#cf6a4a` · mono body | Bungee | TERMINAL / cyberpunk / vaporwave sorting-machine |
| **SOBREVIVE A COUSO** (Survive) | `survive` | **light** bg `#e9e2d0` cream · blue `#3f6db0` · pink `#c2476b` | Fredoka | early-2000s web, browser chrome, Web 1.0 memes |
| **LA COUSA MAYOR** (Bracketeering) | `bracketeering` | bg `#10403b` deep green · orange `#ef7d34` · yellow `#f4d35e` | Anton | boxing / sports-betting arena, championship hype |
| **COUSO K.O.** (Tee K.O.) | `tee_ko` | **light** bg `#f4ecd8` cream · red `#e2533b` · cyan `#3aa0c4` · ink | Bangers | punk DIY screenprint, comic halftone, t-shirt graphic |

The **9 personas** (sprite ids — the recurring cast):
`bebe` · `cazador` · `chainsaw` · `viejoven` · `judio` · `comunista` · `warrior` · `accidentado` · `mouso`

---

# PART A — The 6 style directions

Each section: the **named style**, a short **treatment description** (what changes vs. the flat base), and a reusable **STYLE CLAUSE** — the exact text block you paste into every prompt for that game. The clauses are written to be *additive*: they sit on top of the persona base description and the fixed baseline tail, and they each end by re-asserting the non-negotiables so Nano Banana doesn't wander.

> **Restraint rule (read once, applies to all 6):** the world palette **grades** the character — it tints the lighting, the shadows, the rim — it does **not** repaint his identity colors into mush. Pablo's blue shirt stays blue; the comunista flag stays red. The game's accent colors live in the **lighting, the shading, the grain, and a faint colored rim**, not in a costume swap. If a clause ever fights the persona's defining prop (e.g. the heart-chainsaw, the Israel tee, the red flag), the **prop and identity win** — keep them legible.

---

## A1 · EL COUSÓN (Fibbage) = **SMOKY PUB-QUIZ STORYBOOK**

**Treatment.** Warm, candle-lit, slightly *aged paper* version of the sticker. Keep the thick black ink, but warm every black toward a deep walnut-brown and let the fills glow like they're under a pub's tungsten bulb — a soft gold key light from above-left, a burnt-orange bounce on the shadow side. Add a faint vignette of warm grain (like a printed quiz card or a beer-stained coaster) *inside the character only*, never on the green. Shading is **soft cel** (one warm mid-tone + one gold highlight), giving it a cozy hand-illustrated "story" feel — the kind of cheeky character you'd find on a chalkboard-trivia flyer. A subtle chalk-dusty edge on the outline sells the chalkboard world without adding texture noise that would break bg-removal.

**STYLE CLAUSE (paste verbatim):**
```
STYLE: warm smoky pub-quiz storybook illustration. Tungsten candle-lit color grade — soft gold key light from upper-left, burnt-orange bounce in the shadows, every black warmed toward deep walnut-brown #3a2417. Soft two-step cel shading (one warm amber midtone + one gold highlight), cozy hand-illustrated trivia-card feel, faint warm paper grain INSIDE the character silhouette only. Gold #e0a52e and burnt-orange #c0532b live in the lighting and rim only — keep the persona's own colors and props true. Mood: charming bar-trivia rogue. Keep thick black-brown ink outlines and the flat sticker silhouette.
```

---

## A2 · DIVIDE A COUSO (Split the Room) = **COURTROOM TWO-TONE / SPLIT-LIGHT**

**Treatment.** A dramatic, debate-stage version: the character is lit from **two opposing sides** — cool teal from the left ("NO" faction), warm gold from the right ("SÍ" faction) — meeting in a crisp line near the center of the body, echoing the game's split-the-room mechanic. Keep the ink thick and clean; deepen blacks toward navy. Shading is **hard cel** (sharp light/shadow boundary, no soft gradient) so the two-tone split reads instantly even at small size — like a poster for a courtroom drama. A thin teal rim on one edge and a thin gold rim on the other. The overall grade is cool, composed, a little judicial; high contrast, very "two sides of an argument."

**STYLE CLAUSE (paste verbatim):**
```
STYLE: dramatic courtroom-debate split-lighting. The character is lit from two opposing sides that meet in a crisp vertical line down the middle of the body — cool TEAL #3fa89b rim and shading on the LEFT half, warm GOLD #e8b04b rim and shading on the RIGHT half. Hard-edged cel shading (sharp light/shadow boundary, no gradients), high contrast, navy-deepened blacks (#1f2740 darks). Composed, judicial, poster-like mood — "two sides of an argument." Teal and gold appear only as the two rim/shadow tones; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette.
```

---

## A3 · COUS-ORDEN (Quixort) = **VAPORWAVE SORTING-TERMINAL**

**Treatment.** The most distinct of the six — the character is rendered as if **booted on a CRT terminal / cyberpunk sorting-machine display**. Keep the thick ink, but treat the fills with a cool slate-green monitor grade and add **lime-green data-terminal rim light** plus a thin **rust offset** on the opposite edge (a soft RGB-split / chromatic-aberration on the outline, very subtle, like an old VHS/CRT). A faint **scanline** texture and a whisper of **glitch displacement** on the silhouette edge — *kept minimal so the green-key edge stays clean*. Shading is flat-with-emissive: shadows go cool slate, highlights go lime, as if the only light source is the monitor itself. Vaporwave but industrial — a sorting-machine UI, not a pink-sunset cliché. Think "character.exe loaded."

**STYLE CLAUSE (paste verbatim):**
```
STYLE: vaporwave sorting-terminal / CRT-cyberpunk render. The character looks displayed on a dark slate monitor (#23282b grade) — cool slate shadows, LIME #c4d84a emissive rim light as if lit only by the screen, a thin RUST #cf6a4a offset on the opposite edge (subtle RGB-split / chromatic aberration on the outline). Faint horizontal CRT scanlines and a whisper of glitch displacement on the silhouette edge — keep it minimal and the outer edge crisp. Flat fills with emissive cel highlights, industrial sorting-machine UI mood (NOT pink-sunset vaporwave). Lime and rust live in the rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette.
```

---

## A4 · SOBREVIVE A COUSO (Survive the Internet) = **Y2K WEB-1.0 SCREENSHOT STICKER**

**Treatment.** The character looks like a **clip-art / GIF cut out of an early-2000s web page** — slightly *over-saturated, slightly low-fidelity*, like a JPEG that's been saved one too many times and dropped onto a GeoCities site. Keep the thick ink (Web-1.0 mascots had bold outlines) but flatten the shading almost completely (minimal cel, very "clip-art"), bump saturation, and add a faint **JPEG-compression / dithering grain** and the gentlest glossy "web button" sheen. The grade is **bright and papery** to match the cream page, with the blue/pink web accents showing as a subtle gloss highlight and a pink edge. Cheerful, dated, a little janky — a beloved mascot.gif. (This is a LIGHT-world game, but the **output background stays `#00FF00` green** — the cream is the game's page, applied in-engine, not baked into the sprite.)

**STYLE CLAUSE (paste verbatim):**
```
STYLE: early-2000s Web 1.0 clip-art mascot, like a GIF cut out of a GeoCities page. Bright over-saturated flat fills, almost no shading (minimal clip-art cel), faint JPEG-compression dithering grain, the gentlest glossy "web button" sheen. Papery bright grade; web-blue #3f6db0 as a soft gloss highlight and pink #c2476b as a thin edge accent. Cheerful, dated, slightly low-fidelity beloved-mascot.gif energy. Keep the persona's own colors and props true. IMPORTANT: despite the retro-web vibe the BACKGROUND stays solid pure green #00FF00 (do NOT add a webpage, browser chrome, cream paper, or any backdrop). Keep thick black ink outlines and the flat sticker silhouette.
```

---

## A5 · LA COUSA MAYOR (Bracketeering) = **NEON ARENA HYPE-POSTER**

**Treatment.** Maximum hype: the character is lit like a **boxing-arena entrance / sports-betting promo** — a hot **orange spotlight** punching from one side, a **yellow rim** from the other, deep-green arena darkness pooling in the shadows. Keep the ink thick and *embolden* it slightly (poster-weight). Shading is **punchy cel with a strong specular pop** (a bright hot highlight where the spotlight hits), high energy, slightly glossy like a champion's promo render. A faint radial "arena haze" glow *inside the silhouette* sells the spotlight without touching the green. The grade is rich and saturated — a contender walking out under the lights. (Use neon energy *here* — this is the one game whose world explicitly calls for it — but keep it arena-warm, not cyber-cold; that's Quixort's job.)

**STYLE CLAUSE (paste verbatim):**
```
STYLE: neon boxing-arena hype-poster render. The character is lit like a championship walkout — a hot ORANGE #ef7d34 spotlight punching from one side, a YELLOW #f4d35e rim from the other, deep-green #10403b arena darkness in the shadows. Punchy cel shading with a strong bright specular highlight where the spotlight hits, glossy contender-promo energy, faint radial arena-haze glow inside the silhouette. Bold poster-weight ink. Rich saturated grade, high hype. Orange and yellow live in the spotlight/rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette.
```

---

## A6 · COUSO K.O. (Tee K.O.) = **PUNK SCREENPRINT / COMIC HALFTONE**

**Treatment.** The character becomes a **DIY t-shirt screenprint** — limited-color riso/spot-print look: instead of smooth shading, fills get **comic halftone dot shading** (Ben-Day dots in the shadows), the ink edge goes slightly **rough/printed** (a hairline mis-registration of a red and a cyan plate, like a cheap two-color print), and the grade is reduced toward a **screenprint palette** (the persona's colors simplified into bold flat spots + red/cyan/ink). High-contrast, punchy, a little grungy — a band-merch graphic drawn in marker and screened onto a tee. This is the loudest, most graphic treatment; lean into the halftone and the print texture. (LIGHT-world game — but again the **sprite's own background stays `#00FF00` green**; the cream tee/paper is in-engine.)

**STYLE CLAUSE (paste verbatim):**
```
STYLE: punk DIY t-shirt screenprint, two-color riso / comic-book print look. Shadows rendered as COMIC HALFTONE dots (Ben-Day dots), fills simplified into bold flat spot-color areas, a slightly rough printed ink edge with a hairline red/cyan plate mis-registration (cheap two-color print). Reduced screenprint palette built from red #e2533b, cyan #3aa0c4 and ink, high-contrast and a little grungy, band-merch-marker energy. Keep the persona's own colors and props recognizable but simplified to print spots. IMPORTANT: the BACKGROUND stays solid pure green #00FF00 (no t-shirt, no paper, no garment behind the character). Keep thick black ink outlines and the flat sticker silhouette.
```

---

### Family check (why all 6 still feel like one pack)
Every clause **keeps**: thick black ink outline · flat sticker silhouette · the same curly-haired blue-eyed face · the persona's own identity colors/props · green `#00FF00` background. What **varies** is only the *print/lighting treatment*: warm-paper soft-cel (Fibbage) → hard split-light (Split) → CRT emissive-glitch (Quixort) → over-sat clip-art (Survive) → neon spotlight specular (Bracket) → halftone screenprint (Tee K.O.). Five of them grade with **lighting/rim** so identity survives; only Tee K.O. and (lightly) Survive alter the *fill rendering* itself — and those are the two that thematically demand it.

---

# PART B — The prompt matrix (the actionable core)

## B.1 — The prompt TEMPLATE (the rule to combine)

Every one of the 54 prompts is built by concatenating **three blocks**, in this order:

```
[1 PERSONA BASE]  +  [2 GAME STYLE CLAUSE]  +  [3 FIXED TAIL]
```

- **[1 PERSONA BASE]** — one of the 9 strings in **B.2** (written once each below). Describes *who the character is*: face, costume, defining prop, pose. This is what keeps identity locked. (You also feed the persona's existing green-screen PNG as the img2img reference — see Part C — so the BASE is reinforcement, not the only anchor.)
- **[2 GAME STYLE CLAUSE]** — one of the 6 `STYLE: …` blocks from **Part A**. Drop it in verbatim.
- **[3 FIXED TAIL]** — the exact same closing string on **every** prompt (the pipeline contract):

```
FIXED TAIL (identical on all 54):
thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

> **Combine rule, stated plainly:** for persona *P* in game *G*, the prompt is exactly
> `B2[P]` + `" "` + `A[G].clause` + `" "` + `FIXED_TAIL`.
> That's 9 × 6 = 54 unambiguous prompts. B.3 writes a worked example for each game; B.4 writes **all 54 out in full** so nothing is left to interpret.

---

## B.2 — The 9 PERSONA BASE descriptions (write-once)

> These are deliberately style-neutral (no lighting/texture words) so the game clause owns the treatment. Each names the **defining prop** explicitly — that prop must survive every restyle. Keep the parenthetical "(keep …)" — it's the identity lock.

- **`bebe`** — *Couso Bebé / El Renacuajo:*
  ```
  The SAME curly-haired, blue-eyed character as the reference, drawn as a small sporty chibi toddler with a big happy grin, mid-run dashing pose, tiny sneakers, no held props. (keep: chibi toddler proportions, the big grin, the running pose.)
  ```
- **`cazador`** — *El Cazador:*
  ```
  The SAME curly-haired, blue-eyed character as the reference, a smug relaxed thirty-something in sunglasses and an open blue shirt over a bare chest, white trousers, holding a tall highball "cubata" drink glass, cocky grin. (keep: the sunglasses, open blue shirt, white trousers, and the cubata glass.)
  ```
- **`chainsaw`** — *Sexual Chainsaw Massacre / El Carnicero del Amor:*
  ```
  The SAME curly-haired, blue-eyed character as the reference, a comedic disco-slasher with a menacing playful grin, holding up a CHAINSAW MADE OF LITTLE PINK AND RED HEARTS. (keep: the heart-chainsaw prop and the slasher grin.)
  ```
- **`viejoven`** — *Viejoven / El Jubilao:*
  ```
  The SAME curly-haired, blue-eyed character as the reference, a "thirty-going-on-eighty" old-young man in plaid pajamas and slippers, leaning on a walking cane, holding a mug, sleepy grumpy expression. (keep: the plaid pajamas, the cane, the mug, the slippers.)
  ```
- **`judio`** — *Couso Judío / El Elegido:*
  ```
  The SAME curly-haired, blue-eyed character as the reference, doing a happy little celebratory hop, wearing an Israel-flag t-shirt, holding a spinning dreidel top. (keep: the Israel-flag t-shirt and the dreidel.)
  ```
- **`comunista`** — *Comunista / El Camarada:*
  ```
  The SAME curly-haired, blue-eyed character as the reference, in a blue bandana and blue button shirt with black trousers and blue sneakers, holding aloft a RED HAMMER-AND-SICKLE FLAG in a triumphant low-angle hero pose with one fist on his hip. (keep: the blue bandana, the red hammer-and-sickle flag, the triumphant pose.)
  ```
- **`warrior`** — *The Acne Warrior:*
  ```
  The SAME curly-haired, blue-eyed character as the reference, a cartoon knight in shining plate armor in a heroic ready stance, holding a "spot destroyer" sword and a round shield, with a few visible acne spots on his face. (keep: the armor, the sword, the round shield, and the acne on his face.)
  ```
- **`accidentado`** — *El Accidentado / El Siniestrado:*
  ```
  The SAME curly-haired, blue-eyed character as the reference, dazed and dizzy with little stars spinning over his head, sitting on the ground giving a thumbs-up, in a blue-and-white sporty outfit with one leg wrapped in a white bandage, a fallen blue scooter motorbike beside him. (keep: the dazed star-spin, the thumbs-up, the leg bandage, and the fallen blue scooter.)
  ```
- **`mouso`** — *M de Mouso / El Misterioso:*
  ```
  The SAME curly-haired, blue-eyed character as the reference, in a cool moody movie-poster pose, leaning against a giant glowing letter "M", stylish confident attitude. (keep: the giant letter "M" he leans on and the moody movie-poster pose.)
  ```

---

## B.3 — One fully-worked example per game (the template in action)

Each shows `[BASE] + [CLAUSE] + [TAIL]` assembled end-to-end, so the concatenation is unmistakable. (The remaining cells follow the identical pattern; all 54 are spelled out in **B.4**.)

### EXAMPLE — EL COUSÓN × `cazador`
```
The SAME curly-haired, blue-eyed character as the reference, a smug relaxed thirty-something in sunglasses and an open blue shirt over a bare chest, white trousers, holding a tall highball "cubata" drink glass, cocky grin. (keep: the sunglasses, open blue shirt, white trousers, and the cubata glass.) STYLE: warm smoky pub-quiz storybook illustration. Tungsten candle-lit color grade — soft gold key light from upper-left, burnt-orange bounce in the shadows, every black warmed toward deep walnut-brown #3a2417. Soft two-step cel shading (one warm amber midtone + one gold highlight), cozy hand-illustrated trivia-card feel, faint warm paper grain INSIDE the character silhouette only. Gold #e0a52e and burnt-orange #c0532b live in the lighting and rim only — keep the persona's own colors and props true. Mood: charming bar-trivia rogue. Keep thick black-brown ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

### EXAMPLE — COUS-ORDEN × `comunista`
```
The SAME curly-haired, blue-eyed character as the reference, in a blue bandana and blue button shirt with black trousers and blue sneakers, holding aloft a RED HAMMER-AND-SICKLE FLAG in a triumphant low-angle hero pose with one fist on his hip. (keep: the blue bandana, the red hammer-and-sickle flag, the triumphant pose.) STYLE: vaporwave sorting-terminal / CRT-cyberpunk render. The character looks displayed on a dark slate monitor (#23282b grade) — cool slate shadows, LIME #c4d84a emissive rim light as if lit only by the screen, a thin RUST #cf6a4a offset on the opposite edge (subtle RGB-split / chromatic aberration on the outline). Faint horizontal CRT scanlines and a whisper of glitch displacement on the silhouette edge — keep it minimal and the outer edge crisp. Flat fills with emissive cel highlights, industrial sorting-machine UI mood (NOT pink-sunset vaporwave). Lime and rust live in the rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

### EXAMPLE — COUSO K.O. × `chainsaw`
```
The SAME curly-haired, blue-eyed character as the reference, a comedic disco-slasher with a menacing playful grin, holding up a CHAINSAW MADE OF LITTLE PINK AND RED HEARTS. (keep: the heart-chainsaw prop and the slasher grin.) STYLE: punk DIY t-shirt screenprint, two-color riso / comic-book print look. Shadows rendered as COMIC HALFTONE dots (Ben-Day dots), fills simplified into bold flat spot-color areas, a slightly rough printed ink edge with a hairline red/cyan plate mis-registration (cheap two-color print). Reduced screenprint palette built from red #e2533b, cyan #3aa0c4 and ink, high-contrast and a little grungy, band-merch-marker energy. Keep the persona's own colors and props recognizable but simplified to print spots. IMPORTANT: the BACKGROUND stays solid pure green #00FF00 (no t-shirt, no paper, no garment behind the character). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

---

## B.4 — ALL 54 PROMPTS, written out in full

> Grouped by game (so you can batch one game in a sitting — recommended workflow). Each prompt is the complete string to paste; the img2img **reference image** is always that persona's existing `{sprite}.png` (Part C). Output filename convention: **`{sprite}__{game}.png`** (double-underscore — see Part C.4). The `{game}` token per section is noted in its heading.

---

### ▸ EL COUSÓN (Fibbage) — output token `__fibbage`

**1. `bebe__fibbage`**
```
The SAME curly-haired, blue-eyed character as the reference, drawn as a small sporty chibi toddler with a big happy grin, mid-run dashing pose, tiny sneakers, no held props. (keep: chibi toddler proportions, the big grin, the running pose.) STYLE: warm smoky pub-quiz storybook illustration. Tungsten candle-lit color grade — soft gold key light from upper-left, burnt-orange bounce in the shadows, every black warmed toward deep walnut-brown #3a2417. Soft two-step cel shading (one warm amber midtone + one gold highlight), cozy hand-illustrated trivia-card feel, faint warm paper grain INSIDE the character silhouette only. Gold #e0a52e and burnt-orange #c0532b live in the lighting and rim only — keep the persona's own colors and props true. Mood: charming bar-trivia rogue. Keep thick black-brown ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**2. `cazador__fibbage`**
```
The SAME curly-haired, blue-eyed character as the reference, a smug relaxed thirty-something in sunglasses and an open blue shirt over a bare chest, white trousers, holding a tall highball "cubata" drink glass, cocky grin. (keep: the sunglasses, open blue shirt, white trousers, and the cubata glass.) STYLE: warm smoky pub-quiz storybook illustration. Tungsten candle-lit color grade — soft gold key light from upper-left, burnt-orange bounce in the shadows, every black warmed toward deep walnut-brown #3a2417. Soft two-step cel shading (one warm amber midtone + one gold highlight), cozy hand-illustrated trivia-card feel, faint warm paper grain INSIDE the character silhouette only. Gold #e0a52e and burnt-orange #c0532b live in the lighting and rim only — keep the persona's own colors and props true. Mood: charming bar-trivia rogue. Keep thick black-brown ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**3. `chainsaw__fibbage`**
```
The SAME curly-haired, blue-eyed character as the reference, a comedic disco-slasher with a menacing playful grin, holding up a CHAINSAW MADE OF LITTLE PINK AND RED HEARTS. (keep: the heart-chainsaw prop and the slasher grin.) STYLE: warm smoky pub-quiz storybook illustration. Tungsten candle-lit color grade — soft gold key light from upper-left, burnt-orange bounce in the shadows, every black warmed toward deep walnut-brown #3a2417. Soft two-step cel shading (one warm amber midtone + one gold highlight), cozy hand-illustrated trivia-card feel, faint warm paper grain INSIDE the character silhouette only. Gold #e0a52e and burnt-orange #c0532b live in the lighting and rim only — keep the persona's own colors and props true. Mood: charming bar-trivia rogue. Keep thick black-brown ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**4. `viejoven__fibbage`**
```
The SAME curly-haired, blue-eyed character as the reference, a "thirty-going-on-eighty" old-young man in plaid pajamas and slippers, leaning on a walking cane, holding a mug, sleepy grumpy expression. (keep: the plaid pajamas, the cane, the mug, the slippers.) STYLE: warm smoky pub-quiz storybook illustration. Tungsten candle-lit color grade — soft gold key light from upper-left, burnt-orange bounce in the shadows, every black warmed toward deep walnut-brown #3a2417. Soft two-step cel shading (one warm amber midtone + one gold highlight), cozy hand-illustrated trivia-card feel, faint warm paper grain INSIDE the character silhouette only. Gold #e0a52e and burnt-orange #c0532b live in the lighting and rim only — keep the persona's own colors and props true. Mood: charming bar-trivia rogue. Keep thick black-brown ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**5. `judio__fibbage`**
```
The SAME curly-haired, blue-eyed character as the reference, doing a happy little celebratory hop, wearing an Israel-flag t-shirt, holding a spinning dreidel top. (keep: the Israel-flag t-shirt and the dreidel.) STYLE: warm smoky pub-quiz storybook illustration. Tungsten candle-lit color grade — soft gold key light from upper-left, burnt-orange bounce in the shadows, every black warmed toward deep walnut-brown #3a2417. Soft two-step cel shading (one warm amber midtone + one gold highlight), cozy hand-illustrated trivia-card feel, faint warm paper grain INSIDE the character silhouette only. Gold #e0a52e and burnt-orange #c0532b live in the lighting and rim only — keep the persona's own colors and props true. Mood: charming bar-trivia rogue. Keep thick black-brown ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**6. `comunista__fibbage`**
```
The SAME curly-haired, blue-eyed character as the reference, in a blue bandana and blue button shirt with black trousers and blue sneakers, holding aloft a RED HAMMER-AND-SICKLE FLAG in a triumphant low-angle hero pose with one fist on his hip. (keep: the blue bandana, the red hammer-and-sickle flag, the triumphant pose.) STYLE: warm smoky pub-quiz storybook illustration. Tungsten candle-lit color grade — soft gold key light from upper-left, burnt-orange bounce in the shadows, every black warmed toward deep walnut-brown #3a2417. Soft two-step cel shading (one warm amber midtone + one gold highlight), cozy hand-illustrated trivia-card feel, faint warm paper grain INSIDE the character silhouette only. Gold #e0a52e and burnt-orange #c0532b live in the lighting and rim only — keep the persona's own colors and props true. Mood: charming bar-trivia rogue. Keep thick black-brown ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**7. `warrior__fibbage`**
```
The SAME curly-haired, blue-eyed character as the reference, a cartoon knight in shining plate armor in a heroic ready stance, holding a "spot destroyer" sword and a round shield, with a few visible acne spots on his face. (keep: the armor, the sword, the round shield, and the acne on his face.) STYLE: warm smoky pub-quiz storybook illustration. Tungsten candle-lit color grade — soft gold key light from upper-left, burnt-orange bounce in the shadows, every black warmed toward deep walnut-brown #3a2417. Soft two-step cel shading (one warm amber midtone + one gold highlight), cozy hand-illustrated trivia-card feel, faint warm paper grain INSIDE the character silhouette only. Gold #e0a52e and burnt-orange #c0532b live in the lighting and rim only — keep the persona's own colors and props true. Mood: charming bar-trivia rogue. Keep thick black-brown ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**8. `accidentado__fibbage`**
```
The SAME curly-haired, blue-eyed character as the reference, dazed and dizzy with little stars spinning over his head, sitting on the ground giving a thumbs-up, in a blue-and-white sporty outfit with one leg wrapped in a white bandage, a fallen blue scooter motorbike beside him. (keep: the dazed star-spin, the thumbs-up, the leg bandage, and the fallen blue scooter.) STYLE: warm smoky pub-quiz storybook illustration. Tungsten candle-lit color grade — soft gold key light from upper-left, burnt-orange bounce in the shadows, every black warmed toward deep walnut-brown #3a2417. Soft two-step cel shading (one warm amber midtone + one gold highlight), cozy hand-illustrated trivia-card feel, faint warm paper grain INSIDE the character silhouette only. Gold #e0a52e and burnt-orange #c0532b live in the lighting and rim only — keep the persona's own colors and props true. Mood: charming bar-trivia rogue. Keep thick black-brown ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**9. `mouso__fibbage`**
```
The SAME curly-haired, blue-eyed character as the reference, in a cool moody movie-poster pose, leaning against a giant glowing letter "M", stylish confident attitude. (keep: the giant letter "M" he leans on and the moody movie-poster pose.) STYLE: warm smoky pub-quiz storybook illustration. Tungsten candle-lit color grade — soft gold key light from upper-left, burnt-orange bounce in the shadows, every black warmed toward deep walnut-brown #3a2417. Soft two-step cel shading (one warm amber midtone + one gold highlight), cozy hand-illustrated trivia-card feel, faint warm paper grain INSIDE the character silhouette only. Gold #e0a52e and burnt-orange #c0532b live in the lighting and rim only — keep the persona's own colors and props true. Mood: charming bar-trivia rogue. Keep thick black-brown ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

---

### ▸ DIVIDE A COUSO (Split the Room) — output token `__split`

**10. `bebe__split`**
```
The SAME curly-haired, blue-eyed character as the reference, drawn as a small sporty chibi toddler with a big happy grin, mid-run dashing pose, tiny sneakers, no held props. (keep: chibi toddler proportions, the big grin, the running pose.) STYLE: dramatic courtroom-debate split-lighting. The character is lit from two opposing sides that meet in a crisp vertical line down the middle of the body — cool TEAL #3fa89b rim and shading on the LEFT half, warm GOLD #e8b04b rim and shading on the RIGHT half. Hard-edged cel shading (sharp light/shadow boundary, no gradients), high contrast, navy-deepened blacks (#1f2740 darks). Composed, judicial, poster-like mood — "two sides of an argument." Teal and gold appear only as the two rim/shadow tones; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**11. `cazador__split`**
```
The SAME curly-haired, blue-eyed character as the reference, a smug relaxed thirty-something in sunglasses and an open blue shirt over a bare chest, white trousers, holding a tall highball "cubata" drink glass, cocky grin. (keep: the sunglasses, open blue shirt, white trousers, and the cubata glass.) STYLE: dramatic courtroom-debate split-lighting. The character is lit from two opposing sides that meet in a crisp vertical line down the middle of the body — cool TEAL #3fa89b rim and shading on the LEFT half, warm GOLD #e8b04b rim and shading on the RIGHT half. Hard-edged cel shading (sharp light/shadow boundary, no gradients), high contrast, navy-deepened blacks (#1f2740 darks). Composed, judicial, poster-like mood — "two sides of an argument." Teal and gold appear only as the two rim/shadow tones; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**12. `chainsaw__split`**
```
The SAME curly-haired, blue-eyed character as the reference, a comedic disco-slasher with a menacing playful grin, holding up a CHAINSAW MADE OF LITTLE PINK AND RED HEARTS. (keep: the heart-chainsaw prop and the slasher grin.) STYLE: dramatic courtroom-debate split-lighting. The character is lit from two opposing sides that meet in a crisp vertical line down the middle of the body — cool TEAL #3fa89b rim and shading on the LEFT half, warm GOLD #e8b04b rim and shading on the RIGHT half. Hard-edged cel shading (sharp light/shadow boundary, no gradients), high contrast, navy-deepened blacks (#1f2740 darks). Composed, judicial, poster-like mood — "two sides of an argument." Teal and gold appear only as the two rim/shadow tones; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**13. `viejoven__split`**
```
The SAME curly-haired, blue-eyed character as the reference, a "thirty-going-on-eighty" old-young man in plaid pajamas and slippers, leaning on a walking cane, holding a mug, sleepy grumpy expression. (keep: the plaid pajamas, the cane, the mug, the slippers.) STYLE: dramatic courtroom-debate split-lighting. The character is lit from two opposing sides that meet in a crisp vertical line down the middle of the body — cool TEAL #3fa89b rim and shading on the LEFT half, warm GOLD #e8b04b rim and shading on the RIGHT half. Hard-edged cel shading (sharp light/shadow boundary, no gradients), high contrast, navy-deepened blacks (#1f2740 darks). Composed, judicial, poster-like mood — "two sides of an argument." Teal and gold appear only as the two rim/shadow tones; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**14. `judio__split`**
```
The SAME curly-haired, blue-eyed character as the reference, doing a happy little celebratory hop, wearing an Israel-flag t-shirt, holding a spinning dreidel top. (keep: the Israel-flag t-shirt and the dreidel.) STYLE: dramatic courtroom-debate split-lighting. The character is lit from two opposing sides that meet in a crisp vertical line down the middle of the body — cool TEAL #3fa89b rim and shading on the LEFT half, warm GOLD #e8b04b rim and shading on the RIGHT half. Hard-edged cel shading (sharp light/shadow boundary, no gradients), high contrast, navy-deepened blacks (#1f2740 darks). Composed, judicial, poster-like mood — "two sides of an argument." Teal and gold appear only as the two rim/shadow tones; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**15. `comunista__split`**
```
The SAME curly-haired, blue-eyed character as the reference, in a blue bandana and blue button shirt with black trousers and blue sneakers, holding aloft a RED HAMMER-AND-SICKLE FLAG in a triumphant low-angle hero pose with one fist on his hip. (keep: the blue bandana, the red hammer-and-sickle flag, the triumphant pose.) STYLE: dramatic courtroom-debate split-lighting. The character is lit from two opposing sides that meet in a crisp vertical line down the middle of the body — cool TEAL #3fa89b rim and shading on the LEFT half, warm GOLD #e8b04b rim and shading on the RIGHT half. Hard-edged cel shading (sharp light/shadow boundary, no gradients), high contrast, navy-deepened blacks (#1f2740 darks). Composed, judicial, poster-like mood — "two sides of an argument." Teal and gold appear only as the two rim/shadow tones; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**16. `warrior__split`**
```
The SAME curly-haired, blue-eyed character as the reference, a cartoon knight in shining plate armor in a heroic ready stance, holding a "spot destroyer" sword and a round shield, with a few visible acne spots on his face. (keep: the armor, the sword, the round shield, and the acne on his face.) STYLE: dramatic courtroom-debate split-lighting. The character is lit from two opposing sides that meet in a crisp vertical line down the middle of the body — cool TEAL #3fa89b rim and shading on the LEFT half, warm GOLD #e8b04b rim and shading on the RIGHT half. Hard-edged cel shading (sharp light/shadow boundary, no gradients), high contrast, navy-deepened blacks (#1f2740 darks). Composed, judicial, poster-like mood — "two sides of an argument." Teal and gold appear only as the two rim/shadow tones; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**17. `accidentado__split`**
```
The SAME curly-haired, blue-eyed character as the reference, dazed and dizzy with little stars spinning over his head, sitting on the ground giving a thumbs-up, in a blue-and-white sporty outfit with one leg wrapped in a white bandage, a fallen blue scooter motorbike beside him. (keep: the dazed star-spin, the thumbs-up, the leg bandage, and the fallen blue scooter.) STYLE: dramatic courtroom-debate split-lighting. The character is lit from two opposing sides that meet in a crisp vertical line down the middle of the body — cool TEAL #3fa89b rim and shading on the LEFT half, warm GOLD #e8b04b rim and shading on the RIGHT half. Hard-edged cel shading (sharp light/shadow boundary, no gradients), high contrast, navy-deepened blacks (#1f2740 darks). Composed, judicial, poster-like mood — "two sides of an argument." Teal and gold appear only as the two rim/shadow tones; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**18. `mouso__split`**
```
The SAME curly-haired, blue-eyed character as the reference, in a cool moody movie-poster pose, leaning against a giant glowing letter "M", stylish confident attitude. (keep: the giant letter "M" he leans on and the moody movie-poster pose.) STYLE: dramatic courtroom-debate split-lighting. The character is lit from two opposing sides that meet in a crisp vertical line down the middle of the body — cool TEAL #3fa89b rim and shading on the LEFT half, warm GOLD #e8b04b rim and shading on the RIGHT half. Hard-edged cel shading (sharp light/shadow boundary, no gradients), high contrast, navy-deepened blacks (#1f2740 darks). Composed, judicial, poster-like mood — "two sides of an argument." Teal and gold appear only as the two rim/shadow tones; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

---

### ▸ COUS-ORDEN (Quixort) — output token `__quixort`

**19. `bebe__quixort`**
```
The SAME curly-haired, blue-eyed character as the reference, drawn as a small sporty chibi toddler with a big happy grin, mid-run dashing pose, tiny sneakers, no held props. (keep: chibi toddler proportions, the big grin, the running pose.) STYLE: vaporwave sorting-terminal / CRT-cyberpunk render. The character looks displayed on a dark slate monitor (#23282b grade) — cool slate shadows, LIME #c4d84a emissive rim light as if lit only by the screen, a thin RUST #cf6a4a offset on the opposite edge (subtle RGB-split / chromatic aberration on the outline). Faint horizontal CRT scanlines and a whisper of glitch displacement on the silhouette edge — keep it minimal and the outer edge crisp. Flat fills with emissive cel highlights, industrial sorting-machine UI mood (NOT pink-sunset vaporwave). Lime and rust live in the rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**20. `cazador__quixort`**
```
The SAME curly-haired, blue-eyed character as the reference, a smug relaxed thirty-something in sunglasses and an open blue shirt over a bare chest, white trousers, holding a tall highball "cubata" drink glass, cocky grin. (keep: the sunglasses, open blue shirt, white trousers, and the cubata glass.) STYLE: vaporwave sorting-terminal / CRT-cyberpunk render. The character looks displayed on a dark slate monitor (#23282b grade) — cool slate shadows, LIME #c4d84a emissive rim light as if lit only by the screen, a thin RUST #cf6a4a offset on the opposite edge (subtle RGB-split / chromatic aberration on the outline). Faint horizontal CRT scanlines and a whisper of glitch displacement on the silhouette edge — keep it minimal and the outer edge crisp. Flat fills with emissive cel highlights, industrial sorting-machine UI mood (NOT pink-sunset vaporwave). Lime and rust live in the rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**21. `chainsaw__quixort`**
```
The SAME curly-haired, blue-eyed character as the reference, a comedic disco-slasher with a menacing playful grin, holding up a CHAINSAW MADE OF LITTLE PINK AND RED HEARTS. (keep: the heart-chainsaw prop and the slasher grin.) STYLE: vaporwave sorting-terminal / CRT-cyberpunk render. The character looks displayed on a dark slate monitor (#23282b grade) — cool slate shadows, LIME #c4d84a emissive rim light as if lit only by the screen, a thin RUST #cf6a4a offset on the opposite edge (subtle RGB-split / chromatic aberration on the outline). Faint horizontal CRT scanlines and a whisper of glitch displacement on the silhouette edge — keep it minimal and the outer edge crisp. Flat fills with emissive cel highlights, industrial sorting-machine UI mood (NOT pink-sunset vaporwave). Lime and rust live in the rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**22. `viejoven__quixort`**
```
The SAME curly-haired, blue-eyed character as the reference, a "thirty-going-on-eighty" old-young man in plaid pajamas and slippers, leaning on a walking cane, holding a mug, sleepy grumpy expression. (keep: the plaid pajamas, the cane, the mug, the slippers.) STYLE: vaporwave sorting-terminal / CRT-cyberpunk render. The character looks displayed on a dark slate monitor (#23282b grade) — cool slate shadows, LIME #c4d84a emissive rim light as if lit only by the screen, a thin RUST #cf6a4a offset on the opposite edge (subtle RGB-split / chromatic aberration on the outline). Faint horizontal CRT scanlines and a whisper of glitch displacement on the silhouette edge — keep it minimal and the outer edge crisp. Flat fills with emissive cel highlights, industrial sorting-machine UI mood (NOT pink-sunset vaporwave). Lime and rust live in the rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**23. `judio__quixort`**
```
The SAME curly-haired, blue-eyed character as the reference, doing a happy little celebratory hop, wearing an Israel-flag t-shirt, holding a spinning dreidel top. (keep: the Israel-flag t-shirt and the dreidel.) STYLE: vaporwave sorting-terminal / CRT-cyberpunk render. The character looks displayed on a dark slate monitor (#23282b grade) — cool slate shadows, LIME #c4d84a emissive rim light as if lit only by the screen, a thin RUST #cf6a4a offset on the opposite edge (subtle RGB-split / chromatic aberration on the outline). Faint horizontal CRT scanlines and a whisper of glitch displacement on the silhouette edge — keep it minimal and the outer edge crisp. Flat fills with emissive cel highlights, industrial sorting-machine UI mood (NOT pink-sunset vaporwave). Lime and rust live in the rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**24. `comunista__quixort`**
```
The SAME curly-haired, blue-eyed character as the reference, in a blue bandana and blue button shirt with black trousers and blue sneakers, holding aloft a RED HAMMER-AND-SICKLE FLAG in a triumphant low-angle hero pose with one fist on his hip. (keep: the blue bandana, the red hammer-and-sickle flag, the triumphant pose.) STYLE: vaporwave sorting-terminal / CRT-cyberpunk render. The character looks displayed on a dark slate monitor (#23282b grade) — cool slate shadows, LIME #c4d84a emissive rim light as if lit only by the screen, a thin RUST #cf6a4a offset on the opposite edge (subtle RGB-split / chromatic aberration on the outline). Faint horizontal CRT scanlines and a whisper of glitch displacement on the silhouette edge — keep it minimal and the outer edge crisp. Flat fills with emissive cel highlights, industrial sorting-machine UI mood (NOT pink-sunset vaporwave). Lime and rust live in the rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**25. `warrior__quixort`**
```
The SAME curly-haired, blue-eyed character as the reference, a cartoon knight in shining plate armor in a heroic ready stance, holding a "spot destroyer" sword and a round shield, with a few visible acne spots on his face. (keep: the armor, the sword, the round shield, and the acne on his face.) STYLE: vaporwave sorting-terminal / CRT-cyberpunk render. The character looks displayed on a dark slate monitor (#23282b grade) — cool slate shadows, LIME #c4d84a emissive rim light as if lit only by the screen, a thin RUST #cf6a4a offset on the opposite edge (subtle RGB-split / chromatic aberration on the outline). Faint horizontal CRT scanlines and a whisper of glitch displacement on the silhouette edge — keep it minimal and the outer edge crisp. Flat fills with emissive cel highlights, industrial sorting-machine UI mood (NOT pink-sunset vaporwave). Lime and rust live in the rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**26. `accidentado__quixort`**
```
The SAME curly-haired, blue-eyed character as the reference, dazed and dizzy with little stars spinning over his head, sitting on the ground giving a thumbs-up, in a blue-and-white sporty outfit with one leg wrapped in a white bandage, a fallen blue scooter motorbike beside him. (keep: the dazed star-spin, the thumbs-up, the leg bandage, and the fallen blue scooter.) STYLE: vaporwave sorting-terminal / CRT-cyberpunk render. The character looks displayed on a dark slate monitor (#23282b grade) — cool slate shadows, LIME #c4d84a emissive rim light as if lit only by the screen, a thin RUST #cf6a4a offset on the opposite edge (subtle RGB-split / chromatic aberration on the outline). Faint horizontal CRT scanlines and a whisper of glitch displacement on the silhouette edge — keep it minimal and the outer edge crisp. Flat fills with emissive cel highlights, industrial sorting-machine UI mood (NOT pink-sunset vaporwave). Lime and rust live in the rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**27. `mouso__quixort`**
```
The SAME curly-haired, blue-eyed character as the reference, in a cool moody movie-poster pose, leaning against a giant glowing letter "M", stylish confident attitude. (keep: the giant letter "M" he leans on and the moody movie-poster pose.) STYLE: vaporwave sorting-terminal / CRT-cyberpunk render. The character looks displayed on a dark slate monitor (#23282b grade) — cool slate shadows, LIME #c4d84a emissive rim light as if lit only by the screen, a thin RUST #cf6a4a offset on the opposite edge (subtle RGB-split / chromatic aberration on the outline). Faint horizontal CRT scanlines and a whisper of glitch displacement on the silhouette edge — keep it minimal and the outer edge crisp. Flat fills with emissive cel highlights, industrial sorting-machine UI mood (NOT pink-sunset vaporwave). Lime and rust live in the rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

---

### ▸ SOBREVIVE A COUSO (Survive the Internet) — output token `__survive`

**28. `bebe__survive`**
```
The SAME curly-haired, blue-eyed character as the reference, drawn as a small sporty chibi toddler with a big happy grin, mid-run dashing pose, tiny sneakers, no held props. (keep: chibi toddler proportions, the big grin, the running pose.) STYLE: early-2000s Web 1.0 clip-art mascot, like a GIF cut out of a GeoCities page. Bright over-saturated flat fills, almost no shading (minimal clip-art cel), faint JPEG-compression dithering grain, the gentlest glossy "web button" sheen. Papery bright grade; web-blue #3f6db0 as a soft gloss highlight and pink #c2476b as a thin edge accent. Cheerful, dated, slightly low-fidelity beloved-mascot.gif energy. Keep the persona's own colors and props true. IMPORTANT: despite the retro-web vibe the BACKGROUND stays solid pure green #00FF00 (do NOT add a webpage, browser chrome, cream paper, or any backdrop). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**29. `cazador__survive`**
```
The SAME curly-haired, blue-eyed character as the reference, a smug relaxed thirty-something in sunglasses and an open blue shirt over a bare chest, white trousers, holding a tall highball "cubata" drink glass, cocky grin. (keep: the sunglasses, open blue shirt, white trousers, and the cubata glass.) STYLE: early-2000s Web 1.0 clip-art mascot, like a GIF cut out of a GeoCities page. Bright over-saturated flat fills, almost no shading (minimal clip-art cel), faint JPEG-compression dithering grain, the gentlest glossy "web button" sheen. Papery bright grade; web-blue #3f6db0 as a soft gloss highlight and pink #c2476b as a thin edge accent. Cheerful, dated, slightly low-fidelity beloved-mascot.gif energy. Keep the persona's own colors and props true. IMPORTANT: despite the retro-web vibe the BACKGROUND stays solid pure green #00FF00 (do NOT add a webpage, browser chrome, cream paper, or any backdrop). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**30. `chainsaw__survive`**
```
The SAME curly-haired, blue-eyed character as the reference, a comedic disco-slasher with a menacing playful grin, holding up a CHAINSAW MADE OF LITTLE PINK AND RED HEARTS. (keep: the heart-chainsaw prop and the slasher grin.) STYLE: early-2000s Web 1.0 clip-art mascot, like a GIF cut out of a GeoCities page. Bright over-saturated flat fills, almost no shading (minimal clip-art cel), faint JPEG-compression dithering grain, the gentlest glossy "web button" sheen. Papery bright grade; web-blue #3f6db0 as a soft gloss highlight and pink #c2476b as a thin edge accent. Cheerful, dated, slightly low-fidelity beloved-mascot.gif energy. Keep the persona's own colors and props true. IMPORTANT: despite the retro-web vibe the BACKGROUND stays solid pure green #00FF00 (do NOT add a webpage, browser chrome, cream paper, or any backdrop). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**31. `viejoven__survive`**
```
The SAME curly-haired, blue-eyed character as the reference, a "thirty-going-on-eighty" old-young man in plaid pajamas and slippers, leaning on a walking cane, holding a mug, sleepy grumpy expression. (keep: the plaid pajamas, the cane, the mug, the slippers.) STYLE: early-2000s Web 1.0 clip-art mascot, like a GIF cut out of a GeoCities page. Bright over-saturated flat fills, almost no shading (minimal clip-art cel), faint JPEG-compression dithering grain, the gentlest glossy "web button" sheen. Papery bright grade; web-blue #3f6db0 as a soft gloss highlight and pink #c2476b as a thin edge accent. Cheerful, dated, slightly low-fidelity beloved-mascot.gif energy. Keep the persona's own colors and props true. IMPORTANT: despite the retro-web vibe the BACKGROUND stays solid pure green #00FF00 (do NOT add a webpage, browser chrome, cream paper, or any backdrop). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**32. `judio__survive`**
```
The SAME curly-haired, blue-eyed character as the reference, doing a happy little celebratory hop, wearing an Israel-flag t-shirt, holding a spinning dreidel top. (keep: the Israel-flag t-shirt and the dreidel.) STYLE: early-2000s Web 1.0 clip-art mascot, like a GIF cut out of a GeoCities page. Bright over-saturated flat fills, almost no shading (minimal clip-art cel), faint JPEG-compression dithering grain, the gentlest glossy "web button" sheen. Papery bright grade; web-blue #3f6db0 as a soft gloss highlight and pink #c2476b as a thin edge accent. Cheerful, dated, slightly low-fidelity beloved-mascot.gif energy. Keep the persona's own colors and props true. IMPORTANT: despite the retro-web vibe the BACKGROUND stays solid pure green #00FF00 (do NOT add a webpage, browser chrome, cream paper, or any backdrop). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**33. `comunista__survive`**
```
The SAME curly-haired, blue-eyed character as the reference, in a blue bandana and blue button shirt with black trousers and blue sneakers, holding aloft a RED HAMMER-AND-SICKLE FLAG in a triumphant low-angle hero pose with one fist on his hip. (keep: the blue bandana, the red hammer-and-sickle flag, the triumphant pose.) STYLE: early-2000s Web 1.0 clip-art mascot, like a GIF cut out of a GeoCities page. Bright over-saturated flat fills, almost no shading (minimal clip-art cel), faint JPEG-compression dithering grain, the gentlest glossy "web button" sheen. Papery bright grade; web-blue #3f6db0 as a soft gloss highlight and pink #c2476b as a thin edge accent. Cheerful, dated, slightly low-fidelity beloved-mascot.gif energy. Keep the persona's own colors and props true. IMPORTANT: despite the retro-web vibe the BACKGROUND stays solid pure green #00FF00 (do NOT add a webpage, browser chrome, cream paper, or any backdrop). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**34. `warrior__survive`**
```
The SAME curly-haired, blue-eyed character as the reference, a cartoon knight in shining plate armor in a heroic ready stance, holding a "spot destroyer" sword and a round shield, with a few visible acne spots on his face. (keep: the armor, the sword, the round shield, and the acne on his face.) STYLE: early-2000s Web 1.0 clip-art mascot, like a GIF cut out of a GeoCities page. Bright over-saturated flat fills, almost no shading (minimal clip-art cel), faint JPEG-compression dithering grain, the gentlest glossy "web button" sheen. Papery bright grade; web-blue #3f6db0 as a soft gloss highlight and pink #c2476b as a thin edge accent. Cheerful, dated, slightly low-fidelity beloved-mascot.gif energy. Keep the persona's own colors and props true. IMPORTANT: despite the retro-web vibe the BACKGROUND stays solid pure green #00FF00 (do NOT add a webpage, browser chrome, cream paper, or any backdrop). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**35. `accidentado__survive`**
```
The SAME curly-haired, blue-eyed character as the reference, dazed and dizzy with little stars spinning over his head, sitting on the ground giving a thumbs-up, in a blue-and-white sporty outfit with one leg wrapped in a white bandage, a fallen blue scooter motorbike beside him. (keep: the dazed star-spin, the thumbs-up, the leg bandage, and the fallen blue scooter.) STYLE: early-2000s Web 1.0 clip-art mascot, like a GIF cut out of a GeoCities page. Bright over-saturated flat fills, almost no shading (minimal clip-art cel), faint JPEG-compression dithering grain, the gentlest glossy "web button" sheen. Papery bright grade; web-blue #3f6db0 as a soft gloss highlight and pink #c2476b as a thin edge accent. Cheerful, dated, slightly low-fidelity beloved-mascot.gif energy. Keep the persona's own colors and props true. IMPORTANT: despite the retro-web vibe the BACKGROUND stays solid pure green #00FF00 (do NOT add a webpage, browser chrome, cream paper, or any backdrop). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**36. `mouso__survive`**
```
The SAME curly-haired, blue-eyed character as the reference, in a cool moody movie-poster pose, leaning against a giant glowing letter "M", stylish confident attitude. (keep: the giant letter "M" he leans on and the moody movie-poster pose.) STYLE: early-2000s Web 1.0 clip-art mascot, like a GIF cut out of a GeoCities page. Bright over-saturated flat fills, almost no shading (minimal clip-art cel), faint JPEG-compression dithering grain, the gentlest glossy "web button" sheen. Papery bright grade; web-blue #3f6db0 as a soft gloss highlight and pink #c2476b as a thin edge accent. Cheerful, dated, slightly low-fidelity beloved-mascot.gif energy. Keep the persona's own colors and props true. IMPORTANT: despite the retro-web vibe the BACKGROUND stays solid pure green #00FF00 (do NOT add a webpage, browser chrome, cream paper, or any backdrop). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

---

### ▸ LA COUSA MAYOR (Bracketeering) — output token `__bracketeering`

**37. `bebe__bracketeering`**
```
The SAME curly-haired, blue-eyed character as the reference, drawn as a small sporty chibi toddler with a big happy grin, mid-run dashing pose, tiny sneakers, no held props. (keep: chibi toddler proportions, the big grin, the running pose.) STYLE: neon boxing-arena hype-poster render. The character is lit like a championship walkout — a hot ORANGE #ef7d34 spotlight punching from one side, a YELLOW #f4d35e rim from the other, deep-green #10403b arena darkness in the shadows. Punchy cel shading with a strong bright specular highlight where the spotlight hits, glossy contender-promo energy, faint radial arena-haze glow inside the silhouette. Bold poster-weight ink. Rich saturated grade, high hype. Orange and yellow live in the spotlight/rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**38. `cazador__bracketeering`**
```
The SAME curly-haired, blue-eyed character as the reference, a smug relaxed thirty-something in sunglasses and an open blue shirt over a bare chest, white trousers, holding a tall highball "cubata" drink glass, cocky grin. (keep: the sunglasses, open blue shirt, white trousers, and the cubata glass.) STYLE: neon boxing-arena hype-poster render. The character is lit like a championship walkout — a hot ORANGE #ef7d34 spotlight punching from one side, a YELLOW #f4d35e rim from the other, deep-green #10403b arena darkness in the shadows. Punchy cel shading with a strong bright specular highlight where the spotlight hits, glossy contender-promo energy, faint radial arena-haze glow inside the silhouette. Bold poster-weight ink. Rich saturated grade, high hype. Orange and yellow live in the spotlight/rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**39. `chainsaw__bracketeering`**
```
The SAME curly-haired, blue-eyed character as the reference, a comedic disco-slasher with a menacing playful grin, holding up a CHAINSAW MADE OF LITTLE PINK AND RED HEARTS. (keep: the heart-chainsaw prop and the slasher grin.) STYLE: neon boxing-arena hype-poster render. The character is lit like a championship walkout — a hot ORANGE #ef7d34 spotlight punching from one side, a YELLOW #f4d35e rim from the other, deep-green #10403b arena darkness in the shadows. Punchy cel shading with a strong bright specular highlight where the spotlight hits, glossy contender-promo energy, faint radial arena-haze glow inside the silhouette. Bold poster-weight ink. Rich saturated grade, high hype. Orange and yellow live in the spotlight/rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**40. `viejoven__bracketeering`**
```
The SAME curly-haired, blue-eyed character as the reference, a "thirty-going-on-eighty" old-young man in plaid pajamas and slippers, leaning on a walking cane, holding a mug, sleepy grumpy expression. (keep: the plaid pajamas, the cane, the mug, the slippers.) STYLE: neon boxing-arena hype-poster render. The character is lit like a championship walkout — a hot ORANGE #ef7d34 spotlight punching from one side, a YELLOW #f4d35e rim from the other, deep-green #10403b arena darkness in the shadows. Punchy cel shading with a strong bright specular highlight where the spotlight hits, glossy contender-promo energy, faint radial arena-haze glow inside the silhouette. Bold poster-weight ink. Rich saturated grade, high hype. Orange and yellow live in the spotlight/rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**41. `judio__bracketeering`**
```
The SAME curly-haired, blue-eyed character as the reference, doing a happy little celebratory hop, wearing an Israel-flag t-shirt, holding a spinning dreidel top. (keep: the Israel-flag t-shirt and the dreidel.) STYLE: neon boxing-arena hype-poster render. The character is lit like a championship walkout — a hot ORANGE #ef7d34 spotlight punching from one side, a YELLOW #f4d35e rim from the other, deep-green #10403b arena darkness in the shadows. Punchy cel shading with a strong bright specular highlight where the spotlight hits, glossy contender-promo energy, faint radial arena-haze glow inside the silhouette. Bold poster-weight ink. Rich saturated grade, high hype. Orange and yellow live in the spotlight/rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**42. `comunista__bracketeering`**
```
The SAME curly-haired, blue-eyed character as the reference, in a blue bandana and blue button shirt with black trousers and blue sneakers, holding aloft a RED HAMMER-AND-SICKLE FLAG in a triumphant low-angle hero pose with one fist on his hip. (keep: the blue bandana, the red hammer-and-sickle flag, the triumphant pose.) STYLE: neon boxing-arena hype-poster render. The character is lit like a championship walkout — a hot ORANGE #ef7d34 spotlight punching from one side, a YELLOW #f4d35e rim from the other, deep-green #10403b arena darkness in the shadows. Punchy cel shading with a strong bright specular highlight where the spotlight hits, glossy contender-promo energy, faint radial arena-haze glow inside the silhouette. Bold poster-weight ink. Rich saturated grade, high hype. Orange and yellow live in the spotlight/rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**43. `warrior__bracketeering`**
```
The SAME curly-haired, blue-eyed character as the reference, a cartoon knight in shining plate armor in a heroic ready stance, holding a "spot destroyer" sword and a round shield, with a few visible acne spots on his face. (keep: the armor, the sword, the round shield, and the acne on his face.) STYLE: neon boxing-arena hype-poster render. The character is lit like a championship walkout — a hot ORANGE #ef7d34 spotlight punching from one side, a YELLOW #f4d35e rim from the other, deep-green #10403b arena darkness in the shadows. Punchy cel shading with a strong bright specular highlight where the spotlight hits, glossy contender-promo energy, faint radial arena-haze glow inside the silhouette. Bold poster-weight ink. Rich saturated grade, high hype. Orange and yellow live in the spotlight/rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**44. `accidentado__bracketeering`**
```
The SAME curly-haired, blue-eyed character as the reference, dazed and dizzy with little stars spinning over his head, sitting on the ground giving a thumbs-up, in a blue-and-white sporty outfit with one leg wrapped in a white bandage, a fallen blue scooter motorbike beside him. (keep: the dazed star-spin, the thumbs-up, the leg bandage, and the fallen blue scooter.) STYLE: neon boxing-arena hype-poster render. The character is lit like a championship walkout — a hot ORANGE #ef7d34 spotlight punching from one side, a YELLOW #f4d35e rim from the other, deep-green #10403b arena darkness in the shadows. Punchy cel shading with a strong bright specular highlight where the spotlight hits, glossy contender-promo energy, faint radial arena-haze glow inside the silhouette. Bold poster-weight ink. Rich saturated grade, high hype. Orange and yellow live in the spotlight/rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**45. `mouso__bracketeering`**
```
The SAME curly-haired, blue-eyed character as the reference, in a cool moody movie-poster pose, leaning against a giant glowing letter "M", stylish confident attitude. (keep: the giant letter "M" he leans on and the moody movie-poster pose.) STYLE: neon boxing-arena hype-poster render. The character is lit like a championship walkout — a hot ORANGE #ef7d34 spotlight punching from one side, a YELLOW #f4d35e rim from the other, deep-green #10403b arena darkness in the shadows. Punchy cel shading with a strong bright specular highlight where the spotlight hits, glossy contender-promo energy, faint radial arena-haze glow inside the silhouette. Bold poster-weight ink. Rich saturated grade, high hype. Orange and yellow live in the spotlight/rim/glow only; keep the persona's own colors and props true. Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

---

### ▸ COUSO K.O. (Tee K.O.) — output token `__tee_ko`

**46. `bebe__tee_ko`**
```
The SAME curly-haired, blue-eyed character as the reference, drawn as a small sporty chibi toddler with a big happy grin, mid-run dashing pose, tiny sneakers, no held props. (keep: chibi toddler proportions, the big grin, the running pose.) STYLE: punk DIY t-shirt screenprint, two-color riso / comic-book print look. Shadows rendered as COMIC HALFTONE dots (Ben-Day dots), fills simplified into bold flat spot-color areas, a slightly rough printed ink edge with a hairline red/cyan plate mis-registration (cheap two-color print). Reduced screenprint palette built from red #e2533b, cyan #3aa0c4 and ink, high-contrast and a little grungy, band-merch-marker energy. Keep the persona's own colors and props recognizable but simplified to print spots. IMPORTANT: the BACKGROUND stays solid pure green #00FF00 (no t-shirt, no paper, no garment behind the character). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**47. `cazador__tee_ko`**
```
The SAME curly-haired, blue-eyed character as the reference, a smug relaxed thirty-something in sunglasses and an open blue shirt over a bare chest, white trousers, holding a tall highball "cubata" drink glass, cocky grin. (keep: the sunglasses, open blue shirt, white trousers, and the cubata glass.) STYLE: punk DIY t-shirt screenprint, two-color riso / comic-book print look. Shadows rendered as COMIC HALFTONE dots (Ben-Day dots), fills simplified into bold flat spot-color areas, a slightly rough printed ink edge with a hairline red/cyan plate mis-registration (cheap two-color print). Reduced screenprint palette built from red #e2533b, cyan #3aa0c4 and ink, high-contrast and a little grungy, band-merch-marker energy. Keep the persona's own colors and props recognizable but simplified to print spots. IMPORTANT: the BACKGROUND stays solid pure green #00FF00 (no t-shirt, no paper, no garment behind the character). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**48. `chainsaw__tee_ko`**
```
The SAME curly-haired, blue-eyed character as the reference, a comedic disco-slasher with a menacing playful grin, holding up a CHAINSAW MADE OF LITTLE PINK AND RED HEARTS. (keep: the heart-chainsaw prop and the slasher grin.) STYLE: punk DIY t-shirt screenprint, two-color riso / comic-book print look. Shadows rendered as COMIC HALFTONE dots (Ben-Day dots), fills simplified into bold flat spot-color areas, a slightly rough printed ink edge with a hairline red/cyan plate mis-registration (cheap two-color print). Reduced screenprint palette built from red #e2533b, cyan #3aa0c4 and ink, high-contrast and a little grungy, band-merch-marker energy. Keep the persona's own colors and props recognizable but simplified to print spots. IMPORTANT: the BACKGROUND stays solid pure green #00FF00 (no t-shirt, no paper, no garment behind the character). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**49. `viejoven__tee_ko`**
```
The SAME curly-haired, blue-eyed character as the reference, a "thirty-going-on-eighty" old-young man in plaid pajamas and slippers, leaning on a walking cane, holding a mug, sleepy grumpy expression. (keep: the plaid pajamas, the cane, the mug, the slippers.) STYLE: punk DIY t-shirt screenprint, two-color riso / comic-book print look. Shadows rendered as COMIC HALFTONE dots (Ben-Day dots), fills simplified into bold flat spot-color areas, a slightly rough printed ink edge with a hairline red/cyan plate mis-registration (cheap two-color print). Reduced screenprint palette built from red #e2533b, cyan #3aa0c4 and ink, high-contrast and a little grungy, band-merch-marker energy. Keep the persona's own colors and props recognizable but simplified to print spots. IMPORTANT: the BACKGROUND stays solid pure green #00FF00 (no t-shirt, no paper, no garment behind the character). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**50. `judio__tee_ko`**
```
The SAME curly-haired, blue-eyed character as the reference, doing a happy little celebratory hop, wearing an Israel-flag t-shirt, holding a spinning dreidel top. (keep: the Israel-flag t-shirt and the dreidel.) STYLE: punk DIY t-shirt screenprint, two-color riso / comic-book print look. Shadows rendered as COMIC HALFTONE dots (Ben-Day dots), fills simplified into bold flat spot-color areas, a slightly rough printed ink edge with a hairline red/cyan plate mis-registration (cheap two-color print). Reduced screenprint palette built from red #e2533b, cyan #3aa0c4 and ink, high-contrast and a little grungy, band-merch-marker energy. Keep the persona's own colors and props recognizable but simplified to print spots. IMPORTANT: the BACKGROUND stays solid pure green #00FF00 (no t-shirt, no paper, no garment behind the character). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**51. `comunista__tee_ko`**
```
The SAME curly-haired, blue-eyed character as the reference, in a blue bandana and blue button shirt with black trousers and blue sneakers, holding aloft a RED HAMMER-AND-SICKLE FLAG in a triumphant low-angle hero pose with one fist on his hip. (keep: the blue bandana, the red hammer-and-sickle flag, the triumphant pose.) STYLE: punk DIY t-shirt screenprint, two-color riso / comic-book print look. Shadows rendered as COMIC HALFTONE dots (Ben-Day dots), fills simplified into bold flat spot-color areas, a slightly rough printed ink edge with a hairline red/cyan plate mis-registration (cheap two-color print). Reduced screenprint palette built from red #e2533b, cyan #3aa0c4 and ink, high-contrast and a little grungy, band-merch-marker energy. Keep the persona's own colors and props recognizable but simplified to print spots. IMPORTANT: the BACKGROUND stays solid pure green #00FF00 (no t-shirt, no paper, no garment behind the character). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**52. `warrior__tee_ko`**
```
The SAME curly-haired, blue-eyed character as the reference, a cartoon knight in shining plate armor in a heroic ready stance, holding a "spot destroyer" sword and a round shield, with a few visible acne spots on his face. (keep: the armor, the sword, the round shield, and the acne on his face.) STYLE: punk DIY t-shirt screenprint, two-color riso / comic-book print look. Shadows rendered as COMIC HALFTONE dots (Ben-Day dots), fills simplified into bold flat spot-color areas, a slightly rough printed ink edge with a hairline red/cyan plate mis-registration (cheap two-color print). Reduced screenprint palette built from red #e2533b, cyan #3aa0c4 and ink, high-contrast and a little grungy, band-merch-marker energy. Keep the persona's own colors and props recognizable but simplified to print spots. IMPORTANT: the BACKGROUND stays solid pure green #00FF00 (no t-shirt, no paper, no garment behind the character). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**53. `accidentado__tee_ko`**
```
The SAME curly-haired, blue-eyed character as the reference, dazed and dizzy with little stars spinning over his head, sitting on the ground giving a thumbs-up, in a blue-and-white sporty outfit with one leg wrapped in a white bandage, a fallen blue scooter motorbike beside him. (keep: the dazed star-spin, the thumbs-up, the leg bandage, and the fallen blue scooter.) STYLE: punk DIY t-shirt screenprint, two-color riso / comic-book print look. Shadows rendered as COMIC HALFTONE dots (Ben-Day dots), fills simplified into bold flat spot-color areas, a slightly rough printed ink edge with a hairline red/cyan plate mis-registration (cheap two-color print). Reduced screenprint palette built from red #e2533b, cyan #3aa0c4 and ink, high-contrast and a little grungy, band-merch-marker energy. Keep the persona's own colors and props recognizable but simplified to print spots. IMPORTANT: the BACKGROUND stays solid pure green #00FF00 (no t-shirt, no paper, no garment behind the character). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

**54. `mouso__tee_ko`**
```
The SAME curly-haired, blue-eyed character as the reference, in a cool moody movie-poster pose, leaning against a giant glowing letter "M", stylish confident attitude. (keep: the giant letter "M" he leans on and the moody movie-poster pose.) STYLE: punk DIY t-shirt screenprint, two-color riso / comic-book print look. Shadows rendered as COMIC HALFTONE dots (Ben-Day dots), fills simplified into bold flat spot-color areas, a slightly rough printed ink edge with a hairline red/cyan plate mis-registration (cheap two-color print). Reduced screenprint palette built from red #e2533b, cyan #3aa0c4 and ink, high-contrast and a little grungy, band-merch-marker energy. Keep the persona's own colors and props recognizable but simplified to print spots. IMPORTANT: the BACKGROUND stays solid pure green #00FF00 (no t-shirt, no paper, no garment behind the character). Keep thick black ink outlines and the flat sticker silhouette. thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no text, no banner, no title, no shadow, no extra props beyond those described, consistent proportions, same face and hair as the reference.
```

---

# PART C — Workflow notes

## C.1 — Reference image (identity lock)
For every prompt, feed the **existing green-screen persona PNG as the img2img reference** so the face/costume/prop stay locked:
`public/assets/characters/couso/{sprite}.png` (e.g. `comunista.png`, `accidentado.png` already exist; the other 7 follow the same path — see `docs/prompts/COUSO_SPRITE_GEN_PROMPTS.md`). The **STYLE CLAUSE only changes the treatment**, not who he is. If a persona drifts off-model under a heavy treatment (esp. Quixort glitch / Tee K.O. halftone), add a clean base sprite (`bebe.png` or `comunista.png`) as a **second reference** so the face reconverges — same trick the base sprite-gen doc uses.

> **Important sequencing:** these per-game variants are a *restyle of the finished base sprites*. So **finish the 9 base sprites first** (7 remain per `COUSO_SPRITE_GEN_PROMPTS.md`), then run this matrix on top. Restyling a clean cutout (vs. the raw WhatsApp photo) gives Nano Banana the best identity anchor and the cleanest green edge.

## C.2 — Settings to mirror the base pipeline
Match what already works for the base sprites (so output is drop-in):
- Model: `nano_banana_pro` (a.k.a. `nano_banana_2`), `resolution: "2k"`.
- Aspect: reuse each persona's base aspect from `COUSO_SPRITE_GEN_PROMPTS.md` (most `3:4`; `accidentado` is `1:1` because of the fallen scooter's width — keep that).
- After generation, run **`remove_background`** on the result, exactly as the base flow does, then download. The green stays as the keying anchor through generation; bg-removal makes the final transparent PNG. *(The style clauses are explicitly written to keep the green pure and the edge crisp so this step stays clean.)*
- Re-roll with `count` up to 4 and keep the best; the heavier treatments (Quixort, Tee K.O.) may need 2-3 rolls to land identity + style together.

## C.3 — Prioritization: which to do FIRST (the test)
Do a **single persona across all 6 games first** as a style read — pick a persona with a strong silhouette and a defining prop so you can judge whether identity survives each treatment. **Recommend `comunista`** (already rendered as a base sprite, bold red flag, clear pose) **or `cazador`** (sunglasses + cubata, very "Pablo"). Render that one persona ×6, lay them side by side, confirm the 6 worlds read as distinct *and* still one pack, then mass-produce the rest.

For **which two GAME styles to prove out first**, choose the **two most visually distinct** so any "they all look the same" risk surfaces immediately:
1. **COUS-ORDEN = VAPORWAVE SORTING-TERMINAL** (the CRT/glitch/emissive treatment is the furthest from the flat base — if this reads, the system has range).
2. **COUSO K.O. = PUNK SCREENPRINT / COMIC HALFTONE** (the only treatment that alters the *fill rendering* into halftone — proves the pack can go fully graphic without losing identity).
Between them they bracket the stylistic extremes (cool-digital vs. printed-analog); EL COUSÓN and the others sit comfortably between, so if these two land the middle four are low-risk.

> **Test plan in one line:** render `comunista__quixort` + `comunista__tee_ko` (+ optionally `cazador__quixort` / `cazador__tee_ko`), background-remove, drop into the engine at ~200px, eyeball across a room. Approve → batch the rest game-by-game.

## C.4 — Naming scheme + engine ingestion (so nothing breaks)
The engine today loads **one** sprite per persona:
`/assets/characters/couso/{sprite}.png` (idle), with an **optional state suffix** `/{sprite}_{state}.png` (`talk|celebrate|hurt`) — see `src/tv/core/CousoSprite.js` and `src/shared/characters.js`. Because the **single-underscore** suffix is already taken by *state*, use a **double-underscore** for the *game* variant so the two namespaces never collide:

```
public/assets/characters/couso/{sprite}.png                 ← base (unchanged; the default everywhere)
public/assets/characters/couso/{sprite}__{game}.png         ← per-game restyle   (NEW)
public/assets/characters/couso/{sprite}__{game}_{state}.png ← per-game + state   (optional, future)
```

…where `{game}` ∈ `{fibbage, split, quixort, survive, bracketeering, tee_ko}` — **the engine `id`s, not the pun names** (the protocol GAME ids are unchanged; puns are display-only). Examples: `comunista__quixort.png`, `cazador__tee_ko.png`, `bebe__survive.png`.

**Minimal, backward-compatible loader change** (so the pipeline ingests variants unchanged when present, and silently falls back when not):
- `CousoSprite` gains an optional `game` param; it tries `{sprite}__{game}.png` first and **falls back to `{sprite}.png`** on miss (the loader already returns `null` on a missing texture and keeps the placeholder — so a partial set is safe; you can ship Quixort+Tee K.O. variants before the other four exist).
- The scene that knows the active game (e.g. each gameplay scene / `GameLobbyScene`) passes its `game` id when constructing the avatar. The phone `cousoThumb` can keep using the **base** sprite (thumbnails are tiny; per-game thumbs are optional polish).
- `characters.js` stays the single source of truth; `sprite` is still the base id — the `__{game}` is derived at load time, not stored per character. **No protocol change, no roster change.** This keeps `tint:"#ffffff"` correct (the treatment is baked into the PNG, not applied as a multiply).

> Net: 54 files named `{sprite}__{game}.png` dropped into the existing folder, plus a ~10-line first/fallback tweak in `CousoSprite.js`. Everything else — selection, no-dupes, spawn anims, SFX, one-liners — is untouched.

## C.5 — QA checklist per generated variant (before you accept it)
- [ ] **Identity:** same curly hair, blue eyes, same face — reads as the same Couso as the base.
- [ ] **Prop survived:** the defining prop is intact and legible (heart-chainsaw / red flag / Israel tee / cubata / cane+mug / sword+shield / fallen scooter / giant M).
- [ ] **Treatment reads at size:** shrink to ~200px — the game's signature (warm-soft / split-light / CRT-glitch / clip-art / neon-spotlight / halftone) is still recognizable, not mush.
- [ ] **Green is clean:** background is solid `#00FF00`, no spill/glow bleeding into it, crisp ink edge → background-removal will be clean.
- [ ] **No text/banner/shadow** crept in.
- [ ] **Pack cohesion:** placed next to a *different* game's variant of the same persona, both still feel like one pack (shared ink + silhouette) yet clearly belong to different worlds.

---

### Appendix — the 54 at a glance (file targets)

| persona ↓ \ game → | fibbage | split | quixort | survive | bracketeering | tee_ko |
|---|---|---|---|---|---|---|
| **bebe** | bebe__fibbage | bebe__split | bebe__quixort | bebe__survive | bebe__bracketeering | bebe__tee_ko |
| **cazador** | cazador__fibbage | cazador__split | cazador__quixort | cazador__survive | cazador__bracketeering | cazador__tee_ko |
| **chainsaw** | chainsaw__fibbage | chainsaw__split | chainsaw__quixort | chainsaw__survive | chainsaw__bracketeering | chainsaw__tee_ko |
| **viejoven** | viejoven__fibbage | viejoven__split | viejoven__quixort | viejoven__survive | viejoven__bracketeering | viejoven__tee_ko |
| **judio** | judio__fibbage | judio__split | judio__quixort | judio__survive | judio__bracketeering | judio__tee_ko |
| **comunista** | comunista__fibbage | comunista__split | comunista__quixort | comunista__survive | comunista__bracketeering | comunista__tee_ko |
| **warrior** | warrior__fibbage | warrior__split | warrior__quixort | warrior__survive | warrior__bracketeering | warrior__tee_ko |
| **accidentado** | accidentado__fibbage | accidentado__split | accidentado__quixort | accidentado__survive | accidentado__bracketeering | accidentado__tee_ko |
| **mouso** | mouso__fibbage | mouso__split | mouso__quixort | mouso__survive | mouso__bracketeering | mouso__tee_ko |

*(9 personas × 6 games = 54 PNGs. Prompts for every cell are written out in full in §B.4, numbered 1–54.)*
