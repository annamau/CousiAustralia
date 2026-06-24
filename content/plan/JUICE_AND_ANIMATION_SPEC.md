> ⚠️ **STACK SUPERSEDED (2026-06-24 PixiJS pivot).** Every Godot 4.7 API name below
> (Camera2D, GPUParticles2D, AnimationPlayer, AudioStreamRandomizer, .tscn) is DEAD.
> This doc is retained ONLY for its **feel design and the named juice CONSTANTS**, which
> port verbatim. The PixiJS implementation is `docs/specs/TV_ENGINE_SPEC.md`; the locked
> contract is `docs/CONTRACT.md`. Read the Godot→Pixi translation table in the TV spec.

# Juice & Animation Spec — Pablo Couso Roast Pack (Godot 4.7 — DESIGN ONLY, APIs superseded)

> Companion to [TECHNICAL_BUILD_PLAN.md](TECHNICAL_BUILD_PLAN.md). Consumed by the **Animation / Juice Engineer** role (build plan §9). This doc owns *feel* — every `AnimationPlayer` track, `create_tween()` call, `GPUParticles2D` burst, `Camera2D.offset` shake, shader-uniform animation, and `AudioStreamPlayer` sync that turns the TV from a quiz screen into a TV show.

> **Status:** Architecture-locked against the build plan. All node names, method calls, and timings here are normative — implement them, don't redesign them. Where this doc and the build plan name the same constant, the build plan APPENDIX is the single source of truth.

> **Scope boundary (from the roster):** the Animation/Juice Engineer owns `AnimationPlayer` tracks, tweens, particles, camera shake, shader-uniform animation, `AudioStreamPlayer` sync via `tween_callback`, `AudioManager.gd` bus wiring, and SFX cue assignments. Does NOT touch game logic, net code, or the phone client. The phone is deliberately juice-light (see §11).

---

## 0. THE FEEL THESIS

The room is drunk, loud, and 3 meters from the TV. Every screen must do three things at once:

1. **Read at TV distance** — legible to a tipsy 27-year-old across a living room (§10).
2. **Never flatline** — no static frame > 3.0s; every phase carries a low-amplitude idle (§9).
3. **Earn every reveal** — anticipation → payoff, always. No instant reveals (§2 Beat C, §6).

The North Star from the experience plan: *Pablo gets lovingly destroyed and the room never flatlines.* Juice is how the TV holds the room between the jokes. The peak is **laugh** (Survive the Internet, game 4); the close is **heart** (Tee K.O. + ceremony) — so juice **escalates through game 4, then deliberately softens** into the love-beat. Don't out-loud game 4 at the finale; let the Australia mascot carry it.

### Corrected Godot 4.7 API names (these were 4.x footguns — use these, not the old names)

| Wrong (3.x / nonexistent) | Correct (Godot 4.7) |
|---|---|
| `AnimationPlayer.playback_speed` | **`AnimationPlayer.speed_scale`** |
| `GPUParticles2D.spread` (on the node) | **`($P.process_material as ParticleProcessMaterial).spread`** |
| `Camera2D.max_offset` | **write `camera.offset` (Vector2) directly each frame** with decaying trauma |
| "shader-param" track type | **standard Property/Value track** on path `material:shader_parameter/<uniform>` |
| `AudioStreamPlayer.finished` for critical logic | **`Tween.tween_callback` or `AnimationPlayer` Method-Call track** |

