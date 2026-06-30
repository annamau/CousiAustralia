# Plan: Make all 6 games perfect & party-ready (v1)

> plan-with-review · FULL gear · 4-expert team researched + cross-checked against live code.
> Date: 2026-06-30. Working dir = MAIN. Pairs with phases-execution.

## Goal
All 6 games are party-ready and **look perfect**: zero literal `{tokens}` on screen, authentic-where-real Pablo content, a **visible per-game countdown that closes early when everyone submits** (uniform across all 6), a themed font on the 3 weak-fit games, and each game **validated end-to-end one-by-one** (socket full-round + a human-approved visual pass) — all with the 878 unit tests + 106 suite files staying green.

## Current state (verified against live code this session)
- **`{Pablo}` bug:** `content/token_values.json` does **not exist** → `resolveTokens` (server/content.js:94-105) keeps every `{TOKEN}` literal. **322× `{PABLO}`, 44× `{APODO}`, 42× `{PABLO_EX}`** render as raw braces. `resolveTokens` is correctly wired at **66 call-sites across all 6 games** (split 11×, bracket 15×, survive 9×, quixort 13×, tee_ko 7×, fibbage 11×) — so the fix is **pure content**, no code bug. It runs *after* `bankFor`, so token changes need **no DuckDB re-seed**.
- **Real Pablo content exists** (`content/quixort_pablo_real.md` — 4 ranked lists) but is **not merged** into quixort.json's 9 `FILL_FROM_PARTNER` keys. Crew/place facts known from project memory.
- **Mechanics:** 5 of 6 games match the real Jackbox game exactly (Fibbage/Split/Survive/Bracketeering/Tee K.O.). **Quixort deliberately diverges** (drag-to-reorder vs real PP9 falling-block) — a LOCKED decision (locked-decisions.md:17); do **not** rebuild, just never label it authentic Quixort.
- **Tutorials:** only 4 of 6 have steps (server/tutorials.js); **Bracketeering + Tee K.O. fall back to the generic card**. Split's tutorial omits the "author fills the blank live" beat (53× `{{BLANK}}`).
- **Countdown:** NOT missing. Every input phase in all 6 games already has `seconds` + a server deadline (`state.*Deadline`) + a close-early short-circuit (`count>=total` inside `onIntent`, before the timer). The contract sent today is **`seconds`-only** (integer recomputed at projection). The 6 per-game **countdown drawers already exist** in `src/tv/core/Countdown.js` (DRAWERS.*, lines 83-275) — but **only 3 scenes instantiate one** (Bracket, TeeKo, Tutorial). **Fibbage, Split, Quixort, Survive show NO countdown.** Only TutorialScene calls `setRemaining(seconds)`. **No scene has an early-close visual beat.**
- **Disconnect gaps (phase can hang past timer):** survive `twist` + `answer`, tee_ko `draw`/`slogan`/`build` lack the `onPlayerLeave` re-check the vote phases have. **tee_ko `build` + a bot with an empty hand** → BotDriver `_decide` returns null (BotDriver.js:122-124) → never submits → waits the full `build_seconds`.
- **Fonts:** already per-game **data** in src/shared/theme.js (`T.display`/`T.body`), but scenes **hard-code** the string (FibbageScene.js:21 `"Shrikhand"`, etc.) instead of reading `T.display`. ui.heading() returns a Container with `_main`/`_shadow` Text children (setting `.text` on the container is a dead prop — JoinLobbyScene.js:441-446 documents the safe pattern). `fitHeading` measures container width → a wider/narrower font perturbs shrink iterations.
- **E2E:** only `test/fibbage_e2e.mjs` exists (TV + 3 phones over real sockets, full round, non-destructive `inbox` + `until(t,pred,timeout)` poller). The other 5 games have **no socket harness**. TV renderer is `preference:"webgl"` (src/tv/core/App.js:10) → `canvas.toDataURL()` returns black; must use page-level screenshots. Visual probe seam: `window.__despedida = {app, net, sm}`; `sm.current.key` = live scene id.

