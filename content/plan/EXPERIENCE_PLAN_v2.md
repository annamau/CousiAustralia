# Pablo Couso Farewell Roast — EXPERIENCE DESIGN PLAN (v2, hardened)

> **What this is:** the FUN/EXPERIENCE layer — night arc, game flow, host-TV showrunner moments, audio/MC design, drinking integration, run-of-show. **Not** the build architecture or the final jokes. v2 = v1 hardened against an expert cross-check (Godot 4.x APIs, CC0 license terms, Spanish/Galician register, roast structure, drinking-crowd pacing) + a fresh-eyes synthesis check. v1 is preserved at [EXPERIENCE_PLAN_v1.md](EXPERIENCE_PLAN_v1.md).
>
> **Gear:** LITE (creative-experts variant). One-night, reversible, no money/safety surface.

---

## ⚡ What v1 got wrong (corrections, with evidence)

Quoted v1 claim → correction → source.

1. **v1: "Open with Split the Room (warm-up, plant facts)."**
   → **WRONG opener.** Three independent checks (the roast/pacing verifier, the dedicated cold-open research, AND the fresh-eyes synthesis check) agree: Split the Room is *thinky* — it demands creative fill-in writing + social-judgment calibration + tolerating public scoring of how well you read the room, all on a **cold, sober, self-conscious** room. **Jackbox's own blog says it "uses a little more brain power"** and does not list it as an icebreaker ([Jackbox: Break the Ice](https://www.jackboxgames.com/blog/five-jackbox-games-to-help-you-break-the-ice-at-a-party); [PC Gamer: "agonizing"](https://www.pcgamer.com/split-the-room-is-an-agonizing-and-hilarious-party-game-about-making-impossible-decisions/)). **Fix → open with Fibbage** (lowest barrier, everyone bluffs/types immediately, no opinion-exposure — the Party Director's original call); **Split the Room moves to slot 2** once the room is warm.

2. **v1: "Each game ~20–25 min … ~2h core."**
   → **Both numbers wrong.** Party/drinking games peak ~45 min and decline *faster* with alcohol; Jackbox's own per-game lengths are **15–20 min** ([Jackbox PP10](https://www.jackboxgames.com/games/packs/the-jackbox-party-pack-10)). And the real total math (6×18 + break + ceremony + ~20 min of inter-game phone-rejoin/shuffle friction) = **~2h30–2h45, not 2h** ([Mixily 2–3h](https://blog.mixily.com/game-night-ideas/); [drinking-night fatigue](https://cardgamenews.com/what-are-typical-play-times-for-drinking-card-games/)). **Fix → 15–18 min/game, plan the night as 2h30–2h45, OR drop to 5 games to hit a hard 2h. Protect the ceremony slot either way.**

3. **v1: "drunk crowds absorb ≤3 spoken rules."**
   → **Understated.** "≤3 rules / under 2 min" is community folklore, not doctrine — and the real principle is stronger: **eliminate rules explanation entirely**; the host surfaces **one task at the moment it's needed** (Jackbox "Jack Principles": "one task at a time, always know what's next" — [Built In Chicago](https://www.builtinchicago.org/articles/jackbox-games-design-party-pack)), plus a **practice/example round before the competitive round** (Nintendo teach-as-you-play). For **Quixort specifically, sort ONE practice item live before scoring counts.** Drunk players cognitively *tunnel* onto one salient thing ([PMC inattentional-blindness](https://pmc.ncbi.nlm.nih.gov/articles/PMC5748406/)) → one task per screen, giant high-contrast UI.

4. **v1: "≥4 callbacks planted, ≥2 reach finale."**
   → **Over-extrapolated** (fresh-eyes flag). The Roast Writer said **plant 1–2** deliberately, to keep the harvest set lean and land only what genuinely killed. **Fix → plant 2–4 candidates, harvest only the ones that landed; ≥2 reach the finale.** Quantity is not the goal; the "only call back jokes that landed" gate is.

