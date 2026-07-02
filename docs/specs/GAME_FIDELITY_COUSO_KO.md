# COUSO K.O. (Tee K.O.) — Base-Rules Fidelity + Phase Polish Spec

Standalone spec for a dedicated session. Self-contained — no other doc required, though
[`docs/specs/SERVER_PHONE_SPEC.md`](./SERVER_PHONE_SPEC.md) and
[`docs/specs/TV_ENGINE_SPEC.md`](./TV_ENGINE_SPEC.md) are the engine-contract references if
something here seems to conflict with the platform rules.

**This is the biggest structural gap of all 6 games** — read this whole spec before starting,
the round-count fix here is real game-architecture work, not a config tweak.

Engine GAME id: `tee_ko`. Display name: **COUSO K.O.**. Server file: `server/games/tee_ko.js`
(1001 lines — the largest of the 6 game files). TV scene: `src/tv/scenes/TeeKoScene.js`. Phone
screens used: `teeko/draw` (`src/phone/screens/draw.js`), `teeko/slogan`
(`src/phone/screens/slogan.js`), `teeko/build` (`src/phone/screens/build.js`), `vote`.

## 1. Real-game research (already done — ground truth, don't re-research)

**Correction**: Tee K.O. is Jackbox Party Pack **3** (2016), not 5. 3-8 players. Real structure
is a **3-round gauntlet, not a seeded bracket**: R1 — each player draws 3 designs + writes 4+
slogans; pieces are shuffled to OTHER players; each player combines their dealt art+slogan into a
shirt (the player chooses the combo — confirmed NOT a fully-automatic random pairing); shirts
gauntlet (winner-stays-on vote format, most votes advances) until one R1 champion + one "win
streak" winner emerge. R2 — same flow but lighter (1 design + 2 slogans), recycling unused R1
pieces; produces another champion + streak winner. R3 (final) — **no new drawing/writing at
all** — the round-winners + streak-winners from R1/R2 head-to-head in a finals-only gauntlet; only
one winner, no streak award this round.

**Decisive finding — completely falsifies any point-multiplier theory for this game**: real Tee
K.O. has **no numeric escalating point system whatsoever**. It's pure majority-vote elimination
per matchup — "it doesn't matter how many showdowns you won prior to the last round, the only way
to win is if your t-shirt wins the very final showdown." There is nothing to multiply; the stakes
escalate structurally (fewer, higher-value matches at the end), not numerically.

