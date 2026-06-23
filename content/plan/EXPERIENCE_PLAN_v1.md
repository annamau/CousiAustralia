# Pablo Couso Farewell Roast — EXPERIENCE DESIGN PLAN (v1)

> **Scope:** the FUN/EXPERIENCE layer only — the night's emotional arc, game flow, host-TV "showrunner" moments, audio/MC design, drinking-game integration, and the party-night run-of-show. **NOT** in scope: the networking/build architecture (decided separately) and the final written jokes (later content work). This plan is a creative brief that screens + content get built against later.
>
> **Gear:** LITE (creative-experts variant). Reversible, one-night, no money/safety surface. 4 researched experts (Party Experience Director, Showrunner/Game-Feel, Audio & MC, Roast/Comedy Writer), conflicts surfaced, one combined cross-check.
>
> **Locked context:** Spanish (peninsular Castilian register), guys group all 27–28, drinking, 18+ roast of **Pablo Couso** (moving to **Australia**). Everyone plays from phones; Godot host = the TV. Build order easiest→hardest; **play order differs** (see §2).

---

## 0. Decisions made with planning defaults (override anytime)

These were going to be user questions; the permission prompt failed, so I took safe, reversible defaults and surfaced them here. Change any and the plan adjusts.

1. **Roast consent / no-go topics** → planned for a **configurable no-go list** + a consent/setup beat that works whether or not Pablo knows it's a roast. *(If "he knows, nothing off-limits" → the peak can go harder; if "surprise" → add a reveal moment at the open.)*
2. **Players / TV** → **~6–8 players, 1080p TV**. Drives scoreboard density, Bracketeering 8-answer bracket, and font minimums (≥28px body, ≥48px hero). *(4K → double all sizes; ~4–5 players → games need extra rounds / house-filler answers.)*
3. **MC Spanish lane** → **peninsular Castilian** (tío / joder / hostia / gilipollas / cabrón). Locked because region-mixing is a real trap (coño/concha/coger/pendejo/marica all flip meaning across regions).

---

## 1. The North Star (the one thing the night is graded on)

**Pablo gets lovingly destroyed and the room never flatlines.** Concretely, the night succeeds if:
- **Energy:** no dead-air gap > ~20s between phases; the room is loud/laughing through the peak (games 4–5).
- **Roast lands:** the roast escalates across 3 intensity tiers and pays off ≥4 planted callbacks in the back half.
- **It ends warm:** the final 10 minutes turn the roast into affection — the love-beat + Pablo's last word + the Australia toast — so he leaves celebrated, not ambushed.

These are the experience KPIs (energy / laughter / callback payoff / warm landing), not p95 latency — appropriate for a party plan.

---

## 2. Play order — RESOLVED (≠ build order)

The two experts disagreed on the opener and where the peak sits. They **agreed** on the shape (warm → escalate → brutal peak → descend → love) and on **Survive the Internet = the brutal peak** and **Tee K.O. = last (creative finale + love-beat)**. Resolution honors both:

