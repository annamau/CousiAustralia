# EL COUSÓN (Fibbage) — Base-Rules Fidelity + Phase Polish Spec

Standalone spec for a dedicated session. Self-contained — no other doc required, though
[`docs/specs/SERVER_PHONE_SPEC.md`](./SERVER_PHONE_SPEC.md) and
[`docs/specs/TV_ENGINE_SPEC.md`](./TV_ENGINE_SPEC.md) are the engine-contract references if
something here seems to conflict with the platform rules.

Engine GAME id: `fibbage`. Display name: **EL COUSÓN**. Server file: `server/games/fibbage.js`
(705 lines). TV scene: `src/tv/scenes/FibbageScene.js`. Phone screens used: `text_entry`
(`src/phone/screens/textEntry.js`), `vote` (`src/phone/screens/vote.js`), `wait`
(`src/phone/screens/waiting.js`).

## 1. Real-game research (already done — ground truth, don't re-research)

Real Fibbage: **3 rounds** — round 1, round 2, "Final Fibbage." Base scoring round 1: truth-pickers
get **1000 pts**, each lie-author gets **500 pts per player fooled**. **Verified escalation**:
round 2 **doubles** (2000 truth / 1000 per fool), Final Fibbage **triples** (3000 truth / 1500 per
fool). Sources: Jackbox Games Wiki (search-snippet corroborated) + "Critical Play: Fibbage 2" (Mechanics of Magic, direct-fetched). Two independent sources agree — high confidence.

Current code (`server/games/fibbage.js`): `QUESTIONS_PER_GAME = 3` (line 255) — round count
already correct. Scoring (`advanceToReveal`, lines 402-417) uses flat `foolPts=500`,
`truthPts=1000`, `truthSpeedMax=500` (a CousiAustralia-original speed bonus not in real
Fibbage — keep it, just don't let it interfere with the new round multiplier) on **every**
round — **zero escalation logic exists**. This is the only real gap: round count matches,
scoring multiplier does not exist.

## 2. Required fix — scoring escalation

In `advanceToReveal` (`server/games/fibbage.js:402-417`), the base values currently come from
`ctx.config.scoring?.fool_points_per_vote ?? 500` etc. Add a round-index multiplier:

```js
const ROUND_MULT = [1, 2, 3]; // index = state.questionIdx (0-based)
const mult = ROUND_MULT[state.questionIdx] ?? 1;
const foolPts = (ctx.config.scoring?.fool_points_per_vote ?? 500) * mult;
const truthPts = (ctx.config.scoring?.truth_points ?? 1000) * mult;
```

Decide explicitly whether `truthSpeedMax` (the speed bonus) also scales by `mult` or stays flat
— either is defensible (flat keeps speed bonus from ever dominating late-round scores; scaled
keeps it proportionally meaningful). Pick one, don't leave it ambiguous in the diff.

**Test requirement**: extend/add to the existing self-running test file (`node
server/games/fibbage.test.mjs`) — assert round-1 scores use 1x, round-2 use 2x, round-3 (final)
use 3x, for both truth-pickers and fool-authors. The file must still report `RESULTS: N PASS, 0
FAIL` when done; do not leave it red.

## 3. Round-stakes announcer copy (between rounds)

Real Fibbage doesn't have a verified transcript of exact announcer wording (flagged unverified
by research) — so this copy is original, written for this game's tone, not a translation of
anything real. Insert into the scoreboard interstitial built in `advanceToReveal`
(`fibbage.js:499-516`, the `ctx.toScoreboard(...)` call before `ctx.after(6, () =>
startWrite(...))` at line 511) as a new field, e.g. `stakesMessage`:

- Before round 2 starts: **"Ronda 2 — ¡los puntos se duplican! Couso no se la va a creer."**
- Before round 3 (final) starts: **"Última ronda — ¡puntos x3! Es ahora o nunca para hundir a
  Couso."**

