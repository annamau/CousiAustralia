# COUS-ORDEN (Quixort) — Base-Rules Fidelity + Phase Polish Spec

Standalone spec for a dedicated session. Self-contained — no other doc required, though
[`docs/specs/SERVER_PHONE_SPEC.md`](./SERVER_PHONE_SPEC.md) and
[`docs/specs/TV_ENGINE_SPEC.md`](./TV_ENGINE_SPEC.md) are the engine-contract references if
something here seems to conflict with the platform rules.

Engine GAME id: `quixort`. Display name: **COUS-ORDEN**. Server file: `server/games/quixort.js`
(470 lines). TV scene: `src/tv/scenes/QuixortScene.js`. Phone screen used: `quixort/reorder`
(`src/phone/screens/reorder.js`).

## 1. Real-game research (already done — ground truth, don't re-research)

Quixort is a **real Jackbox title** (Party Pack 9, 2022) — not just this codebase's pun-name.
Real structure: **3 rounds**, escalating *difficulty* not points — R1 baseline sort; R2 adds
"bogus answers" you must trash instead of place; R3 (final) gives "2 goes at getting the order
correct," hardest prompts. Block-fall speed increases every round. **No per-round point-value
multiplier was found documented anywhere for real Quixort** — it's team-based co-op scoring in
the real game, not the individual-score model this codebase uses, and escalation is mechanical
(harder/faster), not numeric.

Real Quixort's "tutorial" is a **skippable on-screen instructions overlay** (toggleable in
settings), not a separate scored-as-zero full round.

**General Jackbox escalation pattern** — confirmed real and well-documented via Fibbage (the
trope-setter): 1x/2x/3x across rounds 1/2/final. This IS a real, citable Jackbox convention — but
it belongs to Fibbage, not Quixort. If you want COUS-ORDEN to feel more "escalating-stakes," the
honest framing is: **borrowing Fibbage's convention deliberately**, not reproducing what real
Quixort itself does (real Quixort escalates via speed/difficulty, not points).

Current code (`server/games/quixort.js`): `SCORED_LISTS = 3` (line 125) — **round count already
matches real Quixort**. 1 practice round prepended (`pickLists`, lines 145-157) — more elaborate
than real Quixort's lightweight instructions-overlay tutorial, but not wrong, just a different
(more built-out) take on onboarding; not a bug to fix. Scoring (`scoreOrder`, lines 94-107): flat
+100 per correctly-placed block + 250 perfect-list bonus, **identical formula every round, no
escalation**. No difficulty escalation (block speed, decoy answers) is currently wired either —
`sort_seconds` is static across rounds.

## 2. Decision required before implementing — flag this to the user, don't assume

Two legitimate paths exist and the research explicitly couldn't pick one for you:
1. **True-to-real-Quixort**: leave scoring flat (it already is), instead add real difficulty
   escalation — faster countdown / harder lists / decoy-trash mechanic per round. This is MORE
   work (new mechanic) but is what the actual game does.
2. **Borrowed-Fibbage-convention**: add a point multiplier (round 1 = 1x, round 2 = 2x, round 3 =
   3x) even though real Quixort doesn't do this, because it's simpler to implement and still
   gives the "stakes rising" feeling the user wants.

If this session can't get explicit user confirmation before starting, default to **path 2**
(point multiplier) since it's lower-risk/lower-scope and was the explicit ask in this round of
work ("continue only with the base rules" — and the base-rules pass elsewhere in this project did
land point multipliers where real, so a borrowed-but-flagged multiplier here keeps consistency
without claiming false fidelity). Document clearly in the PR/commit message that this is an
explicit deviation from true Quixort (which has no point escalation), borrowing Fibbage's
convention instead — don't let this read as "verified real-game fidelity" when it isn't.

## 3. If implementing the point-multiplier path

In `advanceToReveal` (`server/games/quixort.js`, ~lines 248-255, where `scoreOrder(submitted,
state.correctIds)` is called and `points` is computed), multiply the returned points by a
round-index-derived multiplier before `ctx.addScore(...)`:

```js
const ROUND_MULT = [1, 2, 3]; // index by scored-round position, NOT state.listIdx directly
                                // (listIdx 0 is the practice round — exclude it from indexing)
```

Practice round stays unscored regardless (existing `is_practice` zero-points logic, line 253,
unchanged). Scored round 1 = 1x (+100/block, +250 perfect), round 2 = 2x (+200/block, +500
perfect), round 3/final = 3x (+300/block, +750 perfect).

**Test requirement**: extend `node server/games/quixort.test.mjs` to assert the multiplier
applies correctly per scored round and the practice round stays at 0 regardless. Must report
`RESULTS: N PASS, 0 FAIL`.

## 4. If implementing the difficulty-escalation path instead

