# LA COUSA MAYOR (Bracketeering) — Base-Rules Fidelity + Phase Polish Spec

Standalone spec for a dedicated session. Self-contained — no other doc required, though
[`docs/specs/SERVER_PHONE_SPEC.md`](./SERVER_PHONE_SPEC.md) and
[`docs/specs/TV_ENGINE_SPEC.md`](./TV_ENGINE_SPEC.md) are the engine-contract references if
something here seems to conflict with the platform rules.

Engine GAME id: `bracketeering`. Display name: **LA COUSA MAYOR**. Server file:
`server/games/bracketeering.js` (895 lines). TV scene: `src/tv/scenes/BracketScene.js`. Phone
screens used: `text_entry`, `bracket/bet` (`src/phone/screens/bet.js`).

## 1. Real-game research (already done — ground truth, don't re-research)

Real Bracketeering: 3-16 players, each submits 1-2 answers, seeded into an 8-slot (3-8 players)
or 16-slot (9-16 players) bracket. **3 rounds with distinct identities, not generic "round
1/2/3"**: R1 = normal bracket; R2 = "Blind Bracket" (answers seeded against a DIFFERENT hidden
prompt, revealed only after submission); R3 = "Triple Blind Bracket" (the prompt changes again at
every level as the bracket plays out). Scoring has two components: points scaled to **vote
percentage** earned each round (not flat per-match), plus a flat **500-point bonus** for
predicting/betting the correct winner; the eventual finalists' last-match winner gets an
additional **1,000-point bonus**.

**Verified escalation, final-round-only**: "the points are also doubled this round" applies ONLY
to Round 3 (Triple Blind Bracket). **No R2 multiplier exists** — confirmed real structure is
R1=1x, R2=1x, R3=2x. This directly falsifies the user's general "round2=2x" assumption for this
specific game, same pattern as Survive the Internet and Tee K.O.

**Confirmed real-game divergence, already deliberate in this codebase**: real Bracketeering has a
genuinely SEPARATE bet-vs-vote mechanic — the room votes on which answer is funnier (drives match
outcome + percentage score), while players separately predict/bet at a "Prediction Table" (drives
coin payout only). This codebase's `bet=vote` unification (file header `bracketeering.js:12-13`)
is a confirmed, documented simplification — **not required to fix**, flagged as a bigger
architectural question for the user, not silently implemented either way (see §4).

Current code: bracket sizing (`bracketSize()`, lines 128-130) → 4-slot (1-4 answers) / 8-slot
(5-8 answers), hard-capped at 8 players (line 417) — no 16-slot tier, which is fine/acceptable
since this game's documented scope caps at 8 players. Round count is implicit via
`log2(bracketSize)` — already correct for the player counts this game supports. **All rounds use
the same single prompt** (lines 446, 505, 804) — no Blind/Triple-Blind prompt-shifting exists.
Scoring (`AUTHOR_WIN_PTS: 500`, line 66, applied line 563; `CHAMPION_BONUS: 1000`, line 67,
applied line 657) is **flat, not percentage-scaled** — happens to numerically match the real
game's 500/1000 bonus figures, but the real game ALSO adds a vote%-scaled component on top, which
doesn't exist here. No round escalation exists anywhere (confirmed via grep).

## 2. Required fix — final-round-only escalation

In `resolveCurrentMatch` (`bracketeering.js:560-564`), add a final-round multiplier:

```js
const isFinalRound = state.roundIdx === state.bracket.rounds.length - 1;
const pts = isFinalRound
  ? BRACKET_CONSTS.AUTHOR_WIN_PTS * BRACKET_CONSTS.FINAL_ROUND_MULT
  : BRACKET_CONSTS.AUTHOR_WIN_PTS;
```

Add `FINAL_ROUND_MULT: 2` to the `BRACKET_CONSTS` block (lines 61-68) so it stays the single
source of truth the file header already promises. `CHAMPION_BONUS` (1000) stays flat on top —
the real game's champion bonus is a separate flat add, not part of the round multiplier. **Do
NOT add a round-2 multiplier** — verified absent from the real game.

**Test requirement**: extend `node server/games/bracketeering.test.mjs` to assert round 1 and
(for 8-slot brackets) round 2 use flat `AUTHOR_WIN_PTS`, while the final round doubles it, plus
the flat champion bonus on top. Must report `RESULTS: N PASS, 0 FAIL`.

## 3. Optional, real-fidelity — Blind Bracket prompt-shifting

This is a bigger lift than the scoring fix: real rounds 2-3 change the matchup prompt
mid-bracket. If time allows, this is genuine fidelity work, not a roast deviation — but it
requires new prompt-bank infrastructure (a second/third hidden prompt per game, revealed only at
the right round) that may not currently exist. Check the prompt bank loading code before
committing to this; if it requires substantial new content-authoring work, flag it explicitly as
a separate follow-up rather than half-implementing it under time pressure. The scoring fix (§2) is
the higher-priority, lower-risk piece — do that first and treat this as optional.

## 4. Decision flag — bet vs. vote unification (don't silently change, don't silently keep either)

The real game's bet-then-vote separation is a meaningfully different game flow (two distinct
player actions per match instead of one). This codebase's unification is documented as
deliberate. **Don't change this without explicit user sign-off** — it's a bigger architectural
question than the other fixes in this spec. If the implementing session has a channel to ask the
user, ask; if not, leave it unified (current behavior) and note in the PR/commit description that
this remains a known, deliberate simplification versus the real game, not an oversight.

## 5. Round-stakes announcer copy

Insert into `showBracket()` (`bracketeering.js:452-463`) as a new commentator line bank,
triggered when `state.roundIdx === state.bracket.rounds.length - 1`, alongside the existing
`round_intro` line pick (lines 455-458):

