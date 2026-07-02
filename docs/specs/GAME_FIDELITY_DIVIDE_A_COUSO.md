# DIVIDE A COUSO (Split the Room) — Base-Rules Fidelity + Phase Polish Spec

Standalone spec for a dedicated session. Self-contained — no other doc required, though
[`docs/specs/SERVER_PHONE_SPEC.md`](./SERVER_PHONE_SPEC.md) and
[`docs/specs/TV_ENGINE_SPEC.md`](./TV_ENGINE_SPEC.md) are the engine-contract references if
something here seems to conflict with the platform rules.

Engine GAME id: `split_the_room`. Display name: **DIVIDE A COUSO**. Server file:
`server/games/split_the_room.js` (622 lines). TV scene: `src/tv/scenes/SplitScene.js`. Phone
screens used: `text_entry`, `vote_binary` (`src/phone/screens/voteBinary.js`), `wait`.

## 1. Real-game research (already done — ground truth, don't re-research)

**Correction**: Split the Room is Jackbox Party Pack **5** (2018), not 4. Real structure: round
count **scales with player count, not 1-per-player** — 3-5 players get 2 standard rounds + 1
final round; 6+ players get 1 standard round + 1 final round. The final round is **structurally
different**, not just worth more points: it drops the yes/no format for a "Decisive Dilemma"
would-you-rather (game supplies door A, players write door B) and **removes the Time Bonus**
present in standard rounds.

**Critical finding — falsifies the user's "round 2=2x, final=3x" assumption for THIS game
specifically**: real Split the Room has **no round-to-round point multiplier at all**. The only
round-to-round scoring change is the Time Bonus disappearing in the final round — not a points
multiplier appearing. Scoring is closer-to-50/50 = more points, confirmed by multiple sources
(PCGamer direct quote on the "Perfect Split" bonus, also rewarded for off-by-one splits with an
odd player count).

Current code (`server/games/split_the_room.js`): round count is **wrong** —
`MAX_ROUNDS_DEFAULT = 4` (line 398), actual rounds = `min(players.length, 4, bank.items.length)`
(line 416) — i.e. one dilemma per player, capped at 4. This does not match the real game's fixed
2-3 rounds regardless of player count. Scoring (`computeSplitScore`, lines 58-63:
`pts = round(500 * (1 - |50 - siPct| / 50))`) already correctly implements "closer to 50/50 =
more points" — **this formula is correct, do not change it**. Super Split bonus
(`isSuperSplit`, lines 78-83, flat 1000 pts) already matches the real "Perfect Split" /
"1-vote-apart" rule closely — **also correct, do not change it**. No Time Bonus exists anywhere
in the file (a genuine, real fidelity gap, but optional — see below). **Do not add an escalation
multiplier** — confirmed not to exist in the real game.

## 2. Required fix — round count