**Confirmed correct, NOT a deviation** (an earlier research pass flagged this as a possible
divergence — it isn't): real Tee K.O.'s build phase has the player CHOOSE how to combine their
dealt art+slogan, not a fully-automatic random pairing. This codebase's `commitShirt` manual-
choice flow already matches the real game. **Do not change the build phase** — leave it exactly
as-is, the earlier flag was a false alarm.

**Genuine minor divergence**: real Tee K.O. allows self-voting ("unlike most Jackbox games,
players are able to vote for themselves"); this codebase blocks it (`disabled: ownsA/ownsB`,
lines 560-563 and 871-872). Optional fix, see §4.

Current code (`server/games/tee_ko.js`): implements exactly **ONE** pass — draw (line 321) →
slogan (363) → deal via Sattolo derangement shuffle (131-195, 409) → build/manual-choice (400,
830-859) → ONE gauntlet bracket (447-471) → `crownChampion` (656-691). **This is the real gap**:
real Tee K.O. is a 3-round gauntlet (2 build rounds + 1 finals-only round); this codebase runs
the equivalent of just round 1, then crowns a champion. Scoring is flat (`+100`/duel win, line
609-610; `+250` champion bonus, line 677) with no escalation anywhere — which is actually
**already correct** since the real game has none.

## 2. Required fix — 3-round gauntlet structure

This is the core work. The natural insertion point is `advanceToGauntlet`
(`tee_ko.js:447-471`) — after the current single gauntlet's `crownChampion` would normally fire,
redirect into a **second** draw/slogan/build/gauntlet pass instead of ending the game, producing
an R2 champion + R2 streak winner. Then run a **third, finals-only** gauntlet seeded from the R1
and R2 champions/streak-winners (no new drawing/writing — reuses already-built shirts from R1/R2),
producing the single overall winner.

Concretely, this means:
- `state.subState`/round tracking needs a new dimension: which of the 3 gauntlet rounds is
  active, distinct from the existing within-round match progression (`matchIdx` or similar —
  check the existing bracket/gauntlet pairing logic at `gauntletPairing`, lines 205-216, before
  inventing new state).
- Round 1: full draw (3 designs) + slogan (4+ slogans) — match the existing single-pass code's
  current prompt counts if real-game-accurate, or verify against the research above (3
  designs/4+ slogans for R1).
- Round 2: **lighter** — 1 design + 2 slogans, explicitly recycling unused pieces from R1 (the
  Sattolo-shuffle dealing logic at lines 131-195 needs to account for "pieces not yet used" as a
  pool, not just "pieces from this round" — read the existing `dealPieces` implementation
  carefully before extending it).
- Round 3 (final): no draw/slogan phase at all. Seed directly from R1 champion + R1 streak
  winner + R2 champion + R2 streak winner (4 shirts → a finals-only gauntlet). If fewer than 4
  distinct shirts exist (e.g. same player won both champion and streak in a round), decide a
  sensible fallback (e.g. next-highest-voted shirt fills the slot) — document this decision
  explicitly in code comments since the real game's exact tie/overlap handling isn't documented
  in the research.
- `crownChampion` (lines 656-691) should only fire once, at the end of round 3, not at the end of
  round 1 as it currently does.

**This is a genuinely bigger lift than any other game's fix in this 6-spec set** — budget
accordingly. If time-constrained, consider a reduced but still real-fidelity-respecting fallback:
**2 rounds instead of 3** (1 full build round + 1 finals-only round, skipping the lighter "round
2 rebuild" tier) — this captures the core "finals are structurally separate, no new content" idea
without the full 3-tier complexity. If you take this fallback, document clearly that it's a
deliberate scope reduction from the true 3-round structure, not an oversight.

**Test requirement**: this needs substantial new test coverage in `node
server/games/tee_ko.test.mjs` — assert the full 3-round (or 2-round fallback) flow runs end to
end, round 2 correctly reuses unused R1 pieces (not duplicates, not pieces already used), round 3
has no draw/slogan phase and correctly seeds from the right 4 (or 2) shirts, and `crownChampion`
fires exactly once at the true end. Must report `RESULTS: N PASS, 0 FAIL` — this file will need
the most new test surface of all 6 games given the structural change.

## 3. Do NOT add a point-escalation multiplier

Confirmed: real Tee K.O. has zero point escalation, pure elimination. Keep `duel_win_points`
(line 609-610) flat across all rounds and gauntlet tiers. The "bigger stakes" feeling should come
entirely from the structural change in §2 (fewer, higher-value matches as rounds progress, finals
having no new content), not from inflating numbers that don't exist in the source game.

## 4. Optional, real-fidelity — allow self-voting

Real Tee K.O. allows it; this codebase blocks it. Low-risk, single-source change: remove the
`disabled: ownsA/ownsB` guards at `tee_ko.js:560-563` and the hard-return guards at `:871-872`.
Minor — do this only after §2 is solid, it's not load-bearing for the round-structure fix.

## 5. Round-stakes announcer copy

Since there's no point escalation, copy should describe the STRUCTURAL stakes shift instead
(no new content in finals, win-or-go-home framing):

- Before round 2 (lighter rebuild round) starts: **"Ronda 2 — menos piezas, mismo caos. A ver
  qué sale."**
- Before round 3 (finals, no new drawing): **"Última ronda. Esta camiseta no es para ganar
  puntos — es para ganar, punto. Couso, prepárate para verlo en la pantalla del bar para
  siempre."**

Insert near `startGauntletRound`/the new round-2 trigger point and near the new finals-only
trigger point (both new code from §2 — there's no existing line reference since this phase
doesn't exist yet).

## 6. Per-round point display

Show duel-wins this round (count, not points-with-multiplier since there's no multiplier) per
player, alongside whether they're still alive in the gauntlet. Since scoring is flat, the more
meaningful "stakes" display here is survival status (still in it / eliminated this round), not a
point delta — design the UI around that reality rather than forcing a points-focused display that
doesn't fit this game's actual scoring model.

## 7. Sequential reveal

Each gauntlet match reveal is already inherently sequential (one matchup resolves at a time, like
Bracketeering). Focus polish on making the round-2→round-3 TRANSITION feel like a real structural
shift, not just "another round": a distinct TV beat showing "estos son los finalistas" (the 4
shirts advancing to finals) before round 3's matches begin, using the Tweens engine
(`Tweens.to`/`Tweens.delay`, tracked, never raw timers) in `TeeKoScene.js`.

## 8. Per-game leaderboard vs. whole-night leaderboard

This game owns its own in-game scoreboard/winner determination — with the new 3-round structure,
make sure `crownChampion` (now firing once, at the true end) correctly records the final winner.
The whole-night games-won-count leaderboard is a separate, cross-game concern owned by
`server/GameManager.js`, **out of scope here**.

## 9. Ambience music wiring (4 phases → 4 instrumentals)

Files exist, correctly named: `public/assets/music/cousoko/Instrumental 1.mp3` through
`Instrumental 4.mp3` (MD5-confirmed distinct). The vocal track (`Couso K.O. v2.mp3`, same folder)
is already wired separately as the selection/credits theme — don't touch it. **Note**: with the
new 3-round structure, phases 1-2 (draw+slogan, build) will now repeat TWICE (once for R1, once
for the lighter R2) before phase 3 (gauntlet) runs three times total (R1, R2, R3-finals) and phase
4 (champion) fires once at the true end — update the phase-mapping below mentally to "phases 1-2
repeat per build-round, phase 3 repeats per gauntlet-round including finals, phase 4 fires once."

Researched phase mapping (LUFS/transient-density grounded):

| Phase | What's happening | SCREEN states / code | Instrumental |
|---|---|---|---|
| 1. Manos a la obra | Draw 2-3 doodles, write slogans — repeats per build round (R1 full, R2 lighter) | `SCREEN.DRAW`/`teeko/draw` (`startDraw`, `tee_ko.js:321-347`) + `SCREEN.SLOGAN`/`teeko/slogan` (`startSlogan`, `:363-390`) | **Instrumental 2.mp3** — quietest of the four, widest dynamic range; calmest/most spacious, fits chill solo drawing/writing |
| 2. Se cose la camiseta | Pieces shuffled, player picks art+slogan from dealt hand — repeats per build round | `SCREEN.BUILD`/`teeko/build` (`advanceToBuild`/`pushBuildHand`, `:400-438`) | **Instrumental 3.mp3** — longest runtime, smoothest/fewest sharp hits but denser/more textured mix; anticipatory build-up without spiking too early |
| 3. El Gauntlet | Bracket/gauntlet voting matchups — repeats per gauntlet round, INCLUDING the new finals-only round 3 | `SCREEN.VOTE` (`startMatch`, `:524-577`) + match-reveal (`resolveMatch`, `:590-652`) | **Instrumental 4.mp3** — shortest, punchiest; highest transient density, tightest dynamic range (most compressed = consistently aggressive fight-music) |
| 4. La Camiseta Campeona | Final shirt crowned — fires ONCE now, at the true end of round 3 (not round 1) | `crownChampion` (`:656-691`, `CUE.WIN_FANFARE`) | **Instrumental 1.mp3** — hottest peak level, tied-highest LUFS, cleanest low noise floor; most triumphant/anthemic of the four |

Wire via `AudioManager.music(name, opts)` — same architectural decision as the other specs.
Full-loop-from-start, no chorus-clip windows needed. **Listen-test the repeated phase-3 loop
carefully** once it's firing 3 times per game (R1/R2/finals) instead of once — confirm
Instrumental 4's length/character holds up across all 3 repetitions without feeling stale.

## 10. Winner/reveal SFX — funny sound research required

Source 2-4 CC0/royalty-free comedic SFX for:
- Each gauntlet match win (repeats many times across 3 rounds) — needs to stay fun on heavy
  repeat, test by listening 8-10 times in a row before committing (this fires more often than any
  other game's win-sting given the 3-round structure)
- A "win streak" continuing (a shirt wins multiple matches in a row within one round) — consider
  an escalating/building sting that gets more intense with each consecutive win, distinct from a
  single match win
- The true champion crowning (now a much bigger, rarer moment — fires once per game at the end of
  round 3) — should sound clearly bigger than any in-round win, this is the night's "did Couso's
  shirt win" payoff moment

Check `src/shared/protocol.js`'s `CUE` enum and what's already wired in `tee_ko.js`
(`CUE.WIN_FANFARE` likely present) before sourcing anything new. Document file path + source/
license for additions.

## 11. Verification before declaring done

- `node server/games/tee_ko.test.mjs` → must report `RESULTS: N PASS, 0 FAIL` — this needs the
  most new test coverage of all 6 games, don't skip building it out just because the existing
  single-pass tests still pass
- Full suite regression (check the project's test-runner invocation, run it fully — a structural
  change this size has the highest regression risk of the 6 games, be thorough)
- Browser-verify live with 2 phone clients through a FULL 3-round (or documented 2-round
  fallback) game: confirm round 2 correctly recycles unused R1 pieces (no duplicates), round 3
  has genuinely no draw/slogan phase and correctly seeds from the right finalists,
  `crownChampion` fires exactly once at the true end (not after R1), ambience swaps correctly
  across the now-repeating phases, SFX stay enjoyable across repeated wins, and — critically —
  **pace-check the total playtime live**, since going from 1 round to 3 meaningfully lengthens
  this game; confirm it doesn't drag for a roast-night party setting