### User decisions (locked — plan around these)
- **Tokens:** author funny, readable Spanish placeholders now (real values where known) + clearly mark each for the user to swap later. Zero literal `{tokens}` on screen.
- **Fonts:** change ONLY the 3 weak fits — Fibbage→Caprasimo, Split→Oswald, Survive→Rubik Mono One. Keep Bungee/Anton/Bangers (already distinct + on-vibe).
- **Visual sign-off:** per game, capture the 3 key screenshots + describe them; user approves. (No Playwright baseline-diff infra now.)
- **Deadline contract (resolved from Conflict 1):** send `{seconds, deadlineTs}`; the TV computes `offset = deadlineTs − clientReceiptNow` ONCE per phase and renders skew-proof. (Survives reconnect; consensus from Expert 2 research.)
- **Font E2E assertion (Conflict 4):** Expert 3 exposes the per-game font name on `window.__despedida`; the E2E asserts the right font was requested + the screenshot confirms it rendered.

---

## Phases (vertical slices; one game's E2E at a time per the user)

### Phase 1 — Content: `token_values.json` + Quixort real-content merge + token hygiene
- **Changes:** CREATE `content/token_values.json` (the ~44-key map: real crew/place/quixort-derived values + marked `[PLACEHOLDER: …]` readable-Spanish strings). MERGE `quixort_pablo_real.md` → quixort.json (the 4 lists' `correct_order` + real item strings, flipping 9 `FILL_FROM_PARTNER`). Confirm `{ASÍ}`/`{X}` are schema-doc-only (grep live strings) + define-or-strip in TOKENS.md. **Re-seed DuckDB** ONLY for the quixort.json change (`node scripts/seed-banks.mjs`); token_values needs no re-seed.
- **Why first:** every other phase's screenshots + E2E will show this content; doing it first means all later visual checks see real text, not `{braces}`.
- **Metric impact:** literal-`{token}`-on-screen count 408 → 0. Quixort real-content keys 0/9 → 9/9 resolved.
- **Risk:** low (content only; resolver already wired + parity-gated). Primary risk: a placeholder accidentally names a real third party → mitigate by keeping placeholders behavior-focused (Expert 1 trap).
- **Driver:** Expert 1. **Diff:** ~1 new file (~50 lines) + quixort.json edits (~40 lines). No code.

### Phase 2 — Countdown contract + close-early + disconnect-gap fixes (server)
- **Changes:** add `ctx.deadlinePayload(deadlineMs)` → `{seconds, deadlineTs}` in server/context.js; have all 6 games emit it on every input phase (replace the bare `seconds:` projection). Add `ctx.expectedSubmitters()` + `ctx.maybeAdvanceWhen(have, expected, fn)` and route the open-coded `count>=total` checks through it (logic identical, auditable in one place). Add `onPlayerLeave` re-checks for survive `twist`(+`answer`) and tee_ko `draw`/`slogan`/`build`. Keep every `ctx.after` hard timer as the inviolable backstop.
- **Why second:** the TV widget (Phase 3) consumes this contract; ship the data before the rendering.
- **Metric impact:** input phases sending `deadlineTs` 0/13 → 13/13. Disconnect-hang phases 5 → 0. tee_ko build-hang (empty-hand bot) eliminated.
- **Risk:** medium (touches all 6 game modules + the 878 tests). Primary risk: changing a `*_seconds` **config value** breaks tee_ko's 3 exact-value assertions (tee_ko.test.mjs:57-59) — so do NOT retune durations, only add `deadlineTs`. The payload `seconds` field is not asserted by any test (Expert 2 verified).
- **Driver:** Expert 2. **Diff:** ~150-200 lines across context.js + 6 modules (mostly the projection swap + 5 re-checks).

### Phase 3 — TV: wire countdown into 4 scenes + `collapse()` early-close + skew-proof sync + 3 fonts
- **Changes:** instantiate `makeCountdown(gid, …)` in FibbageScene/SplitScene/QuixortScene/SurviveScene timed states (their drawers already exist); position per game; call `setRemaining` on every timed `onTV` (consume `deadlineTs` for skew-proof interpolation); pump `this._cd.update(dt)`; null on exit. Add `Countdown.collapse()` (Tweens-driven snap-to-zero + flash) + `if (count===total) this._cd.collapse()` in all 6 scenes. Refactor the 3 weak-fit scenes (Fibbage/Split/Survive) from hard-coded font strings to `font: T.display`; set theme `display:` to Caprasimo/Oswald/Rubik Mono One; add the 3 woff2 (latin+latin-ext) + `@font-face` pairs + `FONT_FAMILIES` entries so `loadFonts()` blocks on them. Expose the per-game font name on `window.__despedida` (for the E2E). Re-tune `maxW`/`minSize` on the 3 swapped scenes (Oswald condensed / Caprasimo+Rubik wide).
- **Why third:** needs Phase 2's `deadlineTs`; the visual polish + fonts land here so Phase 4 screenshots the final look.
- **Metric impact:** game scenes showing a countdown 2/6 → 6/6. Scenes with server-synced countdown (`setRemaining`) 1 → 6. Early-close visual beat 0 → 6. Themed-font games 3 → 6 (the 3 already-good + 3 new).
- **Risk:** medium-high (Pixi font-preload trap + `fitHeading` overflow on long Spanish titles + the `_main`/`_shadow` dead-prop + no-rAF rule). Primary risk: a font not in `FONT_FAMILIES`/`fonts.css` → Pixi caches fallback metrics → themed font never appears.
- **Driver:** Expert 3. **Diff:** ~250-300 lines (4 scene wirings + collapse + 3 font swaps + fonts.css/FONT_FAMILIES). Flag for careful review.

### Phase 4 — Per-game E2E (socket full-round + visual gate), ONE GAME AT A TIME
- **Changes:** for EACH game in order (fibbage already has one — extend it for `deadlineTs`/collapse; then split_the_room, quixort, survive_the_internet, bracketeering, tee_ko): a `test/<game>_e2e.mjs` cloning fibbage_e2e's `client()/until/inbox`, driving TV + 3 scripted phones through that game's phases (per the assertion table below), asserting each phase's proving `S2C` message, the **close-early** (stamp `t0` at prompt receipt, `Promise.all` the 3 submits, assert next phase arrives in `< seconds/2`), and a scoreboard with non-empty `rows`. Then the **Chrome/preview visual recipe**: `preview_start` built TV + server, drive intro→game(countdown visible)→scoreboard, before each shot `await window.__despedida && document.fonts.ready`, `preview_screenshot` (NOT canvas extract), detect failure 3 ways (console errors empty + `sm.current.key` probe + non-uniform screenshot), assert the resolved tokens (no literal `{` in the `S2C.TV` payload text) + the per-game font (via the `__despedida` hook) + the countdown widget present. Capture the 3 frames, describe to the user, get visual OK. A unique `PORT` + `DESPEDIDA_DB_PATH` per game (dodge the DuckDB lock + stale room).
- **Why last:** validates Phases 1-3 together, per game, exactly as the user asked ("uno a uno… que se vean perfectos").
- **Metric impact:** games with a socket full-round E2E 1/6 → 6/6. Games with a human-approved visual pass 0/6 → 6/6.
- **Risk:** medium (flaky timing; WebGL-black trap; tee_ko shirt/survive-card visual fidelity needs a human eye — that's the visual gate). Primary risk: a slow harness lets the deadline fire first → false-pass on close-early → mitigate with `t0`-at-receipt + `Promise.all` + assert against `seconds/2`.
- **Driver:** Expert 4. **Diff:** 5 new `_e2e.mjs` (~120-180 lines each) + a serial runner. Each game is its own atomic sub-step.

#### Per-game phase → assertion table (Expert 4)
| Game | Phases | C2S to advance | Per-phase proof (S2C) | Scoreboard proof |
|---|---|---|---|---|
| fibbage | write→vote→reveal | `submit_lie{text}`; `vote{choiceId}` | `PROMPT screen:text_entry`; `PROMPT screen:vote` (own lie disabled); `TV state:reveal reveals[]` | `TV scene:scoreboard rows[]` after 3 Qs |
| split_the_room | fill(1 author)→vote(SÍ/NO)→reveal | `submit_fill{text}`; `vote{choice:si\|no}` | author `text_entry submit_fill`, others `wait`; `vote_binary`; `TV state:reveal siPct/superSplit` | `toScoreboard` rows |
| quixort | sort(practice+3 scored)→reveal | `quixort/reorder{order[]}` | `PROMPT quixort/reorder blocks[],practice`; `TV state:reveal correctOrder[],perScore[]` | scored perScore[].points>0; scene:scoreboard |
| survive_the_internet | answer→twist→vote→reveal | `submit_answer`; `submit_caption`; `vote{choiceId}` | `submit_answer`; `submit_caption originalAnswer,template`; `vote` (own twist disabled); `TV reveal bestBurn` | items[].scores; scene:scoreboard |
| bracketeering | answer→[bet→match_reveal]×→bracket→champion | `submit_text`; `bracket/bet{matchId,pick,coins}` | `text_entry`; `TV state:bracket rounds[]`; `bracket/bet coins,minBet`; `TV match_reveal winnerSide`; `state:champion` | coins fold to score; scene:scoreboard |
| tee_ko | draw×2→slogan×2→build→gauntlet×→champion | `teeko/draw_done{png}`×2; `submit_text`×2; `teeko/build{artId,sloganId}`; `vote{A\|B}` | `teeko/draw`; `teeko/slogan`; `teeko/build arts[],slogans[]`; `TV gauntlet shirtA/shirtB`; `state:champion shirt` | +duel_win_points; scene:scoreboard finale:true |

---

## Math sanity check
- **Literal tokens 408→0:** 322 `{PABLO}` + 44 `{APODO}` + 42 `{PABLO_EX}` = 408 known literal renders (Expert 1 grep). Each resolves iff its key ∈ token_values.json. With all ~44 distinct tokens mapped (real or placeholder, all non-empty), `resolveTokens` (content.js:101 `v != null && v !== ""`) replaces every one → 0 literal. ✓
- **deadlineTs 0/13→13/13:** input phases = fibbage(2)+split(2)+quixort(1)+survive(3)+bracket(2)+tee_ko(3) = 13 (Expert 2 matrix). Each gains `{seconds, deadlineTs}` via the shared helper. ✓
- **Countdown scenes 2/6→6/6:** Bracket+TeeKo show one today; +Fibbage/Split/Quixort/Survive = 6. (Tutorial is separate.) ✓
- **Close-early `< seconds/2`:** smallest window is vote_seconds≈25s → assert next phase in <12.5s. 3 instant `Promise.all` submits arrive in <1s; close-early fires immediately (count>=total in onIntent). Margin ≈ 11.5s. ✓
- **E2E harnesses 1→6:** fibbage exists; +5 new = 6. ✓

## Threat model (lightweight)
Touches: content (player-facing text), no auth/secrets/payments/new-deps. The only input surface added is the E2E harness (test-only, localhost). 
- **Spoofing:** N/A (no new identity surface; E2E uses the existing JOIN flow). 
- **Tampering/injection:** `token_values.json` is author-controlled static JSON, parsed once at boot; `resolveTokens` does string replace, no eval. Covered by: the existing parity test + a new test asserting no literal `{TOKEN}` survives resolution on a sample.
- **Info-disclosure:** placeholders must not name real third parties → covered by Expert 1's behavior-focused-placeholder rule + a content review in Phase 1 PO acceptance.
- **Privilege-elevation:** N/A.
No new dependency (the 3 fonts are static woff2 assets, not npm packages). DuckDB dep already shipped + reviewed.

## Operational readiness
- **Phase 1:** signal = boot log + a `/tv` screenshot shows no `{braces}`. Lever = `token_values.json` is hand-editable live (no rebuild; resolver reads at boot — restart server to pick up). Rollback = delete the file (reverts to literal placeholders, i.e. today). Runbook: "edit token_values.json → restart server."
- **Phase 2:** signal = the 878 tests green + an E2E asserting `deadlineTs` present. Lever = additive (old `seconds` retained). Rollback = revert the context.js helper (games fall back to `seconds`). 
- **Phase 3:** signal = cold-load `/tv` shows the themed font on frame 1 + a depleting countdown in all 6 games. Lever = each font swap is one `theme.js` line. Rollback = revert `display:` to the old font + drop the woff2. 
- **Phase 4:** signal = 6 green `_e2e.mjs` + 6 approved visual passes. Lever/rollback = tests are additive (no production code).

## Test-first scaffold (write before the production code of each phase)
- **P1:** unit — resolveTokens leaves `{{BLANK}}` intact (3 cases); a sample bank string with `{PABLO}` resolves to "Pablo"; an unmapped token stays literal (so we catch gaps). integration — load token_values.json + bankFor(quixort) → no `FILL_FROM_PARTNER` placeholder remains in the 4 merged lists. misuse — a token_values value containing `{ANOTHER_TOKEN}` does NOT recursively re-expand (assert single-pass).
- **P2:** unit — `deadlinePayload(now+25000)` → `{seconds:25, deadlineTs:≈now+25000}` (3 cases incl. past-deadline→seconds:0); `expectedSubmitters` excludes a disconnected player + the author (split). integration — a survive `twist` phase with one twister disconnected advances on the remaining count (not after 50s). misuse — all players disconnect mid-phase → the hard `ctx.after` timer still advances the phase (no infinite hang).
- **P3:** unit — `collapse()` drives the widget to 0 via Tweens + is killed on exit (no live tween after `Scene.exit()`); `T.display` for fibbage === "Caprasimo". integration — `loadFonts()` resolves with the 3 new families in `document.fonts`. misuse — a heading whose dynamic text is set on the Container (not `_main`/`_shadow`) is caught (assert the helper updates children).
- **P4:** per game — the full-round harness (the assertion table) + the close-early timing assertion + the 3-way render-failure detection. misuse — a phone that never submits → the phase still advances on the server timer (the harness asserts the timer path, not just close-early).

## Open questions
1. **The 44 placeholder values' exact wording** — I'll author readable, on-tone Spanish (Gijón/roast voice) and mark each; the user refines later. Not a blocker.
2. **Does `preview_start` need a launch config?** No `.claude/launch.json` exists; the runner does `npm run build` then `node server/index.js` + opens `/tv`. Confirm during P4.
3. **Optional font upgrades** (Sixtyfour/Big Shoulders/Bagel) — deferred; the user chose 3-only.

## Team Roster (phases-execution consumes this)
**Advisory — binding requirements:**
- **Jackbox designer & content author** (Expert 1): token_values.json must map every distinct token (real or non-empty placeholder); merge quixort_pablo_real into the 9 keys; add Bracketeering+TeeKo tutorials + the Split "author fills blank" beat; NEVER label Quixort authentic; placeholders behavior-focused (no real third parties). 
**Technical:**
- **Server game-logic & countdown engineer** (Expert 2): owns server/context.js + server/games/*.js timer/close-early. Mandate: `deadlinePayload` `{seconds, deadlineTs}` on all 13 input phases; shared `expectedSubmitters`/`maybeAdvanceWhen`; 5 disconnect re-checks; keep hard timers; do NOT retune `*_seconds` values (breaks 3 tee_ko tests). Does-not-touch: TV rendering, content, fonts. Depends-on: P1 (content present for E2E).
- **PixiJS TV & type designer** (Expert 3): owns src/tv/scenes/{Fibbage,Split,Quixort,Survive}Scene.js + Countdown.js + fonts.css + theme.js + fonts.js. Mandate: wire countdown into 4 scenes (skew-proof via deadlineTs); `collapse()` early-close in 6; swap 3 fonts via T.display + preload; expose font name on `__despedida`; re-tune fitHeading. Respect `_main`/`_shadow` + no-rAF. Does-not-touch: server logic, content, the E2E harness. Depends-on: P2 (deadlineTs contract).
- **Party-game E2E/test engineer** (Expert 4): owns test/*_e2e.mjs + the serial runner + the visual recipe. Mandate: 5 new harnesses + extend fibbage; per-game assertion table; close-early timing assert; 3-way render-failure detection; page-screenshot (not canvas extract); per-game PORT+DESPEDIDA_DB_PATH. Does-not-touch: game logic, TV widgets, content. Depends-on: P1+P2+P3 (validates all).

## Ready-to-start step
Begin **Phase 1**: author `content/token_values.json` (real crew/place/quixort values + marked Spanish placeholders for the 44 Pablo-specific tokens) and merge `quixort_pablo_real.md` into quixort.json's 9 `FILL_FROM_PARTNER` keys, then re-seed DuckDB + run the 878 tests + parity gate.

---
---

# v2 — HARDENED (deltas on v1 after 5 expert cross-checks + fresh-eyes synthesis)

> All 4 lane-experts verified their claims against live code; a fresh-eyes verifier checked the synthesis. Every correction below cites its source. **One scope-changing finding (live real-names content) is escalated to the user as the v2 greenlight — see the end.**

## What v1 got wrong

1. **v1 said the Quixort merge was undone ("real content not merged… MERGE quixort_pablo_real.md → 9 FILL_FROM_PARTNER keys", lines 11/31/33).** CORRECTION (Expert 1 cross-check + direct verification): the 4 real lists from `quixort_pablo_real.md` are **already merged** into quixort.json as `qx_real_vida/ligues/momentos/atributos` (`correct_order` filled, `FILL_FROM_PARTNER:false`). There ARE still **9** `FILL_FROM_PARTNER:true` lists (qx_01,02,03,06,12,13,14,15,16 — verified via python) — but they are **token-driven** (e.g. qx_01 = "LAS EX DE {PABLO}, POR LO QUE DURARON", item0=`{PABLO_EX}`), so they **resolve automatically the instant `token_values.json` exists**. → **No manual list-authoring, no quixort.json edit, NO quixort re-seed.** Phase 1's quixort task collapses to "author the tokens; the 9 FFP lists fall out for free."
2. **v1 said "~44 distinct tokens" (line 71).** CORRECTION (Expert 1): exactly **45** distinct real tokens (TOKENS.md defines 45, zero defined-but-unused, **zero render orphans**). The 3 "used-but-undefined" tokens `{ASÍ}`/`{X}`/`{TOKEN}` are **doc-only** — they appear ONLY in `_schema` field descriptions (quixort.json:9,19), never in a rendered `title`/`prompt`/`label`/`text` field. → The v1 "confirm + define-or-strip `{ASÍ}`/`{X}`" task (line 31) is **unnecessary** (inert); drop it. `token_values.json` with all **45** keys non-empty genuinely drives literal renders to **0**.
3. **v1's countdown wiring said "call `setRemaining` … consume `deadlineTs`" (line 45).** CORRECTION (Expert 3): `Countdown.js:47` `setRemaining(t)` takes **seconds**, not a timestamp — passing a ~1.7e12 epoch-ms value clamps to `_total` and reads "full forever" → a **silent no-op**. A **NEW method `c.setDeadline(deadlineTs)`** is required (derives `(deadlineTs - Date.now())/1000` then calls `setRemaining`). The literal key **`deadlineTs`** must be pinned as a shared P2↔P3 contract constant so the two phases can't drift.
4. **v1 missed that input phases = 14, not 13 (lines 33/72).** CORRECTION (Expert 2): tee_ko **gauntlet vote** (tee_ko.js:862, deadline :528, close-early :866) is a 4th tee_ko input phase. Metric → **0/14 → 14/14**. (Phase-3's "all 6 scenes" collapse wording already covers the TV side.)
5. **v1 had NO phase for the 2 missing tutorials (fresh-eyes caught this).** Expert 1 flagged "Bracketeering + Tee K.O. fall back to generic; Split omits the author-fills-blank beat" — v1 named it in Current State + the Roster but **no phase built it**. → **New Phase 1.5** (below).
6. **v1's threat model guarded the WRONG direction (line 81).** It guarded *placeholders* naming third parties, but Expert 1 + direct grep prove **real names already render in shipped content**: `qx_real_ligues` shows Claudia ×3, "La vietnamita", Lorena, "Amigas de su hermana"; `qx_real_vida` has a "pederasta" line. → A **consent gate** (not a placeholder rule) is required — escalated to the user.

## Numbers the cross-check corrected
- Distinct tokens: **~44 → 45** (all real, zero orphans) → Phase 1 maps 45 keys.
- Input phases needing `deadlineTs`: **13 → 14** (added tee_ko gauntlet vote) → Phase 2 metric 0/14→14/14.
- Quixort FFP lists: confirmed **9** still `FILL_FROM_PARTNER:true` BUT token-driven → resolve via tokens, not manual merge → Phase 1 quixort effort ≈ 0 beyond the token file; **no quixort re-seed**.
- List lengths: **mixed 4/5/9** (10×4-item, 10×9-item, 7×5-item, verified) → no test/harness may assume 9-item lists.
- `setRemaining` semantics: **seconds, not ms** → Phase 3 needs `setDeadline(ts)`.

## Real failure modes the cross-check found → how v2 addresses each
- **Mode 1 — `setDeadline` no-op (Expert 3):** feeding `deadlineTs` to `setRemaining` reads "full forever." → Phase 3 adds `Countdown.setDeadline(ts)`; P3 unit test asserts `setDeadline(now+25000)` yields `_remaining≈25`, and asserts feeding a raw epoch to `setRemaining` does NOT (guard against regression).
- **Mode 2 — singleton-Room score/coin leak across serial E2E (Expert 4):** game `_state` resets in `init()`/`teardown()`, but the **Room** keeps scores/coins/charactersLocked by design → a reused server would carry game-1 score into game-2's scoreboard, false-passing a `points>0` assert. → Phase 4 runner uses a **fresh server per game** (unique PORT + DESPEDIDA_DB_PATH) — now load-bearing for correctness, not just DB-lock avoidance; documented as such.
- **Mode 3 — survive `twist` + tee_ko `draw/slogan/build` hang past timer (Expert 2):** `onPlayerLeave` re-checks only `vote` (survive:800) / `gauntlet` (tee_ko:922). A disconnected twister waits the full 50s. → Phase 2 adds the 5 `onPlayerLeave` re-checks; P2 integration test: a survive twist with one twister disconnected advances on remaining count, not after 50s.
- **Mode 4 — Rubik Mono One clips "SOBREVIVE A COUSO" (Expert 3):** the 3 swapped scenes use **fixed-size** titles (not `fitHeading`), so a wider font **clips silently** instead of shrinking. → Phase 3 converts the swapped scenes' titles to `fitHeading` (or per-title re-tuned size); P4 screenshots the accented long strings ("SOBREVIVE A COUSO", "¡SUPER SPLIT!", "HUMILLACIÓN") to confirm no clipping / no `.notdef` boxes.

## Missing edge cases now covered
- **tee_ko build in the E2E is deterministic** (Expert 4): `BUILD_SHIRT` falls back to `hand.arts[0]/slogans[0]` on a stale id (tee_ko.js:809-813) → the harness scripts a real build, no bot-null dependency. (The real-play bot hang is separately fixed in Phase 2.) Covered by the tee_ko harness build-phase assertion.
- **Mixed list lengths** → the quixort harness reads each list's actual length, never assumes 9.
- **Variable-font axis (Oswald):** Expert 3 confirmed Google serves a **static** latin-ext instance of Oswald (Caprasimo + Rubik Mono One are single-weight) → bundle the static woff2; no variation-settings needed. Noted so the implementer doesn't ship a variable file Pixi renders at default axis.

## What the cross-check confirmed was right
- The `{PABLO}`/`{APODO}`/`{PABLO_EX}` counts (322/44/42) + "pure content, no code bug" (resolver wired at 66 sites, runs after bankFor, no token re-seed) — Expert 1 ✅.
- The entire **per-game E2E assertion table is byte-accurate** against live action strings (submit_fill, quixort/reorder, teeko/build, bracket/bet, teeko/draw_done) — Expert 4 ✅.
- `deadlinePayload`/`expectedSubmitters`/`maybeAdvanceWhen` in context.js is the right seam; keeping every `ctx.after` hard timer as the inviolable backstop — Expert 2 ✅.
- 3 fonts OFL + latin-ext (cover ñ/á/¡/¿); the fonts.css + FONT_FAMILIES preload path; the `_main`/`_shadow` dead-prop + no-rAF rules — Expert 3 ✅.
- Single-pass resolution confirmed (content.js:94-105): a value with a nested `{TOKEN}` stays literal → **all 45 placeholder values authored as fully-literal strings (no nested braces)** — Expert 1 ✅.
- No tests assert payload `seconds`; only 3 tee_ko config-constant checks (tee_ko.test.mjs:57-59) → adding `deadlineTs` breaks zero tests; do NOT retune `*_seconds` — Expert 2 ✅.

## Corrected sequencing
| # | Phase | Why this slot | Risk | Depends on |
|---|---|---|---|---|
| **P1** | Content: `token_values.json` (45 keys) + consent review + token hygiene | Real text must exist before any visual check | low | — |
| **P1.5** | Tutorials: add Bracketeering + Tee K.O. steps + Split author-fills-blank beat (tutorials.js) | Small, content-adjacent; before E2E so the tutorial phase is validated | low | — |
| **P2** | Countdown contract (`{seconds, deadlineTs}` ×14) + close-early helper + 5 disconnect re-checks | TV consumes the contract; **independent of P1** (can run concurrent) | medium | — |
| **P3** | TV: wire countdown into 4 scenes + `setDeadline(ts)` + `collapse()` + 3 fonts via T.display + fitHeading | Needs P2's `deadlineTs` field name | med-high | P2 |
| **P4** | Per-game E2E (socket + visual), ONE GAME AT A TIME | Validates P1+P1.5+P2+P3 together | medium | P1, P1.5, P2, P3 |

Note: **P1, P1.5, P2 are mutually independent** (P2 touches only timing/context.js + game modules; P1/P1.5 touch only content/tutorials). They may run concurrently. P3 depends on P2; P4 depends on all. The user wants P4 one-game-at-a-time.

## Corrected math
- **Literal tokens 408 → 0:** still holds, now evidence-backed — 45 distinct tokens, zero orphans, all mapped non-empty → `resolveTokens` (content.js:101) replaces every one. The 408 is the count of the 3 highest-frequency tokens; the true total literal renders is higher but ALL go to 0 because every one of the 45 distinct keys is filled. ✓
- **deadlineTs 0/14 → 14/14** (corrected count). ✓
- **Countdown scenes 2/6 → 6/6**; server-synced (setDeadline) 1 → 6; early-close beat 0 → 6. ✓
- **Tutorials 4/6 → 6/6** (P1.5). ✓
- **E2E harnesses 1 → 6.** ✓

## Corrected KPIs & gates (deltas)
- P1 metric: drop "Quixort keys 0/9→9/9" → replace with "**all 45 tokens resolve to non-literal text; the 9 token-driven quixort FFP lists render real names** (verified by a no-literal-`{` assertion on a sample of all 6 banks post-resolution)."
- P1 NEW gate: **third-party-name consent** — the live `qx_real_ligues`/`qx_real_vida` names (Claudia/Lorena/Lu/"la vietnamita"/"amigas de su hermana"/"pederasta") are explicitly user-approved-for-display before P1 closes (see escalation).
- P1.5 metric: tutorials present for all 6 games (TUTORIALS has FIBBAGE/SPLIT/QUIXORT/SURVIVE/**BRACKET**/**TEEKO**); no game hits TUTORIAL_FALLBACK.
- P3 gate: a cold `/tv` load shows the themed font on frame 1 in all 3 swapped games AND no title clips (screenshot the long accented strings).
- P4 gate: per game — green `_e2e.mjs` (full round + close-early `< seconds/2`) + a **fresh server (unique PORT+DB_PATH)** + 3 human-approved screenshots.

## Updated test-first scaffold (deltas)
- **P1:** + assert no rendered field contains `{ASÍ}`/`{X}`/`{TOKEN}` is **unnecessary** (doc-only) — instead assert post-resolution no literal single-brace `{TOKEN}` survives on a sample from all 6 banks; + assert the 9 token-driven quixort lists resolve (mixed lengths OK); misuse — a 45-token file where one value embeds `{CIUDAD}` → that inner token stays literal (single-pass).
- **P1.5:** unit — `tutorialFor(BRACKET)` and `tutorialFor(TEEKO)` return non-fallback steps; integration — the tutorial phase for bracket/tee_ko emits the new steps over the wire.
- **P2:** unchanged + add tee_ko **gauntlet vote** to the `deadlinePayload` coverage test (14th phase).
- **P3:** + `setDeadline(now+25000)` → `_remaining≈25` (and a raw-epoch-to-setRemaining guard); + `fitHeading` on "SOBREVIVE A COUSO" with Rubik Mono One stays within maxW.
- **P4:** unchanged (table byte-accurate) + the fresh-server-per-game isolation is asserted (server log must NOT print the JSON-degradation path; scoreboard `rows` reflect only that game).

## Updated Team Roster
Unchanged membership + mandates, with these deltas: Expert 1 also owns **P1.5 tutorials** (advisory → the steps text) — actual tutorials.js edit is a small technical task; Expert 2 owns it as code. Expert 3's mandate adds **`setDeadline(ts)`** + **pin `deadlineTs` constant** + **convert 3 fixed-size titles to fitHeading**. Expert 4's runner note: fresh-server-per-game is **load-bearing for score-leak**, not just lock avoidance.

## Ready-to-start step
Begin **P1**: author `content/token_values.json` (45 keys — real crew/place/quixort-derived values + marked readable-Spanish placeholders, all fully-literal no-nested-braces) — and run the consent review on the already-live real names. P1.5 + P2 can start in parallel.