The TV scene (`FibbageScene.js`) needs to render this message somewhere visible during the
between-round scoreboard hold (check how `ScoreboardScene.js` or the existing partial-scoreboard
render handles extra text fields — reuse that pattern, don't invent a new TV layout primitive).

## 4. Sequential mistake-reveal (the "one by one" UX ask)

Currently `advanceToReveal` computes all scores and pushes one big reveal payload at once
(`fibbage.js:402-517`). The user wants a **sequential, dramatic reveal** instead:

1. **First**, show — one at a time, or grouped by which-lie-they-picked — the names of every
   player who picked a WRONG (lie) answer, paired with who WROTE that lie. E.g.: "Pablo y Nico
   picaron con la mentira de Abel" appears, holds a beat, then the next wrong-lie group appears.
2. **Then**, show the players who picked the TRUTH, and how many points each earned (truth pts +
   any speed bonus), one at a time or as a batch reveal with a count-up animation.

This is a TV-scene sequencing change (`FibbageScene.js`), not a scoring change — the server
already has all this data in the `advanceToReveal` payload (look at what's already sent: voter
groupings by chosen-answer-id, the truth id, point deltas). The work is almost entirely
front-end: stagger the reveal using the custom Tweens engine (`Tweens.delay`/`Tweens.to`, **never
raw `setTimeout`/`requestAnimationFrame`** — every tween must be `this.track()`'d so
`Scene.exit()` kills it cleanly, per the TV engine's hard rule in `TV_ENGINE_SPEC.md`). Budget
~1.5-2.5s per reveal group so it reads as a beat, not a wall of text dumped at once.

**Decide and implement**: does this replace the current reveal entirely, or is it an enhancement
layered onto the existing single-payload reveal (i.e. server still sends one payload, TV just
staggers how it *renders* the groups it already has)? The latter is far less risky — no protocol
change, pure TV-scene animation work. Prefer that unless something in the existing payload shape
genuinely can't support staggered rendering (verify by reading the actual reveal payload fields
in `fibbage.js` before assuming a protocol change is needed).

## 5. Per-round point display

During/after each round's reveal, the TV should show the points earned **this round** per
player, not just a running cumulative total. Check whether `FibbageScene.js` currently shows
only cumulative score or already has a per-round delta somewhere (the awards/stats system added
earlier this project uses a `_deltas` map server-side in `server/context.js` — `addScore`
already tracks per-call deltas; confirm whether that's exposed to the reveal payload, and if not,
add it). Render both: "+1500 esta ronda" alongside the running total, during the reveal beat.

## 6. Per-game leaderboard vs. whole-night leaderboard

This game needs its OWN within-game leaderboard (decides who "won" EL COUSÓN specifically,
already exists via cumulative in-game score — confirm the existing scoreboard scene does this
correctly with the new round multiplier applied). It does **not** need to compute the whole-night
leaderboard itself — that's a cross-game concern (games-won-count across all 6, with point-total
as tiebreaker) owned by `server/GameManager.js`'s ceremony/standings code, **out of scope for
this spec**. If implementing this game's win-determination logic, just make sure
`ctx.endGame(...)` correctly identifies and records THIS game's winner (by final in-game score)
so the cross-game system (built separately) has something to count. Don't attempt to build the
night-level games-won counter here — flag it as a dependency if you notice it's missing
(`server/GameManager.js` standings are currently pure cumulative-points, no win-counter exists
yet — this is a known gap being addressed by a different/later piece of work, not this game's
spec).

## 7. Ambience music wiring (4 phases → 4 instrumentals)

Files already exist and are correctly named: `public/assets/music/elcouson/Instrumental
1.mp3` through `Instrumental 4.mp3` (confirmed via MD5 — 4 genuinely distinct tracks, not
duplicates). The full-vocal track (`El Couson v1.mp3`, same folder) is already wired separately
as this game's selection-screen/credits theme via `src/tv/audio/AudioManager.js` — don't touch
that wiring, this spec is about IN-GAME ambience only.

Researched phase mapping (RMS/peak/crest-factor grounded, not filename guesses):

| Phase | What's happening | SCREEN states / code | Instrumental |
|---|---|---|---|
| 1. Lie-writing | Player reads prompt, types a lie | `SCREEN.TEXT_ENTRY` (`fibbage.js:322`, rejoin `:644`) | **Instrumental 1.mp3** — widest dynamic range, quietest noise floor; spacious bed that won't compete with reading/thinking |
| 2. Voting | Player picks among shuffled lies + truth | `SCREEN.VOTE` (`fibbage.js:386`, rejoin `:665`) | **Instrumental 2.mp3** — highest transient activity, longest runtime; buildup/tension feel for the decision window |
| 3. Reveal/scoring | Drumroll, who-fooled-whom, win fanfare | `SCREEN.WAIT` (`fibbage.js:496`) + `CUE.REVEAL_STING`/`WIN_FANFARE` + `ctx.toScoreboard()` (lines 478-516) | **Instrumental 3.mp3** — loudest RMS, fullest mix; the payoff-moment energy |
| 4. Next-round loop / final wrap | Loop back to round 2/3, or terminal `ctx.endGame()` | The `ctx.after(6, ...)` branch logic (lines 509-514) | **Instrumental 4.mp3** — shortest, most consistently punchy; tight driving closer |

