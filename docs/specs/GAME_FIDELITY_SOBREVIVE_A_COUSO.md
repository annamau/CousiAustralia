# SOBREVIVE A COUSO (Survive the Internet) — Base-Rules Fidelity + Phase Polish Spec

Standalone spec for a dedicated session. Self-contained — no other doc required, though
[`docs/specs/SERVER_PHONE_SPEC.md`](./SERVER_PHONE_SPEC.md) and
[`docs/specs/TV_ENGINE_SPEC.md`](./TV_ENGINE_SPEC.md) are the engine-contract references if
something here seems to conflict with the platform rules.

Engine GAME id: `survive_the_internet`. Display name: **SOBREVIVE A COUSO**. Server file:
`server/games/survive_the_internet.js` (867 lines). TV scene: `src/tv/scenes/SurviveScene.js`.
Phone screens used: `text_entry` (used for both the answer AND the twist-writing step — confirm
this in the code), `vote`, `wait`.

## 1. Real-game research (already done — ground truth, don't re-research)

Real Survive the Internet (Jackbox Party Pack 4): **4 rounds total** — 3 "regular" rounds (random
pick among Check-In Site, Crowdfunding Site, E-Commerce Site, Job Networking Site, News Site) + a
mandatory **Final Round** that is always Photo Sharing Site. Scoring: **100 points per vote** to
the twist author, **doubled to 200 in the Final Round only** (not rounds 2/3); **20 pity points
per vote** to the original answer's author (one-fifth of the base); a **150-point "Best Burn"
bonus** to the twist author of the round's most-voted item; a **30-point pity bonus** to the
original author if their answer's twist won Best Burn. Winner = most total points after all 4
rounds.

**Critical finding**: escalation is real but **final-round-only** (100→200/vote), NOT a
round-by-round staircase (no 2x in round 2 or 3). Confirmed via 3 independent search-snippet
corroborations of the wiki numbers, though direct-fetch of the wiki was blocked (402/403) — the
100/20/150/30/200 figures are well-corroborated but not primary-sourced; treat as high-confidence,
not absolute certainty.

Current code (`server/games/survive_the_internet.js`): `PROMPTS_PER_GAME = 2` (line 237, comment
says "~2 rounds for time") — **too few**, real game uses 4. Scoring constants (`scoreRound`,
lines 148-198; `bankConsts`, lines 652-660): `TWIST_VOTE_PTS=100`, `AUTHOR_PITY_PTS=20`,
`BEST_BURN_PTS=150` — **all three base values already correctly match the real game**. No
escalation/multiplier logic exists anywhere (confirmed via full-file grep). No 30-point
pity-on-Best-Burn bonus exists either (a minor, real gap).

## 2. Required fix — round count

Change `PROMPTS_PER_GAME` (`survive_the_internet.js:237`) from `2` to **4**, matching the real
game's "3 regular + 1 final" structure. If a distinct Photo-Sharing-style final-round prompt
template doesn't already exist in this game's prompt bank, the minimum-fidelity fix is still "4
prompts total," with the 4th explicitly flagged in code as the escalation round (via
`state.roundIdx`/index check) regardless of which template it happens to draw — don't block this
fix on building a brand-new prompt-template type if one doesn't exist; that's separate scope.
Check the prompt bank (`bank.prompts` or similar, search the file/content source for how prompts
are loaded) for what's actually available before deciding whether a "final round" needs a new
template or can reuse an existing one with just the scoring/copy treated differently.

**Test requirement**: extend `node server/games/survive_the_internet.test.mjs` to assert 4 rounds
run per game (not 2), and that round 4 specifically uses doubled vote-points while rounds 1-3
stay flat. Must report `RESULTS: N PASS, 0 FAIL`.

## 3. Required fix — final-round-only escalation

In `bankConsts(ctx)` (`survive_the_internet.js:652-660`), this function needs to become
round-aware — it currently returns flat constants with no knowledge of which round is active.
Pass `state.roundIdx`/`isFinalRound` in, and on the last round only, double `TWIST_VOTE_PTS`
(100→200). For `AUTHOR_PITY_PTS`: the wiki text only confirms "points are doubled" generically
for the final round, without explicitly stating pity points double too — that's an inference (20→40
per the same one-fifth ratio), not a verified fact. Decide explicitly and document your choice
(scaling pity proportionally is the more internally-consistent option, but flag it as inferred,
not verified, in a code comment). `BEST_BURN_PTS` (150) is **not documented as doubling** —
leave it flat on the final round unless further research confirms otherwise.

Both `advanceToReveal` (where `scoreRound` is called, line 552) and the reveal-payload builder
(lines 600-606) need to read the round-aware constants instead of the flat ones.

## 4. Round-stakes announcer copy

Insert before the final round's `startAnswer` call — natural slot is the
`ctx.toScoreboard({partial:true,...})` block (lines 639-644) or a new transition screen right
before it:

> **"ÚLTIMA RONDA. Los puntos se DOBLAN. Si vas a hundir a Couso, que sea ahora o nunca."**