⚠️ Known issue: keying the *initial* value of a `material:shader_parameter/*` Value track is buggy in Godot 4.2–4.3 (GitHub #87040). On 4.7, set the uniform's resting value in `_ready()` first, then key only the animated delta.
⚠️ Do NOT nest `AudioStreamRandomizer` inside `AudioStreamPlaylist`/`AudioStreamInteractive` (live bugs #104684/#105929). Use it standalone with `PLAYBACK_RANDOM_NO_REPEATS`.

---

## 1. SHARED JUICE PRIMITIVES

These live in `shared_ui/` and `autoloads/AudioManager.gd` and are reused by every game. Build these in Phase 1; every later phase calls them.

### 1.1 Camera shake — trauma model (`GameBase.tscn` Camera2D)

`Camera2D.max_offset` does not exist. Implement a trauma-decay shake by writing `camera.offset` every frame. Lives on `GameBase.gd` so all games inherit it.

```gdscript
# GameBase.gd — shared by all six games
var _trauma: float = 0.0
const TRAUMA_DECAY := 1.8          # trauma units per second
const SHAKE_MAX_OFFSET := 40.0     # px — APPENDIX SHAKE_MAX_OFFSET
@onready var _cam: Camera2D = $Camera2D

func add_trauma(amount: float) -> void:
    _trauma = clampf(_trauma + amount, 0.0, 1.0)

func _process(delta: float) -> void:
    if _trauma > 0.0:
        _trauma = maxf(_trauma - TRAUMA_DECAY * delta, 0.0)
        var shake := _trauma * _trauma          # square so it falls off fast
        _cam.offset = Vector2(
            randf_range(-1.0, 1.0) * SHAKE_MAX_OFFSET * shake,
            randf_range(-1.0, 1.0) * SHAKE_MAX_OFFSET * shake)
    else:
        _cam.offset = Vector2.ZERO
```

Trauma presets (APPENDIX): `SHAKE_TRAUMA_BIG = 0.8` (crown, super split, peak reveal), `SHAKE_TRAUMA_SMALL = 0.3` (answer slam, vote tick on a close race). Never exceed 40px offset — it stops reading and starts nauseating a drunk room.

### 1.2 Particle burst helper (`GPUParticles2D`)

One reusable `GPUParticles2D` with `one_shot = true`. `spread` lives on the `ParticleProcessMaterial`, NOT the node.

```gdscript
func burst(p: GPUParticles2D, count: int) -> void:
    var mat := p.process_material as ParticleProcessMaterial
    mat.spread = 45.0                 # NODE has no spread — material does
    p.amount = count
    p.explosiveness = 0.98            # all at once, not a stream
    p.one_shot = true
    p.restart()                       # restart(), not emitting=true, for a clean re-fire
```

Presets: confetti crown burst = **200 particles**; small accent puff (vote landing, answer lock) = 24 particles.

### 1.3 Reveal beat scene — `shared_ui/RevealBeat.tscn` (build plan §1, Moment C)

Self-contained drumroll → answer reveal unit. Node tree:

```
RevealBeat (Control)
├── DrumrollPlayer (AnimationPlayer)        # looping drum loop, speed_scale ramp
├── AnswerLabel (Label)                     # the payload text, hero size
├── AttributionLabel (Label)                # "— lo dijo Pablo", slides up after hold
├── Sfx (AudioStreamPlayer, bus "SFX")
└── Particles (GPUParticles2D)
```

API: `play_reveal(answer_text: String, attribution: String) -> void`. Sequence in §2 Beat B+C. Emits `signal reveal_done` after the hold so the game state machine advances — never key gameplay off `AudioStreamPlayer.finished`.

### 1.4 Timer bar — `shared_ui/TimerBar.tscn` (build plan §1)

Countdown bar that drives the `countdown_30` SFX. The bar is a `ProgressBar` (or a `TextureProgressBar` for themed fill) tweened by `tween_property`, NOT decremented in `_process` (smoother, frame-rate independent).

```gdscript
func start(seconds: float) -> void:
    $Bar.max_value = seconds
    $Bar.value = seconds
    var t := create_tween()
    t.tween_property($Bar, "value", 0.0, seconds).set_trans(Tween.TRANS_LINEAR)
    AudioManager.cue("countdown_30")          # 136 BPM Jeopardy-style loop
    # color shift to alarm at 10s left
    t.parallel().tween_interval(seconds - 10.0)
    t.chain().tween_property($Bar, "modulate", Color("#FF4500"), 0.3)
```

Last-3-seconds urgency: pulse `$Bar:scale` 1.0 → 1.06 → 1.0 each second via a looping micro-tween, and add `SHAKE_TRAUMA_SMALL` on the final tick.

### 1.5 AudioManager bus tree + ducking (`autoloads/AudioManager.gd`)

Bus tree: **`Master ← BGM ← SFX ← Voice`**. Duck BGM under Voice with an `AudioEffectCompressor` on the BGM bus, `sidechain = "Voice"`. OGG Vorbis only (MP3 has an inherent click). Pre-warm every `AudioStreamPlayer` at startup (mobile/desktop cold-start latency can exceed 500ms — though host audio is desktop, pre-warm anyway for the first sting).

```gdscript
func cue(name: String) -> void:
    # discrete named cue per game-state; never trust AudioStreamPlayer.finished for logic
    var p: AudioStreamPlayer = _players[name]
    p.play()

# Loop-fatigue rule: any TIMED phase bed needs ≥2 variants.
# Use AudioStreamRandomizer with PLAYBACK_RANDOM_NO_REPEATS, STANDALONE.
# Do NOT nest it in AudioStreamPlaylist/AudioStreamInteractive (bugs #104684/#105929).
```

Shared SFX cue set (build plan §8 Phase 1 + asset manifest §0): `submit_blip`, `everyone_in`, `drumroll` (2.0–2.5s), `reveal_sting`, `correct_ding`, `wrong_buzz` (distinct sample from correct), `vote_tick`, `countdown_30`, `win_fanfare`, `whoosh_transition`, `crowd_ooh`, `glitch_stab`.

Sync rule: fire every gameplay-critical SFX from a `Tween.tween_callback` or an `AnimationPlayer` Method-Call track, never from `AudioStreamPlayer.finished`.

---

## 2. SHOWRUNNER BEAT LIBRARY (Moments A–F)

The reusable beats from the experience plan §4, with corrected Godot 4.7 names, concrete timings, and the node/method calls the Animation/Juice Engineer implements. Every reveal in every game is built from these.

### Beat A — Title sting

**Feel:** the theme slams onto the screen. 1.0–2.0s. Fired on game entry (after the Portal interstitial) and on the GameSelect tile confirm.

- Logo enters via `create_tween()` with overshoot: `tween_property(logo, "scale", Vector2.ONE, 0.5).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)` and a parallel `position` drop with `TRANS_EXPO`.
- `GPUParticles2D` `one_shot`, `explosiveness = 0.98`, `spread` on the `ParticleProcessMaterial`. ~60 particles in the theme accent.
- `add_trauma(SHAKE_TRAUMA_SMALL)` on the frame the logo lands.
- Audio: `AudioManager.cue("reveal_sting")` (theme sting), fired from the tween's `tween_callback` at the overshoot landing frame.

```gdscript
func title_sting(logo: Control) -> void:
    logo.scale = Vector2(1.4, 1.4)
    logo.modulate.a = 0.0
    var t := create_tween().set_parallel(true)
    t.tween_property(logo, "scale", Vector2.ONE, 0.5)\
        .set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
    t.tween_property(logo, "modulate:a", 1.0, 0.25)
    t.chain().tween_callback(func():
        burst($Particles, 60)
        add_trauma(SHAKE_TRAUMA_SMALL)
        AudioManager.cue("reveal_sting"))
```

### Beat B — Drumroll (non-skippable)

**Feel:** lean-in. **2.0–2.5s, NON-SKIPPABLE in the reveal state machine** (APPENDIX `DRUMROLL_MIN_SEC = 2.0`). Precedes every Beat C, every crown (Beat E), every scoreboard rank-change reveal.

- Looping `AnimationPlayer` (`DrumrollPlayer`) playing the drum loop animation; ramp **`speed_scale`** 1.0 → 3.0 across the drumroll (NOT `playback_speed`).
- The audio bed (`drumroll` cue) ramps with it.
- Visual: a tightening element (spotlight iris closing, or the answer card vibrating with rising `SHAKE_TRAUMA_SMALL` re-applied each beat).

```gdscript
func drumroll(duration: float = 2.2) -> void:
    duration = maxf(duration, 2.0)            # DRUMROLL_MIN_SEC — non-skippable
    $DrumrollPlayer.play("roll")
    AudioManager.cue("drumroll")
    var t := create_tween()
    t.tween_property($DrumrollPlayer, "speed_scale", 3.0, duration)\
        .set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
    await t.finished
```

### Beat C — Answer reveal

**Feel:** punch, then a beat to let it land. **Hold ≥ 1.5s** before anything else moves (APPENDIX `REVEAL_HOLD_SEC = 1.5`).

- Text SLAM: `AnswerLabel` scales from 1.3 → 1.0 with `TRANS_BACK`/`EASE_OUT`, fired at the drumroll's end.
- `add_trauma(SHAKE_TRAUMA_SMALL)` on the slam frame; `crowd_ooh` if the line is a roast hit.
- `tween_interval(1.5)` — the hold. **Nothing else animates during the hold.**
- Then `AttributionLabel` slides up (`position:y` tween, `TRANS_BACK`, 0.4s) — the "— lo dijo Pablo" payoff.
- Audio: "ba-dum" sting on the slam.

```gdscript
func play_reveal(answer_text: String, attribution: String) -> void:
    await drumroll(2.2)                        # Beat B
    $AnswerLabel.text = answer_text
    $AnswerLabel.scale = Vector2(1.3, 1.3)
    AudioManager.cue("reveal_sting")
    var t := create_tween()
    t.tween_property($AnswerLabel, "scale", Vector2.ONE, 0.35)\
        .set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
    t.parallel().tween_callback(func(): add_trauma(SHAKE_TRAUMA_SMALL))
    t.tween_interval(1.5)                       # REVEAL_HOLD_SEC — the held beat
    $AttributionLabel.position.y += 30
    $AttributionLabel.modulate.a = 0.0
    t.chain().tween_property($AttributionLabel, "position:y",
        $AttributionLabel.position.y - 30, 0.4).set_trans(Tween.TRANS_BACK)
    t.parallel().tween_property($AttributionLabel, "modulate:a", 1.0, 0.3)
    t.chain().tween_callback(func(): emit_signal("reveal_done"))
```

### Beat D — Scoreboard drama

**Feel:** rank changes are a story, not a table refresh. Lives in `scoreboard/Scoreboard.gd` over `PlayerCard.tscn` rows.

- Scores count up with `tween_method` (the count-up is the drama), not a snapped label.
- Bars/rows slide to their new rank with `TRANS_QUAD`/`EASE_IN_OUT`.
- Green ▲ / red ▼ delta arrows per row; the arrow tweens in and fades.
- **Pablo's row is tagged** (💀 / 🇦🇺 marker) keyed off `GameManager.pablo_slot` (host-set lobby flag — never a name-match).
- Reveal order: lowest-to-highest, each with a `tween_interval(0.25)` stagger so the leader lands last. Suspense sting under it.

```gdscript
func count_up(label: Label, from: int, to: int) -> void:
    var t := create_tween()
    t.tween_method(func(v: float): label.text = str(int(v)),
        float(from), float(to), 0.8).set_trans(Tween.TRANS_QUAD)

func reorder_rows(sorted_cards: Array) -> void:
    var t := create_tween()
    for i in sorted_cards.size():
        t.parallel().tween_property(sorted_cards[i], "position:y",
            i * ROW_HEIGHT, 0.5).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN_OUT)
        t.parallel().tween_interval(i * 0.25)   # stagger: leader lands last
```

Scoreboard is designed for **up to 8 rows** (`MAX_PLAYERS = 8`). If > 8, switch to a 2-column or smaller-row layout — never let names/scores collide.

### Beat E — Crown / winner

**Feel:** the biggest moment in any game. Reserved for round/game winners and the Tee K.O. shirt finale.

- **200-particle** `one_shot` confetti burst, `explosiveness = 0.98`.
- Crown drops onto the winner with `TRANS_BOUNCE`/`EASE_OUT` on `position:y`.
- `add_trauma(SHAKE_TRAUMA_BIG)` (0.8) — the only routine use of big trauma.
- `win_fanfare` fired on the FIRST crown frame (via `tween_callback`, not `finished`).

```gdscript
func crown(winner_card: Control, crown_node: Sprite2D) -> void:
    burst($Particles, 200)
    AudioManager.cue("win_fanfare")
    add_trauma(SHAKE_TRAUMA_BIG)
    crown_node.position.y -= 120
    crown_node.visible = true
    var t := create_tween()
    t.tween_property(crown_node, "position:y", winner_card.position.y - 40, 0.6)\
        .set_trans(Tween.TRANS_BOUNCE).set_ease(Tween.EASE_OUT)
```

### Beat F — Pablo roast beat (recurring)

**Feel:** spotlight Pablo when he's singled out. 2–3s. The signature beat of the whole pack — it's what makes it a *roast* and not a quiz. Lives in `shared_ui/PabloRoastBeat.tscn` (build plan §1).

- Dim everyone else to `modulate.a = 0.3` (tween, 0.3s).
- Pulse **Pablo's** card border in the theme accent (looping `modulate`/border tween while the beat holds), keyed off `GameManager.pablo_slot`.
- Animate the 🇦🇺 flag on his card (small bob/wave tween).
- Optionally pop the Pablo mascot's `roast_beat` animation (§9) into frame.
- Audio: `crowd_ooh`.

```gdscript
func pablo_roast_beat(all_cards: Array, pablo_card: Control) -> void:
    AudioManager.cue("crowd_ooh")
    var t := create_tween().set_parallel(true)
    for c in all_cards:
        if c != pablo_card:
            t.tween_property(c, "modulate:a", 0.3, 0.3)
    t.tween_property(pablo_card, "scale", Vector2(1.08, 1.08), 0.3)\
        .set_trans(Tween.TRANS_BACK)
    # border pulse loop for the 2–3s hold
    var pulse := create_tween().set_loops(3)
    pulse.tween_property($PabloBorder, "modulate",
        Color(ACCENT, 1.0), 0.4)
    pulse.tween_property($PabloBorder, "modulate",
        Color(ACCENT, 0.3), 0.4)
```

**Pablo detection (decided):** identify Pablo by the **host-set lobby flag** (`GameManager.pablo_slot`), never a fragile name-match. Every beat F keys off that flag.

---

## 3. SPLIT THE ROOM — FEEL + THE NEEDLE REVEAL

The Phase-1 vertical slice and the home of the pack's most distinctive juice moment: the **vote-split needle**. Theme = Twilight-Zone sci-fi (purple `#9370DB` / sea-green `#20B2AA` / slate `#2F4F4F`), Courier Prime heading, medium CRT scanline shader.

### 3.1 Phase-by-phase feel

| Phase | Feel | Juice |
|---|---|---|
| Read | MC reads the dilemma; lean-in | CRT scanline shader at rest; mascot idle (§9); MC cloned-voice line on Voice bus, BGM ducks |
| Write (60s) | author types the blank `{{BLANK}}` | `TimerBar` (§1.4) at 60s; the dial sits dark/flat, waiting; idle pad bed |
| Vote (30s) | SÍ/NO; tension builds as votes land | each incoming vote = `vote_tick` + a 24-particle accent puff at the needle's base; `TimerBar` at 30s |
| Reveal | **the needle swing** (§3.2) | the signature moment — see below |
| Score | author scored by closeness to 50/50 | Beat D count-up; `SPLIT_BASE_PTS = 500`, `SUPER_SPLIT_PTS = 1000` on dead-even |

### 3.2 The needle reveal (the signature moment)

The vote split is shown as an **oscilloscope/needle meter** (`split__dial`, asset manifest §3) — a needle that swings between SÍ (left) and NO (right). The drama is the *swing*, not the number.

Node tree (inside `SplitTheRoom.tscn`):

```
DialRoot (Node2D)
├── DialFace (Sprite2D)            # split__dial oscilloscope face
├── Needle (Sprite2D)             # pivot at base; rotation_degrees is the swing
├── SiPctLabel / NoPctLabel (Label)   # count up alongside the swing
├── SuperSplitFX (GPUParticles2D)     # 200-particle burst, fires only on dead-even
└── Sfx (AudioStreamPlayer)
```

Sequence (driven by the `results` message `si_pct` / `no_pct`, build plan §3):

1. **Beat B drumroll** (2.2s) while the needle vibrates at center (small `rotation_degrees` jitter, ±3°).
2. The needle **swings** to the final split via `tween_property(Needle, "rotation_degrees", target_deg, 1.1).set_trans(Tween.TRANS_ELASTIC).set_ease(Tween.EASE_OUT)`. Elastic so it overshoots and settles — that's the tension. Map: `target_deg = lerpf(-60.0, 60.0, no_pct / 100.0)` (−60° = all SÍ, +60° = all NO, 0° = perfect 50/50).
3. The SÍ% / NO% labels **count up in parallel** with the swing via `tween_method` (Beat D count-up reused).
4. **Hold ≥ 1.5s** (`REVEAL_HOLD_SEC`) on the settled needle.
5. **Super Split branch** — if `super_split == true` (dead-even 50/50): the needle locks dead-center, `SuperSplitFX` fires a **200-particle** burst (Beat E preset), `add_trauma(SHAKE_TRAUMA_BIG)`, `win_fanfare`, and a "¡SUPER SPLIT!" banner slams in (Beat C slam). This is the 1000-point money moment — it must feel as big as a crown.

```gdscript
func reveal_split(si_pct: int, no_pct: int, super_split: bool) -> void:
    await $RevealBeat.drumroll(2.2)            # Beat B; needle jitters at center
    var target_deg := lerpf(-60.0, 60.0, no_pct / 100.0)
    var t := create_tween()
    t.tween_property($DialRoot/Needle, "rotation_degrees", target_deg, 1.1)\
        .set_trans(Tween.TRANS_ELASTIC).set_ease(Tween.EASE_OUT)
    t.parallel().tween_method(func(v): _set_pct_labels(v, 100 - v),
        0.0, float(no_pct), 1.1)
    t.chain().tween_interval(1.5)               # REVEAL_HOLD_SEC
    if super_split:
        t.chain().tween_callback(func():
            burst($DialRoot/SuperSplitFX, 200)
            add_trauma(SHAKE_TRAUMA_BIG)
            AudioManager.cue("win_fanfare")
            _slam_banner("¡SUPER SPLIT!"))       # Beat C slam
```

The CRT scanline shader stays on under the whole reveal (it's the sci-fi register); ramp `scanline_intensity` up ~15% during the drumroll via a Property/Value track on `material:shader_parameter/scanline_intensity` for extra lean-in.

---

## 4. INTER-THEME TRANSITIONS

Each game is its own Godot `Theme` + dedicated `CanvasLayer` shader, loaded/unloaded as a unit by `ThemeManager.gd`. The **Portal/Neon scene is "home base"** — a 5–10s palate-cleanser between every game (`PORTAL_DURATION = 7.0`). Transition juice is what hides the theme/shader swap and resets the room's eyes.

### 4.1 The transition pipeline (build plan §6)

```
GAME_ACTIVE ends
  └─▶ TransitionWipe IN  (0.5s black, WIPE_DURATION)   ← OUTRO whoosh
        └─▶ ThemeManager.unload_theme()  (remove shader CanvasLayer FIRST)
              └─▶ Portal scene plays (7.0s, PORTAL_DURATION)  ← mascot idle + synthwave
                    └─▶ ThemeManager.load_theme(next_game)
                          └─▶ TransitionWipe OUT (0.5s reveal)  ← INTRO sting
                                └─▶ next game Beat A (Title sting)
```

### 4.2 TransitionWipe — `shared_ui/TransitionWipe.tscn`

A full-screen black wipe, **≥ 0.5s** (`WIPE_DURATION`), via `create_tween()` with `TRANS_EXPO`. The wipe must fully cover the screen before `ThemeManager.unload_theme()`/`load_theme()` runs (mid-wipe, at peak black) so the swap is never visible.

```gdscript
func wipe_in() -> void:
    $Black.modulate.a = 0.0
    var t := create_tween()
    t.tween_property($Black, "modulate:a", 1.0, 0.5).set_trans(Tween.TRANS_EXPO)
    AudioManager.cue("whoosh_transition")
    await t.finished
    # caller now safely swaps theme + shader at full black

func wipe_out() -> void:
    var t := create_tween()
    t.tween_property($Black, "modulate:a", 0.0, 0.5).set_trans(Tween.TRANS_EXPO)
    await t.finished
```

Theme-shaped wipe: the wipe can take the *shape* of the outgoing theme (a CRT collapse for Split/Quixort, a halftone-dot dissolve for Tee K.O.) for extra character — but the plain black expo wipe is the required baseline.

### 4.3 Shader load/unload sequencing

`ThemeManager` keeps one `_active_shader_layer: CanvasLayer` at layer 10. On `unload_theme()`, remove + `queue_free()` it *before* the Portal shows (so the Portal's own light scanline baseline isn't fighting a heavy CRT). On `load_theme()`, create the new `CanvasLayer`, add the game's `ShaderMaterial`, and **ramp the shader uniform in** rather than snapping it on:

```gdscript
# Animate the incoming shader's intensity from 0 → resting, via a Property/Value track.
# Path: MeshInstance2D:material:shader_parameter/scanline_intensity
# NOT a dedicated shader track type. Set resting value in _ready() first (#87040 guard).
func _ramp_shader_in(layer: CanvasLayer, uniform: String, rest_value: float) -> void:
    var mesh := layer.get_node("MeshInstance2D")
    mesh.material.set_shader_parameter(uniform, 0.0)
    var t := create_tween()
    t.tween_method(func(v): mesh.material.set_shader_parameter(uniform, v),
        0.0, rest_value, 0.6)
```

### 4.4 Portal interstitial juice (`portal/Portal.tscn`)

- Neon background `ColorRect` (pink `#FF0055` / cyan `#00FFCC` / charcoal `#111111`), slow hue-drift tween so it's never static.
- "DESPEDIDA DE PABLO" wordmark (Lilita One) with a gentle breathing scale tween (1.0 ↔ 1.02, looping).
- `pablo_anim/idle` mascot loop (§9) — the home-base heartbeat.
- `portal__music_lobby` synthwave loop on the BGM bus.
- Auto-advances after `PORTAL_DURATION = 7.0` via `get_tree().create_timer(7.0).timeout`.
- The whole Portal scene counts as a "no static frame" carrier — the hue-drift + breathing wordmark + mascot idle guarantee motion.

### 4.5 Per-theme shader/feel quick-reference

| Game | Palette | Heading font | Shader | Transition flavor |
|---|---|---|---|---|
| Portal | pink/cyan/charcoal | Lilita One | scanline_lite (baseline) | — (home base) |
| Fibbage | mustard/brown/old-lace | Shrikhand | sepia film-grain | flip-card / film-burn |
| Split the Room | purple/sea-green/slate | Courier Prime | medium CRT scanline | CRT collapse |
| Quixort | neon-green/silver/black | VT323 | heaviest CRT + chromatic aberration | glitch/datamosh |
| Survive the Internet | hot-pink/aqua/purple | Comic Neue | (Y2K, light) | **Y2K dial-up gag** (§4.6) |
| Bracketeering | orange-red/dodger-blue/black | Anton | neon-grid pulse | sports-ticker sweep |
| Tee K.O. | yellow/red/white | Bangers | halftone-dot (CC0) | halftone-dot dissolve |

### 4.6 Survive the Internet — Y2K dial-up gag transition

A special transition into reveal: a fake dial-up "connecting" screen. `AnimationPlayer` drives a progress-bar fill + the dial-up SFX, with the scanline shader's intensity ramping via a Property/Value track on `material:shader_parameter/scanline_intensity`. Comedic, on-theme, and it covers the fake-website (`SubViewport`) template render so the page "loads" instead of popping in.

---

## 5. THE PABLO MASCOT — ANIMATED PHOTO-CUTOUT SYSTEM + AUSTRALIA FINALE

The Pablo caricature is the emotional spine of the pack. It appears in the intro, on roast beats (Beat F), idles on the Portal, and **stars in the Australia send-off finale**. Asset manifest §8.

### 5.1 Chosen technique: animated photo cutout

**Recommended (fastest + funniest): animated photo cutout** — cut Pablo out of a real photo, rig simple bone/tween animation. In Godot 4.7:

- `Skeleton2D` + `Polygon2D` (with `Bone2D` children) for a cutout puppet — the photo is the `Polygon2D` texture, deformed by bones. Mouth flap, arm wave, plane-board, surf.
- OR a simple `AnimatedSprite2D` sprite-sheet for cheaper, choppier (and arguably funnier) South-Park-style motion.
- Driven by `AnimationPlayer` tracks (bone `rotation`/`position`, or `AnimatedSprite2D` frame tracks).

The puppet rig is **built against `pablo_anim/_refs`** (the partner's `REF_PABLO_CARA` 3–5 face angles + `REF_PABLO_CUERPO` full-body). Style decision is pending from the partner (checklist §12) — build the rig so swapping the cutout texture is a one-line `Polygon2D.texture` change.

### 5.2 The three mascot animation slots

| Slot | Where it plays | Animation | Loop? |
|---|---|---|---|
| `pablo_anim/idle` | Portal + lobbies | breathing, occasional blink/look-around, the home-base heartbeat | yes |
| `pablo_anim/roast_beat` | Beat F (Pablo singled out) | reaction pop — wince, shrug, "¿en serio?" face | one-shot |
| `pablo_anim/australia_finale` | Ceremony (§5.4) | **the money shot** — boards a janky plane / surfs to Australia / abducted by a kangaroo | one-shot, then settle |

### 5.3 Placeholder strategy (build proceeds now)

Every mascot slot ships with a placeholder so nothing is blocked: a static Pablo silhouette (or stand-in cartoon) with a minimal `AnimationPlayer` doing a breathing scale tween for `idle`, a scale-pop for `roast_beat`, and a slide-across-screen for `australia_finale`. Real cutout swaps in by re-pointing the `Polygon2D.texture` / `AnimatedSprite2D.sprite_frames`. The slot, the timing, and the wiring are real today; only the art is placeholder.

### 5.4 The Australia finale (`Ceremony.tscn`, `pablo_anim/australia_finale`)

The macro-scale *remate* — laugh-peak (game 4) → **heart-peak** here. Built in Phase 7, outside the game modules. The ceremony run-of-show (experience plan §8):

1. Winning Tee K.O. shirt frozen on screen (the souvenir).
2. Each guy gets one sentence (savage OR "te echaré de menos").
3. **Pablo's ≤ 60s unscripted last word** — non-skippable timer (`TimerBar` reskinned, warm not alarming).
4. The host's one sincere line.
5. **`pablo_anim/australia_finale` plays** — the money shot. Then the group toast.

Finale animation feel (the deliberate softening — do NOT out-loud game 4):

- The mascot animation plays against the Portal neon, BGM **stripped to one ascending bed**, music killed under a long drumroll, MC drops to a near-whisper then explodes on the toast (experience plan §6 audio arc).
- The plane/surf/kangaroo motion is the one place a longer hold is allowed — let it breathe past the usual `MAX_STATIC_SEC = 3.0` guard because it's continuous motion, not a static frame.
- Group photo slot (`IMG_GRUPO`) crossfades in behind/after.
- Confetti (Beat E, 200 particles) on the toast clink, with `win_fanfare`.
- End by screenshotting the winning shirt to the group chat (host keypress, build plan Phase 6/7) — the takeaway souvenir.

```gdscript
func play_australia_finale() -> void:
    AudioManager.duck_to_single_bed()          # strip to one ascending bed
    $Pablo/AnimationPlayer.play("australia_finale")
    await $Pablo/AnimationPlayer.animation_finished
    burst($Particles, 200)                     # Beat E on the toast
    AudioManager.cue("win_fanfare")
    add_trauma(SHAKE_TRAUMA_BIG)
```

---

## 6. PER-GAME JUICE NOTES (games 2–6)

Each game reuses Beats A–F and the shared primitives; these are the game-specific accents. Built in the matching build-plan phase.

- **Quixort (Phase 2)** — hacker terminal. Wrong placement = `glitch_stab` SFX + a glitch flash on the heaviest-CRT shader (chromatic-aberration uniform spiked via a Property/Value track, then decayed). Correct = `correct_ding` + green terminal flash. The terminal-AI cloned voice (the most robotic/processed clone) hosts. Practice-sort the first item with NO scoring juice (teach-as-you-play) — save the full reveal drama for the scored round.
- **Survive the Internet (Phase 3)** — Y2K dial-up gag transition (§4.6) into each fake-website (`SubViewport`) reveal. **Killer gag:** Pablo's own cloned voice "reads" the out-of-context quote attributed to him on the Voice bus (BGM ducks). Vote landing = `vote_tick` + accent puff.
- **Fibbage (Phase 4)** — 70s lounge. Flip-card reveal: `AnimationPlayer` flips each card (`scale:x` 1 → 0 → 1 with a texture swap at the midpoint), drumroll (Beat B) → flip → attribution (Beat C). Dup-lie "¡Trampa!" card gets a buzzer (`wrong_buzz`) + a comic shake. Two scoring streams both run Beat D count-ups.
- **Bracketeering (Phase 5)** — sports arena. Sports-ticker `RichTextLabel` scroll (continuous motion = anti-static). Each match reveal: `bracket__tree` slot tweens in (`TRANS_BACK`), winner advances with a `whoosh`. Bet resolution = coins fly to the winner (particle/tween) + `correct_ding`/`wrong_buzz`. Hyped-commentator cloned voice. This is the **callback harvest** — flagged winning lines from games 1–2 reappear here; give each callback its own Beat F if it features Pablo.
- **Tee K.O. (Phase 6)** — anime/comic. Drawing appears on the TV shirt within 1s (live). Shirt reveal = halftone-dot shader + animated `¡POW!`/`¡JA!` onomatopoeia bursts (`teeko__onomatopoeia`, scale-pop tweens). Gauntlet vote per shirt. Final winning shirt = full Beat E crown + the ceremony hand-off (§5.4).

---

## 7. AUDIO–ANIMATION SYNC CONTRACT

The single rule that keeps audio and motion locked: **fire SFX from the animation, not the other way around, and never from `AudioStreamPlayer.finished`.**

- Critical-logic SFX → `Tween.tween_callback` at the exact frame, or an `AnimationPlayer` **Method-Call track**.
- BGM ducks under the Voice bus automatically (`AudioEffectCompressor` `sidechain = "Voice"` on BGM). The Juice Engineer does not manually fade BGM when a cloned voice line plays — the sidechain handles it.
- Timed-phase beds need **≥ 2 variants** (loop-fatigue: tolerable ~2 reps, repellent past ~5). `AudioStreamRandomizer` `PLAYBACK_RANDOM_NO_REPEATS`, standalone.
- The drumroll bed (`drumroll`) and the visual drumroll (`DrumrollPlayer.speed_scale` ramp) start on the same frame and run the same 2.0–2.5s.
- Audio energy arc (experience plan §6) mirrors the juice arc: warm-up (low) → build → **laugh-peak games 4–5 (biggest beds, crowd_ooh, drumrolls)** → heart-finale (one ascending bed, music killed under a long drumroll, whisper-to-explode on the winner).

---

## 8. PERFORMANCE & SAFETY GUARDS

- Pre-warm all `AudioStreamPlayer`s and preload all OGGs at startup (Phase 7 performance pass) — no first-fire latency on the opening sting.
- One pooled `GPUParticles2D` per effect type per scene; `restart()` to re-fire, don't instance per burst.
- Trauma shake is the only per-frame `_process` writer to `Camera2D.offset`; it self-zeros when trauma hits 0 (no idle jitter).
- Shader uniform animations use Property/Value tracks; set resting values in `_ready()` first (Godot #87040 guard for keying initial values).
- The Portal's continuous motion (hue-drift, breathing wordmark, mascot idle) is the catch-all that satisfies `MAX_STATIC_SEC` during theme swaps.

---

## 9. NEVER-STATIC RULE (no frame static > 3.0s)

`MAX_STATIC_SEC = 3.0` — every phase of every game MUST carry motion, even a "waiting" screen. Concrete carriers per phase type:

| Phase type | Required idle motion |
|---|---|
| Lobby / waiting | mascot `idle` loop + roster card breathing + QR shimmer |
| Read / prompt | CRT/theme shader at rest is motion; MC voice; subtle bg drift |
| Write / vote (timed) | `TimerBar` draining is continuous motion; bg bed |
| Reveal hold (1.5s) | the held frame is < 3.0s by design — the only intentional near-still, and it's bounded |
| Scoreboard | count-ups + delta arrows + (between reveals) row breathing |
| Portal interstitial | hue-drift bg + breathing wordmark + mascot idle |

If a phase has nothing to show, it gets a low-amplitude idle loop (a 1.0 ↔ 1.02 breathing scale tween, or the theme shader's resting animation). There is no such thing as a frozen screen in this pack.

---

## 10. READS-AT-TV-DISTANCE GUIDANCE

The room is ~3 meters from the TV and tipsy. This is a hard constraint on every animated element, not a nicety.

### 10.1 Font minimums @1080p (APPENDIX — double at 4K)

- Body text: **`FONT_BODY_MIN_PX = 28`**
- Hero text: **`FONT_HERO_MIN_PX = 48`**
- Scores: **`FONT_SCORE_MIN_PX = 56`**

### 10.2 Contrast & line weight

- Avoid pure `#FFFFFF` — use `#f1f1f1` (pure white vibrates on a TV's overscan/sharpening).
- No line thinner than **2px** (anything thinner disappears at distance, especially under a CRT shader).
- High-contrast UI; the CRT/halftone shaders must never drop legibility below the body-text threshold — test the shader at intensity ON, not OFF.

### 10.3 Motion legibility

- Screen shake (`camera.offset`) **≤ 40px** (`SHAKE_MAX_OFFSET`); trauma 0.6–0.8 for big moments only. More than 40px stops reading as "impact" and starts reading as "broken."
- Reveal text must SLAM and then HOLD ≥ 1.5s — a drunk room reads a held frame, not a moving one. The motion is the *attention-grab*; the hold is the *read*.
- Count-ups run 0.8s — fast enough to feel snappy, slow enough that the eye tracks the change to the final number.
- Theme switches go through a black wipe ≥ 0.5s so the room's eyes reset between palettes (jumping straight from neon-green Quixort to hot-pink Survive without the wipe is jarring at distance).
- Animate rank changes (Beat D) rather than snapping — a snapped scoreboard is unreadable mid-drink; a sliding one tells the story.

### 10.4 Test gate

Test every scoreboard and reveal **on a real TV at 3 meters** before declaring a phase done (experience plan trap #5). The dev monitor at arm's length lies about legibility.

---

## 11. PHONE-SIDE JUICE (deliberately minimal)

The phone is a controller, not a stage. It renders whatever the last `phase` message said and holds no authoritative state (build plan §4). Keep phone juice to **input affordance only**:

- Button press feedback: `submit_blip` (host-side) + a CSS `:active` transform on the phone button. No heavy animation.
- Min tap target **48px**; no horizontal scroll; one task per screen (drunk players tunnel onto one salient element).
- The phone does NOT mirror the TV's showrunner beats — the TV is the show; the phone is the buzzer. Splitting attention between an animated phone and an animated TV fails a drunk room.
- Drag-sort (Quixort) and draw-canvas (Tee K.O.) get just enough feedback to feel responsive (drag ghost, brush stroke) and nothing more.

---

## 12. ACCEPTANCE CHECKLIST — "FEEL GREAT"

A phase's juice is done only when ALL of these pass (extends the build-plan Phase-1 ACs 7–8). "Measured by eye" on a real TV at 3m.

1. **No instant reveals.** Every reveal (answer, split needle, crown, scoreboard) is preceded by a **non-skippable 2.0–2.5s drumroll** (`DRUMROLL_MIN_SEC`) and **held ≥ 1.5s** (`REVEAL_HOLD_SEC`) before anything else moves.
2. **No static frame > 3.0s** (`MAX_STATIC_SEC`) anywhere, including waiting/lobby screens — verified per phase against the §9 table.
3. **The split needle swings** (elastic overshoot + settle), labels count up in parallel, and a dead-even split fires the full 200-particle Super Split with `SHAKE_TRAUMA_BIG` + fanfare.
4. **Theme transitions hide the swap** — the black wipe (≥ 0.5s) fully covers the screen before `ThemeManager` swaps theme/shader; the Portal plays 7.0s with mascot idle + synthwave; the incoming shader ramps in (no snap).
5. **The Pablo mascot is alive** — idles on the Portal, pops on Beat F (keyed off the host-set `pablo_slot`), and the Australia finale animation plays (placeholder or real) at the ceremony.
6. **Beat F lands as a roast beat** — others dim to 0.3, Pablo's card border pulses in accent, 🇦🇺 animates, `crowd_ooh` fires. It feels like a spotlight, not a UI state change.
7. **Scoreboard tells a story** — `tween_method` count-ups visible, rows reorder with a leader-lands-last stagger, green/red delta arrows, Pablo's row tagged (💀/🇦🇺). Designed for ≤ 8 rows without collision.
8. **Crown feels biggest** — 200-particle burst, bounce-drop crown, `SHAKE_TRAUMA_BIG`, `win_fanfare` on the first crown frame.
9. **Audio is frame-locked to motion** — every gameplay SFX fired from a `tween_callback`/Method-Call track (never `AudioStreamPlayer.finished`); BGM sidechain-ducks under cloned-voice lines automatically; timed beds have ≥ 2 variants.
10. **Reads at TV distance** — fonts at minimums (28/48/56px @1080p), no pure `#FFFFFF`, no <2px lines, shake ≤ 40px, shaders tested at intensity ON. Verified on a real TV at 3m.
11. **Camera shake never nauseates** — trauma decays to exactly 0 (no idle jitter), squared falloff, capped at 40px; big trauma (0.8) reserved for crown / super split / peak reveal only.
12. **The arc softens into the finale** — the juice escalates through game 4 (laugh peak) and deliberately gives way to the warm, single-bed, whisper-to-explode Australia heart-peak. The ceremony does NOT try to out-loud Survive the Internet.

---

## APPENDIX — Juice constants (mirror of build-plan APPENDIX; build plan is source of truth)

```gdscript
# Timing non-negotiables
DRUMROLL_MIN_SEC   := 2.0    # drumroll floor, non-skippable
REVEAL_HOLD_SEC    := 1.5    # hold after every reveal slam
PORTAL_DURATION    := 7.0    # home-base interstitial
WIPE_DURATION      := 0.5    # black theme-swap wipe floor
MAX_STATIC_SEC     := 3.0    # no frame static longer than this

# Camera shake (trauma model — write camera.offset each frame; NO Camera2D.max_offset)
SHAKE_MAX_OFFSET   := 40.0   # px ceiling
SHAKE_TRAUMA_BIG   := 0.8    # crown / super split / peak reveal
SHAKE_TRAUMA_SMALL := 0.3    # answer slam / close-race vote tick
TRAUMA_DECAY       := 1.8    # trauma units/sec (this doc)

# Particles
CONFETTI_COUNT     := 200    # crown / super split (explosiveness 0.98, spread on ParticleProcessMaterial)
ACCENT_PUFF_COUNT  := 24     # vote land / answer lock

# Scoring moments that trigger big juice
SPLIT_BASE_PTS     := 500
SUPER_SPLIT_PTS    := 1000   # dead-even 50/50 → full Beat E treatment

# Font minimums @1080p (double at 4K)
FONT_BODY_MIN_PX   := 28
FONT_HERO_MIN_PX   := 48
FONT_SCORE_MIN_PX  := 56

# Tween transitions used throughout
# TRANS_BACK  → overshoot slams (title, answer, attribution)
# TRANS_EXPO  → wipes, position drops
# TRANS_ELASTIC → the split needle swing
# TRANS_BOUNCE → crown drop
# TRANS_QUAD  → count-ups, scoreboard reorder (EASE_IN_OUT)
```

---

*End of Juice & Animation Spec. Implemented by the Animation/Juice Engineer (build plan §9) across all phases, starting with Phase 1 core juice (Beats A–F, the split needle, transitions, mascot placeholders) alongside the Split the Room vertical slice.*