Scale `sort_seconds` down per round (faster countdown = harder), and/or introduce decoy "bogus"
blocks in round 2+ that must be dragged OFF the list rather than placed (a real mechanic from
actual Quixort) — this is a bigger lift (new UI affordance on the phone's `reorder.js` screen for
trashing a block, new server-side validation that decoys aren't scored as placement errors). Only
take this path if there's clear time budget; flag the scope honestly rather than half-implementing
it.

## 5. Round-stakes announcer copy

If point-multiplier path (§3):
- Before round 2: **"Ronda 2: el doble de puntos. Couso ya no se libra tan fácil."**
- Before round 3 (final): **"Última ronda. Triple de puntos. Es ahora o nunca para humillar — o
  salvar — a Couso."**

If difficulty-escalation path (§4), write copy describing the actual new mechanic instead (e.g.
"Ronda 2: ahora hay respuestas trampa. ¡Tíralas fuera!") — don't reuse the point-multiplier copy
for a mechanic that doesn't multiply points.

Insert into the existing between-round `ctx.toScoreboard` flow (`quixort.js:302-318`) or as a
short standalone "stakes" TV beat before `startSort` fires for the next round (lines 161-224).

## 6. Per-round point display

Show points earned **this round** (block-correctness + perfect-bonus, post-multiplier if §3)
alongside the cumulative total during the reveal (`advanceToReveal`, lines 228-324). Skip this
for the practice round (always 0, no need to display a redundant zero prominently).

## 7. Sequential reveal

COUS-ORDEN's reveal already has a natural staggered structure (showing the correct order, then
per-player scores) — check `QuixortScene.js`'s current reveal rendering and apply the same
Tweens-based staggering principle as EL COUSÓN's spec (tracked tweens, no raw timers): reveal the
correct block order first (a satisfying "snap into place" animation), THEN reveal each player's
score with a count-up, THEN the perfect-bonus stinger if anyone hit it. Confirm the existing
reveal payload already has per-player correctness data before assuming a protocol change is
needed.

## 8. Per-game leaderboard vs. whole-night leaderboard

This game owns its own in-game scoreboard/winner determination across its 3 scored rounds
(practice excluded). The whole-night games-won-count leaderboard is a separate, cross-game
concern owned by `server/GameManager.js`, **out of scope here**. Ensure `ctx.endGame(...)`
correctly resolves this game's winner.

## 9. Ambience music wiring (4 phases → 4 instrumentals)

Files exist, correctly named: `public/assets/music/couso-order/Instrumental 1.mp3` through
`Instrumental 4.mp3` (MD5-confirmed distinct). The vocal track (`Cous-Order v2.mp3`, same folder)
is already wired separately as the selection/credits theme — don't touch it.

Researched phase mapping (RMS/crest-factor grounded):

| Phase | What's happening | SCREEN states / code | Instrumental |
|---|---|---|---|
| 1. Práctica | Untimed-feeling tutorial round, no stakes (30s) | `startSort()` on `state.lists[0]` where `is_practice===true` (`quixort.js:161-224`); `quixort/reorder` screen with `practice:true` badge | **Instrumental 2.mp3** — quietest/most spacious of the four (high crest factor); low-pressure onboarding bed, 5:40 long so it loops comfortably under an untimed intro |
| 2. Orden bajo presión | Scored reorder under a real ticking countdown (45s) | `startSort()` scored path (`is_practice===false`), submission `quixort.js:358-406`, `quixort/reorder` screen | **Instrumental 3.mp3** — loudest, most consistently dense/pushed (lowest crest factor = least dynamic headroom); matches ticking-clock concentration |
| 3. Revelación + puntuación | Correct order shown, scores/perfect-bonus revealed, 6s drumroll hold | `advanceToReveal()` (`quixort.js:228-324`), `CUE.CORRECT_DING`/`GLITCH_STAB` (lines 276-280) | **Instrumental 1.mp3** — second-hottest but more dynamic and shorter (3:43) than Instrumental 3, giving room for SFX accents to read against the bed |
| 4. Cierre | Final `ctx.toScoreboard({rows: ctx.scoreboard()})` after all lists exhausted | `quixort.js:319-322` (final branch of `advanceToReveal`'s `ctx.after(6,...)`) | **Instrumental 4.mp3** — sparsest-on-average but highest peaks; "big hit then breathe" character fits a wrap/landing moment |

Wire via `AudioManager.music(name, opts)` — same architectural decision as the other 5 specs
(check existing `MUSIC_FILES`/`musicUrl()` pattern before extending). **No quixort-specific code
exists in `GameManager.js`** — confirmed the lifecycle is fully generic, so all music-phase
triggers must live inside `quixort.js` itself, alongside the existing `ctx.cue(...)` calls.
Full-loop-from-start, no chorus-clip windows needed.

## 10. Winner/reveal SFX — funny sound research required

Source 2-4 CC0/royalty-free comedic SFX for:
- Each correctly-placed block snapping into the reveal order — a satisfying "click"/"snap" (may
  already exist via `CUE.CORRECT_DING`, check first)
- A wrong/misplaced block — a comedic "wrong" buzz distinct from the correct-ding (check
  `CUE.GLITCH_STAB`/`WRONG_BUZZ` first)
- The perfect-list bonus (all blocks correct) — something extra celebratory, distinct from a
  normal round-clear

Check `src/shared/protocol.js`'s `CUE` enum and what's already wired in `quixort.js` before
sourcing anything new. Document file path + source/license for additions.

## 11. Verification before declaring done

- `node server/games/quixort.test.mjs` → must report `RESULTS: N PASS, 0 FAIL`
- Full suite regression (check the project's test-runner invocation, run it fully)
- Browser-verify live with 2 phone clients: confirm whichever escalation path was chosen reads
  correctly and is HONESTLY documented as real-fidelity vs. borrowed-convention, practice round
  still scores 0, sequential reveal animates cleanly, per-round points display, ambience swaps
  correctly per phase, SFX fire at the right moments