5. **v1 Godot API names (4 bugs that would break code later):**
   → `GPUParticles2D.spread` **does not exist on the node** — `spread` lives on `ParticleProcessMaterial` (`($P.process_material as ParticleProcessMaterial).spread`).
   → `AnimationPlayer.playback_speed` is the **3.x name** — in 4.x it's **`speed_scale`**.
   → `Camera2D.max_offset` **doesn't exist** — write `camera.offset` (Vector2) directly each frame with decaying trauma.
   → "shader-param track" is **not a track type** — animate shader uniforms via a standard **Property/Value track** on the path `material:shader_parameter/<uniform>` (and beware GitHub #87040 in 4.2–4.3 when keying the initial value). The *concepts* are all right; only the names were wrong.

6. **v1: halftone shader "MIT"; Incompetech framing.**
   → Best Godot-4 halftone shader is **CC0, not MIT** (CC0 is *more* permissive). Say "MIT **or** CC0." Incompetech free tier is genuinely CC-BY (credit Kevin MacLeod by name/title/license) — fine, but since the pack has no credits screen, **default to CC0-only music (Pixabay Music + OpenGameArt CC0)** to avoid any attribution obligation. (The $30 Incompetech figure in priors is stale.)

7. **v1/early-v2: "text-only MC, no TTS."**
   → **SUPERSEDED by user decision: the MC is VOICED via local voice clones of the whole group, including Pablo.** The "no TTS" call was about *generic* TTS flattening comedic timing — cloning the actual people defeats it (the joke is *whose* voice it is). User already runs **VoiceBox + Qwen3-TTS 1.7B** locally with 2 clones made. Verified pitfall folded into §6: **Qwen3-TTS defaults to Latin-American Spanish — record reference clips in Castilian** to get the /θ/. Fully offline/pre-generated → OGG into Godot. See §6 for the full pipeline.

---

## ✅ What the cross-check CONFIRMED was right (don't thrash these)

- **The macro roast arc** (warm → personal → peak → reverse → love-beat → last word) is textbook-correct for a *farewell* roast — the hardest thing to get right ([roast structure](https://word.studio/the-art-of-the-roast/)).
- **"Only call back jokes that landed"** — the single sharpest call in the doc; protects against the deadliest roast failure.
- **Non-skippable love-beat + Pablo's ≤60s last word** — correct emotional payload for a going-away event.
- **Locking Castilian for safety** — the `coño/concha/coger/pendejo/marica` region-trap is real ([RAE voseo](https://www.rae.es/dpd/voseo); [Spanish profanity](https://en.wikipedia.org/wiki/Spanish_profanity)). **`remate`** is the correct term; the volume-drop-before / sharp-rise-on-the-punchline cadence is accurate.
- **Outcome-based drinking** (drink falls out of game results, never a timer) — matches "no judgment calls from impaired players" + Self-Determination-Theory agency ([drinking-game design](https://medium.com/@maxvwalbert/the-3-golden-rules-of-designing-drinking-games-4e60949d42e1)). Refinement: prefer **"winner/loser nominates who drinks"** over blanket "everyone drinks" — it attaches a social story to each drink.
- **One midpoint break** — matches consensus; resist a second.
- **All the confirmed Godot 4.x APIs:** `create_tween()`, `TRANS_EXPO`/`TRANS_BACK`, `GPUParticles2D.one_shot`/`explosiveness`, `tween_method`/`tween_callback`/`tween_interval`, `AudioEffectCompressor.sidechain`, `AudioStreamRandomizer.PLAYBACK_RANDOM_NO_REPEATS`, OGG-only loops, body text ≥28px @1080p, "don't trust `AudioStreamPlayer.finished`."

---

## 1. North Star (unchanged)

**Pablo gets lovingly destroyed and the room never flatlines.** Success = no dead-air >~20s between phases; room loud through the peak; roast escalates 3 tiers and pays off the callbacks that landed; ends warm (love-beat + last word + Australia toast) so he leaves celebrated, not ambushed.

---

## 2. Play order — CORRECTED

| Slot | Game | ~min | Roast tier | Why |
|------|------|------|-----------|-----|
| 1 | **Fibbage** | 15–18 | 1 — warm-up | **Zero-barrier opener** — everyone bluffs/types instantly, no opinion-exposure on a cold sober room. Warms the room AND solidifies the Pablo fact-map ("what's actually true about him?") → callback seeds. |
| 2 | **Split the Room** | 15–18 | 1→2 | Now that the room's loose, dilemmas land and start side-arguments; *plants* harder facts (exes, dumb decisions, Australia). Needs a warm room (it's "thinky"). |
| 3 | **Quixort** | 15–18 | 2 | First collective-effort game; argue the rankings ("las ex ordenadas por lo que duraron"). **Practice-sort one item before scoring.** First hard turn on Pablo. |
| — | **BREAK (≤8 min)** | — | — | The only break, at the midpoint, before the peak. |
| 4 | **Survive the Internet** | 15–18 | 3 — **LAUGH PEAK (9/10)** | Pablo's own words weaponized out-of-context. Open post-break with the most explosive content to re-spike energy. |
| 5 | **Bracketeering** | 15–18 | 2→3 descending | Betting + noise on a drunk room; **harvests the callbacks that landed** — funniest lines compete. Loud descent, not a new attack. |
| 6 | **Tee K.O.** | 15–18 (hard cutoff) | HEART PEAK | Drunk creative finale (draw Pablo's Australia shirt) → the **love-beat**. **Reframed as the *heart* peak, not the *laugh* peak** (see correction below). |

**Build order ≠ play order (unchanged, critical):** build = Split→Quixort→Survive→Fibbage→Bracketeering→TeeKO; play = the table above. The host MUST have a **free game-select menu** — never hard-wire the play sequence into the engine.

**Anticlimax guard (fresh-eyes + verifier flag):** the laugh-peak is game 4, then games 5–6 *descend*. That's intentional — **the close lands on AFFECTION and volume-drop, not on out-louding game 4.** Don't try to top Survive the Internet for laughs; let Tee K.O. + ceremony be the macro-scale *remate* (laugh-peak → heart-peak). **Guard:** the last competitive beat before the ceremony (Tee K.O.'s winner reveal + final callback harvest) must have a built-in payoff so the energy doesn't sag *into* the love-beat.

---

## 3. Roast arc + callbacks (corrected counts)

3 tiers (warm/indirect → direct personal → peak, then game-6 reversal to warmth); Australia in all three, shifting register (mockery → brutal absurdity → sincere send-off). **Callbacks: plant 2–4 candidates in games 1–2; at harvest time apply the gate — only resurface the ones that got a real laugh (host flags from vote-win / most-picked); ≥2 land in the finale.** Wiring example: an ex from Split the Room (`{PABLO_EX}`) → Quixort ranking → Bracketeering ("¿qué diría ella ahora?") → the Australia excuse becomes a Tee K.O. shirt slogan, then the *sincere* finale line.

**The 8 fact categories the night needs** (from the Roast Writer — v1 silently dropped this; restored, and it feeds the partner facts-checklist directly): **A** exes/romantic history, **B** dumb/tonta decisions, **C** the Australia decision (stated reason vs. what the group really believes), **D** vices/recurring behaviors, **E** catchphrases/verbal tics, **F** career/life failures & near-misses, **G** self-image vs. reality, **H** Australia-specific material. Every Pablo-token must resolve to a real, group-verified fact in one of these — generic placeholders are a failure state.

**Roast not cruel:** mock behavior/choices not core identity; honor the no-go list (O1); the night ends on the non-skippable love-beat; Pablo's ≤60s unscripted last word is non-negotiable.

---

## 4. Showrunner moment catalog (host TV) — Godot names CORRECTED

The TV is a TV show, not a quiz screen. Reusable beats, every reveal = anticipation→payoff:

| Moment | Feel | Godot 4.x (corrected) | Audio |
|--------|------|----------------------|-------|
| **A. Title sting** | Theme slams, 1–2s | `create_tween()` `TRANS_EXPO`/`TRANS_BACK` overshoot on logo pos+scale; `GPUParticles2D` `one_shot`, `explosiveness 0.98`; **spread set on `ParticleProcessMaterial`, not the node** | sting |
| **B. Drumroll** | Lean-in, **2.0–2.5s** | looping `AnimationPlayer`, ramp **`speed_scale`** 1→3 (NOT `playback_speed`) | drumroll bed ramps |
| **C. Answer reveal** | Punch then beat; hold ≥1.5s | text slam → `tween_interval(1.5)` → attribution slides up; small shake via writing `camera.offset` | "ba-dum" |
| **D. Scoreboard drama** | Rank changes are a story | `tween_method` count-up; bars slide EASE_IN_OUT; green/red delta arrows; **Pablo's row tagged** (skull/🇦🇺) | suspense sting |
| **E. Crown/winner** | Biggest moment | 200-particle `one_shot` burst (`explosiveness 0.98`); crown drop BOUNCE; bigger `camera.offset` shake | fanfare on first crown frame |
| **F. Pablo roast beat** (recurring) | Spotlight Pablo | dim others to alpha 0.3, pulse Pablo's border in accent, animate 🇦🇺, 2–3s | crowd "ooh" |

**Pablo-detection (Showrunner open question O7, now decided):** identify Pablo by a **host-set flag at lobby** (the host marks which joined player is Pablo), not a fragile name-match. The roast-beat (Moment F) keys off that flag.

**10-foot rules:** body ≥28px, hero ≥48px, scores ≥56px @1080p (double at 4K); no lines <2px; avoid pure #FFFFFF (use #f1f1f1); screen shake (`camera.offset`) ≤~40px, trauma 0.6–0.8 for big moments; **no static frame >3s** (every phase has a low-amplitude idle loop); theme switch through a black wipe ≥0.5s. **Scoreboard max-players (Showrunner open Q, now decided):** design the grid for **up to 8 rows** (the planning default); if >8, switch to a 2-column or smaller-row layout — don't let names/scores collide.

**Energy-plateau guard (Party Director trap, v1 dropped):** games 3–4 are the danger zone (~45 min in, novelty gone). The **break lands exactly there**, and **Survive the Internet (game 4) opens post-break with the most explosive content** to re-spike — that placement *is* the mitigation, now stated explicitly.

---

## 5. Per-theme expression + transitions (unchanged from v1, names verified)

Each game = its own Godot `Theme` resource + dedicated `CanvasLayer` shader loaded/unloaded as a unit. **Portal/Neon = "home base"** 5–10s palate-cleanser between games. CRT/scanline shader (MIT options exist on godotshaders.com) for Split the Room (medium) & Quixort (heaviest); halftone (CC0) for Tee K.O.; 70s film-grain for Fibbage; Y2K dial-up gag + fake-website render templates for Survive the Internet; sports-ticker + neon-grid pulse for Bracketeering. Transition = OUTRO → black WIPE (theme-shaped) ≥0.5s while themes swap → INTRO sting, Portal interstitial between. (Full per-game detail in v1 §5 — unchanged.)

---

## 6. Audio + MC (Galician seasoning added; Godot audio bugs noted)

**Audio model:** discrete named cues per game-state (lobby/write/vote/reveal/scoreboard/win). Bus tree `Master ← BGM ← SFX ← Voice`; duck BGM under Voice via `AudioEffectCompressor` `sidechain="Voice"`. **OGG Vorbis only** (MP3 click is inherent, not a bug). Sync SFX via `AnimationPlayer` Method-Call track or `Tween.tween_callback` — never `finished` for critical logic. `AudioStreamRandomizer` `PLAYBACK_RANDOM_NO_REPEATS` standalone — **do NOT nest it in `AudioStreamPlaylist`/`AudioStreamInteractive`** (live bugs #104684/#105929). Pre-warm streams (mobile latency >500ms). **Loop-fatigue: ≥2 variants for any timed phase** (tolerable ~2 reps, repellent past ~5). SFX set: submit_blip, everyone_in, drumroll(2–2.5s), reveal_sting, correct_ding, wrong_buzz (distinct sample), vote_tick, countdown_30 (Jeopardy-style 30s tick-tock — source the broadcast 136 BPM version), win_fanfare, whoosh, crowd_ooh, glitch_stab. **Music CC0-only** (Pixabay Music + OpenGameArt CC0, per-asset verified) so no credits screen needed.

**MC = "El Presentador"** — washed-up, over-caffeinated late-night host who loves these idiots and will destroy them. **Peninsular Castilian spine, TUTEO always**, tío/macho/chaval, profanity as texture (joder/hostia/gilipollas/cabrón); rapid-fire ascending mini-climaxes to a **remate** — landed with a **strategic pause before the punchline** + naturalistic/deadpan delivery (NOT a "volume-drop-then-sharp-rise," which is folk theory — acoustic studies show punchlines are actually *lower and slower*, [Pickering et al. 2009](https://www.researchgate.net/publication/233315855_Prosodic_Markers_of_Saliency_in_Humorous_Narratives)). Safest pure-texture words = *tío/joder/hostia*; *gilipollas/cabrón* keep insult weight so they need the affectionate framing. Per-game voice shift: 70s crooner (Fibbage), hyped sports commentator (Bracketeering), glitchy terminal AI (Quixort), shonen narrator (Tee K.O.), sarcastic Y2K drawl (Survive).

**NEW — Galician seasoning (Pablo Couso is Galician):** *Couso* is unmistakably Galician, and a Galician guest *expects* it mined — ignoring it wastes the most personal lever in the roast. **Castilian spine + Galician seasoning, NOT full Galician** (full Galician sentences read as a costume and break one-task clarity for drunk listeners). Season with: **retranca** (the deadpan, indirect, double-meaning Galician humor register — this is the real engine), plus lexical markers *carallo* (the signature exclamation), *riquiño*, *troula* (a night out), *malo será* (the optimistic shrug), *meu/rapaz*, and the morriña/"volver a Galicia" beat as *material*. Phonetic flavor: closed final vowels (o→u, e→i), soft sing-song intonation. ([Real Academia Galega on retranca]; diaspora Galicians default to Castilian, so the friends' actual language is Castilian.)

**MC VOICE — CLONED FRIEND VOICES (UPDATED, supersedes v1/early-v2 "text-only").** The MC is **voiced**, using **local voice clones of the group — including Pablo himself.** This is the single best upgrade to the pack: the joke isn't TTS quality, it's *"that's literally Javi's voice saying that"* and *"that's PABLO's own voice incriminating himself."* The earlier "no TTS" call was about *generic* TTS flattening comedic timing — cloning the actual people defeats that objection, and the novelty carries any line that lands slightly flat.

- **Stack (what the user already runs locally): VoiceBox + Qwen3-TTS 1.7B.** Note: **VoiceBox is a *frontend*** (voicebox.sh, Jamie Pine) that *wraps* engines — Qwen3-TTS is the backend doing the cloning. They are one pipeline, not two. 2 voices (user + partner) already cloned; clone the rest of the group + Pablo the same way.
- **Everyone cloned, incl. Pablo** → unlocks the killer gag: **Pablo's own cloned voice reads self-incriminating lines** (devastating in Survive the Internet and Fibbage). Each game can pick which cloned voice "hosts" it (rotating MC) and Pablo's voice can be weaponized in the content.
- **⚠️ Castilian pitfall (verified):** Qwen3-TTS **defaults to Latin-American Spanish and won't reliably produce the Castilian /θ/** (the "th" in *cinco/gracias/Couso*). **Fix = record every reference clip IN CASTILIAN** — the clone tracks the reference's accent (text prompts like "acento castellano" are unreliable; the *sample* is what works). Community Castilian voice pack exists as a baseline ([Qwen3-TTS Spanish voices](https://github.com/QwenLM/Qwen3-TTS/discussions/300)).
- **Comedic delivery:** Qwen3-TTS 1.7B follows per-line Spanish instructions ("Habla con sarcasmo y desprecio, ritmo rápido"). **Pro move: record each reference clip *in character*** (smug / dismissive / hyped) — the model captures pitch range + rhythm from the reference, so an expressive sample → expressive output. No content filter locally → *gilipollas/hostia/coño/carallo* pass through fine.
- **Built-in fallback, zero install:** if Qwen3-TTS is inconsistent on Castilian or expressiveness for a voice, **switch VoiceBox's engine to Chatterbox Multilingual** (bundled in VoiceBox; has a *dedicated es-ES Castilian model*). Standalone fallback: XTTS-v2.
- **Offline batch pipeline (it's all pre-generated — not real-time):** write Spanish script → batch-generate per cloned voice (Python API is more scriptable than the GUI for a few hundred lines) → **2–3 takes on the key punchlines, pick best** (flat output usually = weak reference clip, re-record it) → `ffmpeg -i in.wav -c:a libvorbis -q:a 4 out.ogg` → drop OGG into Godot. Pre-generate everything before the party.
- **Consent (willing friends → ~zero legal risk, but do it clean):** each person records their own sample + a one-line spoken consent ("Yo, [nombre], doy permiso para clonar mi voz para la despedida de Pablo"). The only real line: never clone a voice without the person knowing — and that includes deciding Pablo's clone is fair game *because he's in on the bit*.
- **Per-game voice character** still applies (70s crooner, hyped sports commentator, glitchy terminal AI, shonen narrator, sarcastic Y2K drawl) — now achieved by picking the cloned voice + per-line emotion instruction that fits each theme. The Quixort terminal-AI voice is the natural home for the most robotic/processed clone.

**Audio energy arc:** warm-up (Portal loop low, MC banter) → build (rotate beds, MC escalates crudeness) → **laugh-peak (games 4–5: biggest beds, crowd_ooh, drumrolls)** → **heart-finale (strip to one ascending bed, kill music under a long drumroll, MC drops to a whisper then explodes on the winner)**.

---

## 7. Drinking integration (outcome-based, refined)

Prefer **"loser/winner nominates who drinks"** over blanket "everyone drinks" (attaches a social story; preserves agency). Universal: **Pablo scores 1st → everyone else drinks** (guest of honor, never punished for winning). Per game as v1 §7 (Fibbage wrong-pick, Split minority, Quixort wrong-placement, Survive made-Pablo-laugh, Bracketeering bad-bet, Tee K.O. losing-shirt). **Australia running gag:** any natural in-game Australia reference (kangaroo/vegemite/flight-length/"crikey") lets you nominate anyone to drink. Never timer-based. Build a **chill-down** into the back of the night (stop pushing drinks before the ceremony).

---

## 8. Run-of-show — CORRECTED to ~2h30–2h45

| Time | Beat | Notes |
|------|------|-------|
| 0:00 | Arrival + setup (10m) | QR join, **test WiFi reach**, everyone on a phone, **dedicated no-phone host** runs the laptop |
| 0:10 | **Fibbage** (~16m) | zero-barrier warm-up |
| 0:31 | **Split the Room** (~16m) | now-warm room; plant harder facts |
| 0:52 | **Quixort** (~16m) | practice-sort first; first hard turn |
| 1:13 | **BREAK** (≤8m) | the only break, at the midpoint |
| 1:21 | **Survive the Internet** (~16m) | **LAUGH PEAK** — open with the most explosive content |
| 1:42 | **Bracketeering** (~16m) | callback harvest, loud descent |
| 2:03 | **Tee K.O.** (~18m, hard cutoff) | creative HEART finale; over time → sudden-death vote |
| 2:26 | **Australia Send-Off Ceremony** (~10m) | NOT in-game: winning shirt frozen → each guy one sentence (savage OR "te echaré de menos") → **Pablo's ≤2-min rebuttal** → host's one sincere line → group toast → **screenshot the winning shirt to the group chat** = the souvenir |
| **~2:36** | **end** | realistic total **~2h30–2h45** incl. ~3–5 min/transition friction. **To hit a hard 2h: cut to 5 games. Never cut the ceremony.** |

**Host hard rules:** start each game within ~3 min of the previous; if the room's arguing/drinking, start anyway (the game teaches itself via one-task prompts + practice round); never re-explain rules to latecomers; **scripted filler bit per transition** (a Pablo fact, a dumb Australia question, a drink rule) so score-screen dead air never kills the room.

---

## 9. Top traps (cross-expert, consolidated)

1. **Cold open kills it** — never open sober with a thinky/creative game; **Fibbage first**, Split the Room second.
2. **Rules black hole** — eliminate rules; host teaches one task at the moment + a practice round (Quixort especially).
3. **Score-screen dead air** — scripted filler bit per transition + idle animation (no static frame >3s).
4. **Instant reveal, no anticipation** — mandatory 2–2.5s drumroll + ≥1.5s hold, non-skippable in the reveal state machine.
5. **Unreadable/cut scoreboard** — enforce font minimums + **animate** rank changes; test on a real TV at 3m; design for ≤8 rows.
6. **Energy plateau games 3–4** — break + explosive Survive-the-Internet open is the mitigation.
7. **No callbacks → feels random** — wire planted callbacks into 4–6; harvest only what landed.
8. **Ends brutal not warm** — love-beat + Pablo's last word are non-skippable even if energy's low.
9. **Anticlimax after the game-4 peak** — reframe the close as the *heart* peak; give Tee K.O.'s last beat a built-in payoff.
10. **MC fatigue / region-mix** — rotate catchphrase pools; Castilian spine + light Galician seasoning, never full Galician.
11. **Overrun** — it's a 2h30–2h45 night; cut to 5 games for a hard 2h, never the ceremony.

---

## 10. Open questions (still yours)

- **O1:** Roast consent — does Pablo know? Any genuinely off-limits topics? (Defaulted: configurable no-go list + setup beat.) **Surface the no-go list before content is written — fact-starvation/punching-down is the deadliest roast trap.**
- **O2:** Exact player count + TV resolution. (Defaulted ~6–8 / 1080p; scoreboard built for ≤8 rows.)
- **O3:** Dedicated non-playing host, or does a player run the laptop? (Plan assumes a dedicated host — strongly recommended; the host carries pacing + filler bits + callback flagging.)
- **O5:** CC0-only music, or is a CC-BY credits slide acceptable? (Defaulted CC0-only.)
- **O6:** Output device — phone speakers vs. BT speaker vs. PA — sets ducking depth. (Assumed one room BT/PA.)
- *(O4 resolved: callback_eligible auto-flagged from vote-win/most-picked, host can override. O7 resolved: Pablo identified by host-set lobby flag, not name-match.)*

---

## 11. Ready-to-start step (one concrete next action)

**Produce the Pablo facts-gathering checklist for your partner**, organized by the **8 fact categories** in §3 (with explicit "necesitamos el orden real de esto" lines for the Quixort roast-rankings), plus a clearly-separated **ASSETS/FOTOS** section. This is the artifact that unblocks everyone: the partner gathers real facts/photos against it while the games get built, and every `{PABLO_*}` token traces back to a line on it. It's also where the **no-go list (O1)** gets captured.

---

*This is an experience-design brief. Screens, the content banks, and the build phases get built against it later (the phases-executor consumes the build plan, which is separate).*