In `server/games/split_the_room.js`, replace the player-count-driven round calc (line 416) with
a fixed small count independent of player size, matching the real game's envelope: e.g.
`Math.min(3, bank.items.length)` for "2 standard + 1 final" (or `Math.min(2, bank.items.length)`
if you want to match the simpler "1 standard + 1 final" tier real Split the Room uses for larger
groups — pick one tier and apply it consistently; don't try to replicate the real game's
player-count branching unless it's trivial to do cleanly). Also update `MAX_ROUNDS_DEFAULT`
(line 398) to match. This **shortens** playtime versus the current per-player scaling, which is
desirable for a party with more than 3-4 players.

**Test requirement**: extend the existing test file
(`node server/games/split_the_room.test.mjs`) to assert the new fixed round count, regardless of
player count (test with both a 2-player and a 6-player room). Must report `RESULTS: N PASS, 0
FAIL` when done.

## 3. Do NOT add a point-escalation multiplier

This is the one game (along with COUS-ORDEN and COUSO K.O.) where the user's original
"round2=2x, final=3x" memory does **not** apply — verified false for the real game. If the
implementing session is tempted to add one for "consistency" with EL COUSÓN's spec, don't — that
would be a fidelity regression, not an improvement. The escalating-stakes *feeling* should come
from the final round being structurally different (see §4), not from bigger numbers.

## 4. Optional but recommended — Time Bonus (a genuine, real fidelity gap)

Real Split the Room has a Time Bonus component in standard rounds (faster room consensus = bonus
points) that this codebase doesn't implement at all. This is real-rule-fidelity, not a roast
deviation, so it's in scope for this spec if time allows — but it's lower priority than the round
count fix. If implementing: hook into `advanceToReveal` (`split_the_room.js:292-322`), using the
gap between `state.voteDeadline` and the actual timestamp when `ctx.maybeAdvanceWhen` fired early
(line 506) as the bonus input — faster full-room consensus = bigger bonus, scaled down to zero by
the deadline. Keep it simple; don't over-engineer the curve.

## 5. Round-stakes announcer copy — ONLY for the structural final-round shift, not score-doubling

Since there's no point escalation, don't write "puntos se duplican" copy for this game (that
would describe a mechanic that doesn't exist). Instead, the between-round copy should announce
the **shift in format** for the final round. Example, inserted the same way as other games (TV
banner before the final round's `startFill()` call):

> **"ÚLTIMA RONDA — el dilema definitivo. Sin bonus de velocidad esta vez. Esto va en serio,
> Couso."**

If you implemented the Time Bonus (§4), this copy doubles as the explanation for why it's gone in
the final round — genuinely informative, not just flavor text.

## 6. Per-round point display

Show the points earned **this round** (the `computeSplitScore` result, plus the 1000-pt Super
Split bonus if it fired) alongside the cumulative total during the reveal beat
(`advanceToReveal`, lines 352-365 builds the TV payload — check if per-round delta is already
exposed; if not, add it, reusing the `_deltas` pattern from `server/context.js`'s `addScore` if
applicable).

## 7. Sequential reveal — apply EL COUSÓN's pattern if it fits this game's data shape

EL COUSÓN's spec calls for a staggered, dramatic reveal (wrong-pickers grouped by who-fooled-
whom, then truth-pickers with points). DIVIDE A COUSO's reveal is structurally different — there's
no "who fooled whom," just a SÍ/NO split percentage and a single author's score. Consider an
analogous but game-appropriate sequential reveal: e.g. the split percentage animates in
(needle/bar filling from 0 to the final SÍ/NO split, not snapping instantly), THEN the author's
score reveals with a count-up, THEN (if applicable) the Super Split bonus stinger fires
separately as its own beat. Use the Tweens engine for all of this (`Tweens.to`/`Tweens.delay`,
tracked via `this.track()`, never raw `setTimeout`/rAF) in `SplitScene.js`. This is a TV-scene
animation improvement, not a protocol change — confirm the existing reveal payload
(`split_the_room.js:352-365`) already has everything needed (it should: `si`/`no`/`siPct`/
`noPct`/`superSplit`) before assuming you need new fields.

## 8. Per-game leaderboard vs. whole-night leaderboard

Same boundary as every other game's spec: this game owns its own in-game scoreboard/winner
determination (cumulative score across its now-fixed 2-3 rounds). The whole-night
games-won-count leaderboard is a separate, cross-game concern owned by `server/GameManager.js`,
**out of scope here**. Just ensure `ctx.endGame(...)` correctly resolves and records this game's
winner.

## 9. Ambience music wiring (4 phases → 4 instrumentals)

Files exist, correctly named: `public/assets/music/divide-couso/Instrumental 1.mp3` through
`Instrumental 4.mp3` (MD5-confirmed distinct). The vocal track (`Divide the Couso v1.mp3`, same
folder) is already wired separately as the selection/credits theme — don't touch it.

Researched phase mapping (LUFS/RMS/LRA grounded):

| Phase | What's happening | SCREEN states / code | Instrumental |
|---|---|---|---|
| 1. Write dilemma | Author free-types the fill-in-the-blank | `SCREEN.TEXT_ENTRY` (`startFill()`, lines 143-219, rejoin `:541`) | **Instrumental 2.mp3** — quiet-but-present, moderate dynamic range; focused-writing bed, long enough (124.7s) to cover a 60s fill timer without an obvious loop |
| 2. Vote SÍ/NO | Everyone but the author votes binary | `SCREEN.VOTE_BINARY` (`advanceToVote()`, lines 234-288, rejoin `:574`) | **Instrumental 1.mp3** — loudest/most consistent (lowest LRA = sustained energy, no big dips); driving tension-holding loop, matches the ~30s vote timer with headroom |
| 3. Reveal split | Split %s animate in, SUPER SPLIT fanfare or normal sting, points awarded | `advanceToReveal()` (lines 292-394), `CUE.WIN_FANFARE`/`REVEAL_STING` (lines 334-340) | **Instrumental 4.mp3** — lowest LUFS but widest LRA (5.2, biggest quiet/loud swings); the dynamic swing mirrors the "needle swinging to the split" visual |
| 4. Close / final wrap | Terminal `ctx.endGame(...)` after the last round | The `else` branch inside `advanceToReveal`'s `ctx.after(6,...)` (lines 390-392) | **Instrumental 3.mp3** — longest (185.5s), most "settled" mid-range track; comfortable wrap bed for the final-scoreboard hold |

Wire via `AudioManager.music(name, opts)` — same pattern/decision as in EL COUSÓN's spec §7
(check existing `MUSIC_FILES`/`musicUrl()` architecture before deciding how to extend it for
per-phase tracks; don't build a parallel system). Full-loop-from-start, no chorus-clip windows
needed for in-game ambience.

## 10. Winner/reveal SFX — funny sound research required

Source 2-4 CC0/royalty-free comedic SFX for:
- The split-reveal moment (the needle/bar landing on the final %) — a "ta-da" or drumroll-payoff
  sting
- Super Split bonus fires — something extra celebratory/over-the-top (this is the rare, big
  moment — make it feel special, distinct from a normal round's reveal sting)
- A landslide split (very lopsided, e.g. >85/15) — consider a distinct "yikes"/comedic-groan SFX
  for when the room is NOT divided at all (this is funny precisely because it's the opposite of
  the game's goal)

Check `src/shared/protocol.js`'s `CUE` enum first — `REVEAL_STING`, `WIN_FANFARE`,
`CROWD_OOH` likely already have SFX wired via `ctx.cue(...)` calls already present in
`split_the_room.js`. Listen to what's currently mapped before sourcing replacements; only replace
if genuinely flat. Document file path + source/license for anything newly added.

## 11. Verification before declaring done

- `node server/games/split_the_room.test.mjs` → must report `RESULTS: N PASS, 0 FAIL`
- Full suite regression (check the project's test-runner invocation, run it fully, not just this
  file)
- Browser-verify live with 2 phone clients: confirm round count is now fixed (2-3) regardless of
  player count, no escalation multiplier was accidentally added, final-round copy/structural
  shift reads correctly, sequential reveal animates cleanly, per-round points display, ambience
  swaps correctly per phase, SFX fire at the right moments