Since the real announcer's exact wording is unverified, this is original copy matching the
game's tone — don't present it as a transcription of anything real.

## 5. Per-round point display

Show points earned **this round** (twist-votes + pity-votes + Best Burn bonus, with the
round-aware multiplier applied) alongside the cumulative total during the reveal beat
(`advanceToReveal`, check the existing reveal payload for whether per-round delta is already
exposed before adding new fields).

## 6. Sequential reveal — apply EL COUSÓN's staggered pattern

This game's reveal naturally has groupable beats: (1) show each twisted item with its vote count,
ranked, building tension toward (2) the Best Burn winner reveal as a separate, bigger beat, then
(3) the pity-bonus recipient if applicable. Stagger these with the Tweens engine
(`Tweens.to`/`Tweens.delay`, tracked via `this.track()`, never raw timers) in `SurviveScene.js`,
matching the dramatic pacing principle from EL COUSÓN's spec. Confirm the existing reveal payload
already groups data this way (it should — `votesByItem` is built per the earlier music-research
agent's notes) before assuming a protocol change is needed.

## 7. Per-game leaderboard vs. whole-night leaderboard

This game owns its own in-game scoreboard/winner determination across its now-4 rounds. The
whole-night games-won-count leaderboard is a separate, cross-game concern owned by
`server/GameManager.js`, **out of scope here**. Ensure `ctx.endGame(...)` correctly resolves this
game's winner using the new 4-round, final-round-escalated scoring.

## 8. Ambience music wiring (4 phases → 4 instrumentals)

Files exist, correctly named: `public/assets/music/survive-couso/Instrumental 1.mp3` through
`Instrumental 4.mp3` (MD5-confirmed distinct). The vocal track (`Survive the Couso v1.mp3`, same
folder) is already wired separately as the selection/credits theme — don't touch it.

Researched phase mapping (RMS/crest-factor grounded):

| Phase | What's happening | SCREEN states / code | Instrumental |
|---|---|---|---|
| 1. Responde inocente | Player writes an innocent text answer | `startAnswer()` (`survive_the_internet.js:270`, `SCREEN.TEXT_ENTRY` `:302`, rejoin `:818`) | **Instrumental 2.mp3** — shortest (3:15), loud/dense but punchiest peaks of the loud pair; tight, upbeat, doesn't overstay a quick "just type something" phase |
| 2. Retuerce a otro | Player receives someone else's answer + writes the damning twist | `advanceToTwist()` (`:319`, `SCREEN.TEXT_ENTRY` `:393`) | **Instrumental 4.mp3** — mellower sustained bed with hot transient peaks (high crest factor); mischievous, building-toward-something character |
| 3. Vota lo más cruel | Room votes on the most damaging twist | `advanceToVote()` (`:444`, `SCREEN.VOTE` `:533`) | **Instrumental 1.mp3** — loudest, most consistently driving (lowest crest factor = most compressed/relentless); chaotic, competitive crunch under a vote countdown |
| 4. Veredicto y marcador | Reveal scores, partial scoreboard, loop to next round or terminal board | `advanceToReveal()` (`:548`), partial-scoreboard loop (`:639-649`), terminal (`:647`) | **Instrumental 3.mp3** — by far the longest (8:00), covers the reveal+scoreboard+next-round sequence without an awkward loop; quietest RMS but hottest peak and highest crest factor, good "drumroll → big hit" feel |

Wire via `AudioManager.music(name, opts)` — same architectural decision as the other specs. With
the round count now at 4 (was 2), phase 4 loops 3 times before the terminal board (was 1 time) —
confirm Instrumental 3's 8-minute length comfortably absorbs that without sounding repetitive on
each loop restart (it should, given the length, but verify by ear during live testing).
Full-loop-from-start, no chorus-clip windows needed.

## 9. Winner/reveal SFX — funny sound research required

Source 2-4 CC0/royalty-free comedic SFX for:
- The vote-reveal moment per twisted item — a comedic "reaction" sting as each vote count is
  revealed
- The Best Burn winner specifically — something bigger/more savage-sounding than a normal reveal,
  this is the round's headline moment
- The final-round (doubled points) win — consider a distinct, more dramatic fanfare than rounds
  1-3's win sting, matching the raised stakes

Check `src/shared/protocol.js`'s `CUE` enum and what's already wired in
`survive_the_internet.js` before sourcing anything new. Document file path + source/license for
additions.

## 10. Verification before declaring done

- `node server/games/survive_the_internet.test.mjs` → must report `RESULTS: N PASS, 0 FAIL`
- Full suite regression (check the project's test-runner invocation, run it fully)
- Browser-verify live with 2 phone clients: confirm the game now runs 4 full rounds (was 2),
  round 4 specifically shows doubled vote-points (rounds 1-3 stay flat), sequential reveal
  animates cleanly, per-round points display, ambience swaps correctly per phase across all 4
  rounds, SFX fire at the right moments, and overall playtime increase (2→4 rounds) doesn't make
  the game drag — pace-check live, not just functionally