> **"Atención, gallifantes: esto que viene es la FINAL. A partir de aquí los puntos van DOBLES.
> Si tu respuesta gana ahora, vale el doble que antes — así que apuesta como si te jugaras la
> combi de las fiestas, Couso."**

## 6. Per-round point display

Show points earned **this match/round** (win points + bet payout, post-final-round-multiplier if
applicable) alongside the cumulative total + coin total. Bracketeering already has a coin economy
separate from score (`payoutBets()`, lines 265-277) — make sure both are clearly distinguished in
the UI, not conflated into one number.

## 7. Sequential reveal

This game's reveal is inherently matchup-by-matchup (one bracket match resolves at a time, not a
batch reveal like Fibbage) — the staggering principle from EL COUSÓN's spec is less applicable
here since the existing flow is already sequential by nature (`resolveCurrentMatch` →
`advanceAfterMatch` per match). Instead, focus polish on making EACH individual match's reveal
feel dramatic: bet/vote tally animates in (not snaps instantly), THEN the winning answer is
revealed with a stinger, THEN payouts count up. Use the Tweens engine
(`Tweens.to`/`Tweens.delay`, tracked, never raw timers) in `BracketScene.js`.

## 8. Per-game leaderboard vs. whole-night leaderboard

This game owns its own in-game scoreboard/winner determination (`crownChampion()`, lines
651-686; `finishGame()`, lines 689-697, folds remaining coins into score). The whole-night
games-won-count leaderboard is a separate, cross-game concern owned by `server/GameManager.js`,
**out of scope here**. Ensure the champion-crowning logic correctly identifies and records this
game's winner with the new final-round multiplier applied.

## 9. Ambience music wiring (4 phases → 4 instrumentals)

Files exist, correctly named: `public/assets/music/lacousamayor/Instrumental 1.mp3` through
`Instrumental 4.mp3` (MD5-confirmed distinct). The vocal track (`La Cousa Mayor v4.mp3`, same
folder) is already wired separately as the selection/credits theme — don't touch it.

Researched phase mapping (LUFS/RMS grounded — note: differences between these 4 tracks are
fairly subtle, within ~2dB RMS of each other; the mapping below is the best-grounded ordering
from the data, not large stylistic gulfs — do a quick listen-through during implementation to
confirm the energy read also matches by ear):

| Phase | What's happening | SCREEN states / code | Instrumental |
|---|---|---|---|
| 1. Escribe tu respuesta | Player writes their superlative answer | `startAnswer()` (`bracketeering.js:357-398`, `SCREEN.TEXT_ENTRY`, submit handler `:740-771`) | **Instrumental 1.mp3** — punchy peak but the calmest/most-room-to-think RMS of the four; low-pressure writing bed |
| 2. Se forma el cuadro + apuesta | Bracket seeded/shown, betting opens per matchup (bet IS the vote) | `showBracket()` (`:452-463`), `startMatch()` (`:471-530`), `SCREEN.BET`/`bracket/bet`, bet handler `:774-823` | **Instrumental 2.mp3** — longest, loudest/most-limited (peak clips past 0dB), arena-anthem character; "place your bets, sportsbook energy" |
| 3. Se revela el ganador | Match resolves: votes tallied, coins paid out, author points awarded | `resolveCurrentMatch()` (`:540-616`) | **Instrumental 3.mp3** — shortest and hottest RMS (densest/most intense); fits the tense reveal-sting moment, repeats well as the shortest loop per match |
| 4. Campeona del cuadro | Final round resolves into champion, bonus awarded, coins fold into score | `crownChampion()` (`:651-686`), `finishGame()` (`:689-697`) | **Instrumental 4.mp3** — loudest sustained RMS of all four; most triumphant/relentless-energy track, fits the championship payoff |

Note phase 2/3 repeat multiple times per game (once per bracket match) — expected given only 4
tracks for an N-match bracket; this is consistent with how the other games' repeating phases
work. Wire via `AudioManager.music(name, opts)` — same architectural decision as the other specs.
Full-loop-from-start, no chorus-clip windows needed.

## 10. Winner/reveal SFX — funny sound research required (this is THE game the user specifically
called out for winner-reveal SFX)

Source 2-4 CC0/royalty-free comedic SFX specifically for:
- **The match-winner reveal moment** (per matchup, repeats many times per game) — this needs to
  feel punchy and fun every single time since it fires repeatedly; avoid something that gets
  grating on repeat (test by listening to it 5+ times in a row before committing)
- An "upset" variant — when a house-filler "Arn" answer beats a real player, or a clear underdog
  wins — consider a distinct, extra-surprised/comedic sting versus a normal expected win
- The champion-crowning moment (once per game, the biggest payoff) — should sound clearly bigger/
  more triumphant than a regular match win, not just the same sting played louder

Check `src/shared/protocol.js`'s `CUE` enum and what's already wired in `bracketeering.js`
(`CUE.WIN_FANFARE`, `REVEAL_STING` likely already present) before sourcing anything new — listen
first, only replace if genuinely flat/repetitive-feeling. Document file path + source/license for
additions.

## 11. Verification before declaring done

- `node server/games/bracketeering.test.mjs` → must report `RESULTS: N PASS, 0 FAIL`
- Full suite regression (check the project's test-runner invocation, run it fully)
- Browser-verify live with 2 phone clients (note: full bracket testing with only 2 players will
  produce a tiny bracket — verify the multiplier logic explicitly with a larger simulated
  player count via the test file, not just live 2-player smoke-testing): confirm the final round
  specifically shows doubled author-win points (earlier rounds stay flat), match-by-match reveal
  feels dramatic, per-round points display distinctly from coin totals, ambience swaps correctly
  per phase across repeated matches, winner SFX stay fun on repeat plays (not grating)
