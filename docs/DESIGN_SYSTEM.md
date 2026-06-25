# DESIGN SYSTEM — "Despedida de Pablo" (Jackbox-style reskin, 2026-06-25)

> Supersedes the old neon palettes in ASSET_MANIFEST.md. User direction: bold flat
> illustration, thick outlines, **warm saturated (NOT neon) palettes**, chunky display
> fonts, playful shapes, each game its own world. **NO emoji, NO neon anywhere.**
> The font CHOICES from the manifest were kept (they're already Jackbox-characterful);
> only the PALETTES are replaced.

## Principles (the Jackbox visual grammar)
1. **Flat, not glow.** Solid fills, thick dark outlines (4-8px @1080p), drop-shadow
   offsets — never neon glow/bloom. Shapes have weight and edges.
2. **Warm & grounded.** Cream/off-white and deep ink backgrounds, not pure black.
   Saturated accents that feel like paint/print, not LEDs. Avoid pure #FFFFFF and
   pure #000000 — use the ink/cream below.
3. **One world per game.** Each game owns a palette + display font + shape motifs so a
   2.5h night never feels samey. The lobby is the warm neutral "home base" between them.
4. **Type does the work.** Big characterful display headings; clean readable body.
   All text rendered in-engine (Pixi) from bundled OFL .woff2 — never baked into AI art.
5. **No emoji.** Use drawn icons / shapes / the Couso mascot instead. (Spanish UI copy
   stays, just no emoji glyphs.)

## Shared neutrals (used by every theme for text/surfaces)
- `ink`      `#1c1a26`  (near-black, warm — default dark surface / outline)
- `ink-soft` `#2e2a3d`  (raised dark surface)
- `cream`    `#f7f0e2`  (warm off-white — default light surface / light text)
- `cream-2`  `#ece2cf`  (secondary cream)
- `paper`    `#fffdf7`  (brightest surface, cards on dark)
- Body text light = `cream`; body text dark = `ink`. Never pure #fff/#000.

## Per-game palettes (NEW — warm, no neon) + fonts

Each palette = `bg` (the world), `surface` (cards/panels), and 2-3 accents. Display font
is the heading; body is the same across the pack for consistency.

| Game | World / mood | bg | surface | accent A | accent B | accent C | Display font (OFL) |
|---|---|---|---|---|---|---|---|
| **Lobby / home** | warm party foyer, deep plum + gold | `#241a33` | `#3a2b4d` | `#f2b138` gold | `#e2654e` coral-red | `#7bbf9e` sage | **Lilita One** |
| **Fibbage** | 70s lounge: walnut, mustard, burnt orange | `#3a2417` | `#5a3a22` | `#e0a52e` mustard | `#c0532b` burnt-orange | `#d9c2a0` oat | **Shrikhand** |
| **Split the Room** | retro sci-fi anthology: dusk indigo, teal, amber | `#1f2740` | `#2c3a5e` | `#3fa89b` teal | `#e8b04b` amber | `#b8c0d8` steel | **Fredoka** (round, friendly; replaces stark Courier) |
| **Quixort** | clean "sorting machine" workshop: slate + lime-mustard + brick | `#23282b` | `#343c40` | `#c4d84a` lime-mustard (muted, NOT neon green) | `#cf6a4a` brick | `#9fb0ab` cool-grey | **Bungee** (chunky industrial) |
| **Survive the Internet** | retro web / scrapbook: cream paper, blueberry, raspberry | `#e9e2d0` | `#fffdf7` | `#3f6db0` blueberry | `#c2476b` raspberry | `#e0a52e` highlighter-amber | **Fredoka** |
| **Bracketeering** | sports print poster: deep teal court, orange, cream | `#10403b` | `#185c54` | `#ef7d34` orange | `#f4d35e` trophy-gold | `#f7f0e2` cream | **Anton** |
| **Tee K.O.** | comic / manga print: cream halftone, ink, tomato + sky | `#f4ecd8` | `#fffdf7` | `#e2533b` tomato | `#3aa0c4` sky | `#1c1a26` ink | **Bangers** |

Body font (all games): **Nunito** (rounded, friendly, very legible at TV distance + on phone).
Mono where needed (Quixort blocks, codes): **JetBrains Mono** or **Space Mono**.

## Component grammar (drawn in code, not AI — research: AI fails at UI/9-slice/text)
- **Cards/panels:** solid `surface` fill, `ink` outline 5px, 18px corner radius, a
  4px offset drop-shadow in `ink` at ~35% — the "sticker" look. No gradients.
- **Buttons (phone):** solid accent fill, `ink` outline, `ink` bottom-shadow that
  collapses on `:active` (the chunky press). Display-font label.
- **Player chips:** rounded pill, player color fill, `ink` outline, cream text.
- **Headings:** display font, `cream` (on dark) or `ink` (on light), with a 3px
  offset shadow in the complementary accent for the printed-poster feel.
- **Mascot:** the Couso caricature (flat, thick-outline, from his real photos) is the
  recurring character — used instead of emoji for personality/roast beats.

## Fonts to bundle (OFL → public/assets/fonts/*.woff2, loaded by Pixi)
Lilita One, Shrikhand, Fredoka, Bungee, Anton, Bangers, Nunito (400/700/900),
Space Mono. All SIL Open Font License — license-clean, bundle the .woff2.

## Music (CC0 loops, per-game mood — matched to the NEW palettes)
- Lobby: warm upbeat lounge/party bed (not EDM/synthwave).
- Fibbage: 70s lounge funk / Rhodes.
- Split: warm retro-sci-fi pad, curious not eerie.
- Quixort: light bouncy puzzle/workshop groove.
- Survive: quirky retro-web / kitsch muzak.
- Bracketeering: brassy sports-hype bed.
- Tee K.O.: driving comic/battle bed.
All CC0 (Pixabay Music + OpenGameArt), seamless loops, OGG.

## What this changes in the build
- LobbyScene + phone.css get reskinned to this system (no neon, no emoji).
- The TV engine's Theme objects (P1) are defined from THIS table.
- ASSET_MANIFEST palettes are superseded by this doc; AI art prompts (P9) re-tuned to
  these warm palettes + "flat illustration, thick outline, NO neon glow".