Wire via `AudioManager.music(name, opts)` (`src/tv/audio/AudioManager.js`) — check the existing
`MUSIC_FILES`/`musicUrl()` pattern (already supports per-game `{dir, file}` entries) and extend
it for per-PHASE tracks within a game, OR call `AudioManager.music()` directly from
`FibbageScene.js` at each phase transition with an explicit URL — whichever fits the existing
audio architecture more cleanly (read `AudioManager.js` fully before deciding; don't bolt on a
parallel music system). Phase 3 and 4 share the same code path (`advanceToReveal` handles both
the loop-back and the terminal case) — you'll need a flag (e.g. `state.questionIdx ===
state.questions.length - 1`) to know which instrumental to play, since there's no separate
SCREEN state distinguishing them.

**No chorus-clip windows needed** — user confirmed full-loop-from-start is fine for in-game
ambience (unlike the board-preview chorus, which uses a tuned window). Just call `music()` with
no `{start,end}` opts.

## 8. Winner/reveal SFX — funny sound research required

The user wants a funny sound effect for key reveal moments (this is the Fibbage spec — apply the
"winner selected" pattern from `LA COUSA MAYOR`'s spec conceptually, but for THIS game the
analogous moment is: a player gets fooled / the truth is revealed). Source 2-4 CC0 or
royalty-free comedic SFX online (game-show wrong-buzzer, exaggerated "gotcha" stinger, crowd
laugh, etc.) suited to:
- The "fooled" reveal beat (someone picked a lie) — a comedic "wrong answer" sting
- The "truth found" beat — a positive ding/chime, can reuse `CUE.CORRECT_DING` if it already
  exists and fits, or source a punchier replacement
- Round-win / final-round-win fanfare — can reuse the existing `CUE.WIN_FANFARE` SFX if it's
  already good, or source something funnier/more roast-appropriate

Check `src/shared/protocol.js`'s `CUE` enum (already has `REVEAL_STING`, `CORRECT_DING`,
`WRONG_BUZZ`, `WIN_FANFARE`, `CROWD_OOH`) — these likely already have SFX files wired
(`server/games/fibbage.js` already calls `ctx.cue(CUE.REVEAL_STING)`/`WIN_FANFARE`). **First
check whether the existing SFX for these cues sound funny enough** — listen to whatever's
currently mapped (find the SFX file paths, likely under `public/assets/audio/sfx/` or similar)
before sourcing new ones. Only source replacements if the current SFX are flat/generic. Document
exactly which cue → which file, and the source/license of anything newly added.

## 9. Verification before declaring done

- `node server/games/fibbage.test.mjs` → must report `RESULTS: N PASS, 0 FAIL`
- Full suite regression: re-run the project's test runner across all game files to confirm
  nothing else broke (this project has ~900+ self-running test assertions across the 6 games —
  check how the existing Makefile/`npm test` invokes them and run that, don't just test this one
  file in isolation)
- Browser-verify live: start the dev servers (`node server/index.js` + `npm run dev`), play
  through a full 3-round EL COUSÓN game with 2 phone clients, confirm: round multiplier is
  visibly correct (R2 scores ~2x, R3 ~3x of equivalent R1 outcomes), the sequential reveal reads
  as a clean dramatic beat (not instant or janky), per-round points display alongside cumulative,
  ambience music swaps correctly at each phase transition with no audio glitch/overlap, and SFX
  fire at the right moments

## 10. Implementation notes (§8 SFX sourcing)

`public/assets/audio/sfx/{correct_ding,wrong_buzz}.ogg` were sourced this session (the other two
platform-shared cues this spec's §8 asks about, `reveal_sting`/`win_fanfare`, already existed in
that directory from separate work — not overwritten here to avoid clobbering already-placed
assets; if they still sound flat, re-source them the same way):

| Cue | Source file | Origin | License |
|---|---|---|---|
| `CUE.CORRECT_DING` → `correct_ding.ogg` | Mixkit "Correct answer tone" (`/free-sound-effects/correct/`) | `https://assets.mixkit.co/active_storage/sfx/2870/2870-preview.mp3`, converted MP3→OGG (ffmpeg native `vorbis` encoder, q5) | Mixkit Free License — free for commercial + personal use, **no attribution required** (not CC0/public-domain; confirmed via `https://mixkit.co/llm-info/`) |
| `CUE.WRONG_BUZZ` → `wrong_buzz.ogg` | Mixkit "Game show wrong answer buzz" (`/free-sound-effects/buzzer/`, `/free-sound-effects/game-show/`) | `https://assets.mixkit.co/active_storage/sfx/950/950-preview.mp3`, converted MP3→OGG (ffmpeg native `vorbis` encoder, q5) | Mixkit Free License, same as above |

No CC0 (true public-domain) candidate existed for either of these two — only CC-BY alternatives,
which this project can't use (no SFX attribution/credits mechanism exists). `AudioManager._tryOgg()`
picks these up automatically (no code change needed) since the drop-in-a-real-OGG path was already
wired; the procedural WebAudio fallback for these two cues is now dead code for as long as these
files remain in place.
