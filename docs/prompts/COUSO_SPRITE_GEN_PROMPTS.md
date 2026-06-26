# Couso sprite generation — exact nano_banana_2 prompts (P10)

The 2 done sprites (`comunista`, `accidentado`) were made with these. Repeat for the other 7.

## Pipeline (per persona) — all callable in-session via ToolSearch
1. `media_upload` (filename + content_type image/jpeg) → get `media_id` + presigned `upload_url`.
2. `curl -X PUT -H "Content-Type: image/jpeg" --data-binary @<raw.jpeg> '<upload_url>'`
3. `media_confirm` (media_id, type:"image").
4. `generate_image` model `nano_banana_pro` (reports as `nano_banana_2`), `resolution:"2k"`, aspect per row below, `medias:[{value:<media_id>, role:"image"}]`, prompt below. Poll `job_display(id)` until `status:"completed"` → `results.rawUrl`.
5. `remove_background` (media_id = the completed image **job_id**, media_type:"image"). Poll → `results.rawUrl`.
6. Download to `public/assets/characters/couso/{sprite}.png`.

**Cost:** 2 cr (image) + 1 cr (bg-removal) = **3 cr per persona** on the free plan. 7 left to do = ~21 cr → needs a top-up (only 4 cr remain).

## Prompt template
> The SAME cartoon character as the reference image: {COSTUME/POSE}. Clean flat vector cartoon, thick black ink outlines, full body, centered, isolated single character on a solid pure green #00FF00 chroma background, no shadow, no text, consistent proportions and colors.

For **poster** personas (banner/title in the ref) ALSO append:
> IMPORTANT: remove ALL text, banners, ribbons and titles; keep ONLY the character {and any defining prop}.

---

## The 9 (✅ = done)

| sprite | raw ref (WhatsApp Image 2026-06-26 at …) | aspect | {COSTUME/POSE} clause |
|---|---|---|---|
| **comunista** ✅ | 09.25.58 | 3:4 | a curly-haired young man with blue eyes, blue bandana, blue button shirt, black trousers and blue sneakers, holding a red hammer-and-sickle flag in a triumphant low-angle hero pose with one fist on his hip. **(append: NO rock, NO decorative stars/marks)** |
| **accidentado** ✅ | 09.27.07 | 1:1 | a curly-haired young man with blue eyes, dazed dizzy expression with little stars spinning above his head, sitting on the ground giving a thumbs-up, blue-and-white sporty outfit, one leg in a white bandage, next to a fallen blue scooter motorbike. **(append poster-strip + keep the fallen blue moto)** |
| **bebe** | 09.24.44 | 3:4 | the SAME character as a small curly-haired sporty toddler / chibi kid, big grin, mid-run dashing pose, no props |
| **cazador** | 09.25.05 | 3:4 | the SAME curly-haired character lounging back on a blue sofa, wearing sunglasses, holding a tall highball "cubata" drink glass, smug relaxed grin. **(append poster-strip + keep the blue sofa, sunglasses and glass)** |
| **chainsaw** | 09.25.33 | 3:4 | the SAME curly-haired character as a comedic horror-movie slasher, menacing grin, holding a chainsaw made of little red hearts, dramatic shading. **(append poster-strip + keep the heart-chainsaw)** |
| **viejoven** | 09.25.39 | 3:4 | the SAME curly-haired character as a sleepy "old young man" in pajamas, sitting in a cozy armchair mid-yawn, slippers. **(append poster-strip + keep the armchair and pajamas)** |
| **judio** | 09.25.48 | 3:4 | the SAME curly-haired character doing a happy little hop, wearing an Israel-flag t-shirt, holding a spinning dreidel top. **(append poster-strip + keep the t-shirt and dreidel)** |
| **warrior** | 09.26.56 | 3:4 | the SAME curly-haired character as a cartoon knight in shining armor, heroic ready stance, holding a "spot destroyer" sword and a round shield. **(append poster-strip + keep the sword and shield)** |
| **mouso** | 09.30.55 | 3:4 | the SAME curly-haired character in a moody cinematic movie-poster pose, leaning against a giant glowing neon letter "M", cool stylish attitude, dramatic lighting. **(append poster-strip + keep the neon M)** |

> Tip: if a poster persona drifts off-model, add the clean **bebe** or **comunista** sprite as a SECOND `medias[]` reference so the face converges. Re-roll (`count` up to 4) and keep the best.