| Slot | Game | Roast tier | Why this slot |
|------|------|-----------|---------------|
| 1 | **Split the Room** | 1 — warm-up (3/10) | No skill, no drawing; gently *plants* facts (exes, dumb decisions, Australia). Roast Writer's fact-planting round. |
| 2 | **Fibbage** | 1→2 (5/10) | Party Director's social-reads warm-up; "what's actually true about Pablo?" solidifies the fact map → callback seeds. |
| 3 | **Quixort** | 2 (7/10) | First collective-effort game; room's loose enough to argue rankings ("las ex ordenadas por lo que duraron"). First hard turn on Pablo. |
| — | **BREAK (≤8 min)** | — | Bathroom/refill at the exact midpoint, before the peak. One break only. |
| 4 | **Survive the Internet** | 3 — **PEAK (9/10)** | Pablo's own words weaponized out-of-context. Open post-break with the most explosive content to re-spike energy. |
| 5 | **Bracketeering** | 2→3 descending (7/10) | Betting + noise on a drunk room; **harvests callbacks** from games 1–2 — funniest lines of the night compete. Releases pressure while still loud. |
| 6 | **Tee K.O.** | 5→2 (love landing) | Drunk creative peak (everyone draws Pablo's Australia shirt); ends on the **love-beat** + Pablo's last word + toast. |

**Critical architectural note:** this **play order ≠ the locked build order** (build = Split→Quixort→Survive→Fibbage→Bracketeering→TeeKO). The host MUST have a **free game-select menu** so any game launches in any order — do NOT hard-wire the play sequence into the engine. Build order and play order are independent.

---

## 3. The roast arc (3 tiers + callbacks)

**Escalation:** Tier 1 (games 1–2, playful/indirect — never humiliate Pablo directly yet) → Tier 2 (games 3 + 5, direct personal) → Tier 3 (game 4 peak, then game 6 reverses to warmth). No tier skipped, no backtrack until the deliberate game-6 reversal. The Australia move appears in **all three tiers**, shifting register each time: mockery (T1) → brutal absurdity (T2/peak) → genuine send-off (T3).

**Callback architecture (the biggest "satisfying vs random" lever):**
- Each Pablo-fact token carries a `callback_eligible` flag, set true only after it **gets a real laugh** in an early game (tracked by host: it won a vote / was the most-picked answer).
- **Plant in games 1–2, harvest in games 4–6.** ≥4 callbacks planted, ≥2 reaching the finale.
- Example wiring: an ex named in Split the Room (`{PABLO_EX}`) → reappears in the Quixort "ex ranking" → becomes a Bracketeering prompt ("¿qué diría ella ahora?") → the Australia excuse from game 1 becomes a Tee K.O. shirt slogan and then the *sincere* finale line.
- **Rule:** only call back jokes that **landed** — a callback to a joke that died doubles down on failure.

**Keep it roast not cruel:** mock behavior/choices, never core identity; honor the no-go list; the night must end on the love-beat. Pablo's **last word** (≤60s unscripted rebuttal) is non-negotiable — it converts "group piled on one guy" into "friends said goodbye."

---

## 4. The Showrunner moment catalog (host TV screen)

The TV is a **TV show**, not a quiz screen (Jackbox "Jack Principles": one task at a time, always signal what's next, react to specific players). Reusable beats — every reveal gets anticipation→payoff:

| Moment | Feel | Godot 4.x technique | Audio sync |
|--------|------|---------------------|-----------|
| **A. Title sting** | Theme slams the room, 1–2s | `create_tween()` EXPO/BACK overshoot on logo pos+scale; `GPUParticles2D` burst | sting cue |
| **B. Drumroll / anticipation** | Lean-in, **2.0–2.5s** before any reveal | looping `AnimationPlayer` on a "???" element, ramp `playback_speed` 1→3 | drumroll bed ramps |
| **C. Answer reveal** | Punch, then a beat to laugh; hold ≥1.5s | text slam (EXPO/BACK) → `tween_interval(1.5)` → attribution slides up; `Camera2D` trauma 0.3 | "ba-dum" on slam |
| **D. Scoreboard drama** | Rank changes are a story | `tween_method` count-up numbers; bars slide EASE_IN_OUT 0.8s; green/red delta arrows; Pablo's row gets a permanent skull/🇦🇺 tag | suspense sting on bar start |
| **E. Crown / winner** | Biggest moment — go big | 200-particle burst (`explosiveness 0.98`, `spread 360`); crown drop BOUNCE; `Camera2D` trauma 0.7 | fanfare on first crown frame |
| **F. Pablo roast beat** (recurring) | Spotlight Pablo when singled out | dim all other tiles to alpha 0.3, pulse Pablo's border in theme accent, animate a 🇦🇺 icon, 2–3s | crowd "ooh" |

**Host-screen hard rules (read at 3m / TV distance):** body text ≥28px, hero labels ≥48px, scores ≥56px, no lines <2px, avoid pure #FFFFFF (use #f1f1f1), screen-shake `max_offset` ≤40px (trauma 0.6–0.8 for big moments, never 1.0), no static frame >3s (every phase has a low-amplitude idle loop), every theme switch goes **through a black wipe** ≥0.5s. **Juice that READS at TV distance:** big screen shake, full-screen color flashes, large low-density particle bursts, bold EASE_OUT slams, dimming-to-focus. **Wasted at distance:** thin-stroke animation, fine particles, subtle easing differences, sub-100ms flashes, <32px icon animations, high chromatic aberration (eye strain).

---

## 5. Per-theme expression + transitions

Each game = its own Godot `Theme` resource + a dedicated `CanvasLayer` shader, loaded/unloaded as a unit (no theme bleed). The **Portal/Neon** theme is "home base": a 5–10s palate-cleanser interstitial between games so the crowd always returns home before being sent somewhere new.

- **Portal (neon party):** low-opacity scanlines baseline + neon-glow borders. The neutral ground.
- **Split the Room (Twilight-Zone sci-fi):** medium CRT scanlines; reveal text **types in**; vote split as an oscilloscope dial; slowest, most deliberate pacing.
- **Fibbage (70s lounge):** warm sepia + film-grain; reveal cards **flip** like game-show cards; wood-panel leaderboard; gold-coin particles.
- **Quixort (hacker terminal):** heaviest CRT (high scanline + chromatic aberration); char-by-char typewriter; scores as scrolling terminal output; matrix-rain on sort events; everything rectangular.
- **Survive the Internet (Y2K/vaporwave):** "dial-up loading" transition gag; marquee-scroll reveals; pixel-star particles; slow sunset-grid scoreboard bg. **Signature visual = fake-website render templates** (review w/ stars, news headline + attributed pull-quote, check-in, crowdfunding, photo) showing the original author's name as the apparent speaker.
- **Bracketeering (sports arena):** punchy hard cuts (not soft fades); live sports-ticker scoreboard; neon grid pulses on scoring; highest camera shake; spark/light-beam particles.
- **Tee K.O. (anime/comic):** halftone-dot shader; speed-lines from reveal center; onomatopoeia ("¡POW!", "¡JA!") slams; rotating-star sparkle ring on winner.

**Transition = 3 beats:** OUTRO (winner plays out) → WIPE (black, theme-shaped: curtain-pull/static-burst/speed-line) ≥0.5s while themes swap underneath → INTRO (new title sting). Portal interstitial between.

---

## 6. Audio + MC design

**Model:** **discrete named cues per game-state** (Jackbox-style: lobby / write / vote / reveal / scoreboard / win), NOT adaptive/generative. Bus tree `Master ← BGM ← SFX ← Voice`; duck BGM under the Voice bus via `AudioEffectCompressor` with `sidechain="Voice"`. **OGG Vorbis only** for loops (MP3 clicks). Sync SFX to visual beats via `AnimationPlayer` Method-Call track or `Tween.tween_callback` — never the `finished` signal for critical logic. `AudioStreamRandomizer` (`PLAYBACK_RANDOM_NO_REPEATS`) so reused stings never tire the ear. Pre-warm streams (mobile latency >500ms). Loop-fatigue heuristic: a loop tolerable ~2 reps, repellent past ~5 — give timed phases ≥2 variants.

**SFX vocabulary:** submit_blip, everyone_in, drumroll (2–2.5s, R-B2), reveal_sting, correct_ding, wrong_buzz (distinct sample from correct), vote_tick, **countdown_30** (Jeopardy-style 30s tick-tock for timed thinking), win_fanfare, whoosh_transition, crowd_ooh (brutal roast), glitch_stab (Quixort errors). Source: Kenney CC0 packs (UI Audio / Interface / Casino / Digital), Freesound CC0-filtered only.

**Per-theme music beds (CC0 — Pixabay Music + OpenGameArt CC0 = zero attribution; Incompetech is CC-BY unless paid, so prefer the first two):** Portal = synthwave/EDM; Split the Room = moody analog sci-fi pads; Fibbage = lounge funk/Rhodes; Quixort = glitch minimal-techno/modem; Survive = slowed mall-muzak vaporwave; Bracketeering = stadium-organ hype; Tee K.O. = driving J-rock battle.

**MC = "El Presentador"** — a washed-up, over-caffeinated late-night host who loves these idiots but will destroy them. **Peninsular Castilian, TUTEO always** (tú, never vos), tío/macho/chaval, profanity as texture not shock. Rapid-fire, ascending mini-climaxes to a **remate** (volume drop before the punchline, sharp rise on it). Catchphrase patterns: cold open ("Muy buenas, panda de degenerados…"), pre-reveal ("A ver, a ver… redoble, que esto duele"), the call-back tag ("…otra vez tú, cómo no"). **Per-game voice shift:** 70s crooner (Fibbage), hyped sports commentator (Bracketeering), glitchy terminal AI (Quixort), shonen narrator (Tee K.O.), sarcastic Y2K drawl (Survive). *(These are tone directions; the actual roast lines are later content work.)*

**TTS vs text — RESOLVED: text-only on-screen MC.** Even best-2026 Spanish TTS (ElevenLabs v3) flattens the comedic *remate*, and the "joking/sarcastic/announcer" style tags are **English-only** on Azure & Google. So each guy performs the line with real human timing. **Hybrid exception:** TTS allowed only for the on-theme robotic **Quixort terminal voice** and short non-comedic system stings ("¡Tiempo!").

**Audio energy arc:** warm-up (Portal loop low, MC banter) → build (rotate beds, full SFX, MC escalates crudeness game by game) → peak (games 4–5: biggest hype beds, crowd_ooh, drumrolls everywhere) → finale (strip to a single ascending bed; kill music under a long drumroll; MC drops to a whisper then explodes on the winner with the night's loudest fanfare).

---

## 7. Drinking-game integration (outcomes, never timers)

Universal: **whenever Pablo scores 1st in any round, everyone else drinks** (he's the guest of honor, never punished for winning). Per game: Fibbage — drink if you pick wrong, double if Pablo's lie fooled you. Split the Room — drink if you're in the minority; if a dilemma hits 100% consensus, Pablo drinks. Quixort — each wrong placement everyone sips; perfect sort → Pablo drinks to celebrate. Survive — if your twist makes Pablo visibly laugh, he drinks + nominates; if a post about him gets no laugh, the poster drinks. Bracketeering — bet on the losing side, drink; predict Pablo's vote right, reward sip. Tee K.O. — losing shirt drinks; Pablo's shirt wins all → everyone drinks; finishes last → Pablo solo, room cheers. **Australia running gag:** any natural in-game Australia reference (kangaroo, vegemite, flight length, "crikey") lets you nominate anyone to drink.

---

## 8. Party-night run-of-show (~2h core + ceremony)

| Time | Beat | Notes |
|------|------|-------|
| 0:00 | Arrival + setup (10m) | QR join, test WiFi reach, everyone on a phone, **no-MC host** runs the laptop |
| 0:10 | **Split the Room** (~20m) | warm-up, plant facts |
| 0:33 | **Fibbage** (~20m) | social-reads warm-up |
| 0:55 | **Quixort** (~22m) | first hard turn |
| 1:17 | **BREAK** (≤8m) | the only break, at the midpoint |
| 1:25 | **Survive the Internet** (~22m) | **PEAK** — open with the most explosive content |
| 1:48 | **Bracketeering** (~22m) | callback harvest, loud descent |
| 2:10 | **Tee K.O.** (~25m, hard cutoff) | creative finale; if over time → sudden-death vote |
| 2:35 | **Australia Send-Off Ceremony** (~10m) | NOT in-game: winning shirt frozen on screen → each guy one sentence (savage OR "te echaré de menos") → **Pablo's ≤2-min rebuttal** → host's one sincere line → group toast → screenshot the winning shirt to the group chat as the souvenir |

**Host hard rules:** start each game within ~3 min of the previous ending; if the room's arguing/drinking, start anyway (the game teaches itself); never re-explain rules to latecomers; have a **scripted filler bit per transition** (a Pablo fact, a dumb Australia question, a spontaneous drink rule) so score-screen dead air never kills the room. To hit a hard 2h, trim Bracketeering to 2 rounds — **never cut the ceremony** (it's the emotional payoff).

---

## 9. Top traps to avoid (cross-expert)

1. **Cold open kills it** — never open sober with a creative game (Tee K.O./Survive); Split the Room/Fibbage first.
2. **Rules black hole** — drunk crowds absorb ≤3 spoken rules; show one example round, host talks *over* it not before it.
3. **Score-screen dead air** — every transition needs a scripted filler bit + an idle animation on screen (no static frame >3s).
4. **Instant reveal with no anticipation** — mandate the 2–2.5s drumroll + ≥1.5s hold; build it into the reveal state machine as non-skippable.
5. **Unreadable/cut scoreboard** — enforce font minimums and **animate** rank changes (the count-up + slide IS the drama); test on a real TV at 3m.
6. **No callbacks → feels random** — wire ≥4 planted callbacks into games 4–6; only harvest jokes that landed.
7. **Ends brutal, not warm** — the love-beat + Pablo's last word are structurally non-skippable, even if energy is low.
8. **MC catchphrase fatigue / region-mix** — rotate catchphrase pools; stay in one Castilian lane.

---

## 10. Open questions (carried, not blocking)

- **O1 (you):** Roast consent — does Pablo know? Any genuinely off-limits topics? (Defaulted to configurable no-go list + setup beat.)
- **O2 (you):** Exact player count + TV resolution. (Defaulted ~6–8 / 1080p.)
- **O3 (you):** Is there a dedicated non-playing host/MC, or does a player run the laptop? (Plan assumes a dedicated host with no phone — strongly recommended.)
- **O4:** Reaction-tracking mechanism for `callback_eligible` — does the host auto-flag "this got a laugh" from vote wins, or does the host manually mark it? (Plan assumes auto from vote/most-picked.)
- **O5:** Is a CC-BY attribution slide acceptable, or strictly CC0-only music? (Plan defaults CC0-only to avoid a credits screen.)
- **O6:** Output device — phone speakers vs. BT party speaker vs. PA — sets ducking depth/bass floor. (Plan assumes a single room BT/PA.)

---

*Next: expert cross-check of this v1 against live ground truth (Godot 4.x APIs, CC0 license terms, Spanish-register accuracy, roast-structure soundness), then a fresh-eyes synthesis check, then v2.*
