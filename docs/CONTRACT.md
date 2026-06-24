# CONTRACT — the single source of truth for the PixiJS build

> This resolves the 6 blocking issues from the round-1 adversarial review
> (`docs/REVIEW_ROUND1.json`). Everything below is LOCKED. The implementation and
> all game modules build against THIS, not the legacy Godot docs.

## ⚠️ Godot docs are SUPERSEDED
`content/plan/EXPERIENCE_PLAN_v2.md`, `JUICE_AND_ANIMATION_SPEC.md`, and
`TECHNICAL_BUILD_PLAN.md` describe the abandoned **Godot** build. They remain valuable
for **design/feel/run-of-show/scoring intent and the named juice CONSTANTS only**.
Ignore every Godot API name, the GDScript interfaces, the 7777 port, the Python static
server, the `{type:...}` flat message dialect, and the 15s/45s heartbeat. The PixiJS
stack is defined by `src/shared/protocol.js`, `docs/specs/TV_ENGINE_SPEC.md`, and
`docs/specs/SERVER_PHONE_SPEC.md`.

## 1. Wire protocol (Blocker #1 — RESOLVED)
- Envelope: `{t, d}` via `msg()`/`parse()`. Types are `c2s/*` and `s2c/*` only.
- ONE port: HTTP + WS on **8080**, WS path `/ws`.
- Gameplay NEVER invents a message type. It varies the enumerated vocabularies in
  `protocol.js`: `ACTION` (inside `C2S.INTENT`), `SCREEN` (inside `S2C.PROMPT`),
  `SCENE` (inside `S2C.TV`), `CUE` (inside `S2C.CUE`), `HOST` (inside `C2S.HOST`).
- Every game module emits PHASE/PROMPT/TV/CUE through the server context; the phone
  routes on `SCREEN`; the TV routes on `SCENE` + `data.state` for sub-phase.

## 2. Keepalive / reconnect (Blocker #2 — RESOLVED)
- `HEARTBEAT_MS = 4000`, `DISCONNECT_GRACE_MS = 30000`. (Godot 15/45 is dead.)
- Message names: `C2S.HEARTBEAT` / `S2C.HEARTBEAT_ACK` (no ping/pong).
- Reconnect AC: airplane-mode ≤30s → `C2S.RESUME{token}` → same slot, score intact.

## 3. Player limits (Blocker #3 — RESOLVED)
- **MIN 3 / MAX 8**, platform-wide. Scoreboard + `PLAYER_COLORS` sized for 8.
- Fibbage `min_players` fixed 2→3. Bracketeering capped 3→8 (the >8 / 16-slot path is
  REMOVED). Survive given `min_players: 3`.

## 4. Token semantics (Blocker #4 — RESOLVED)
The banks are the source of truth; the glossary was inverted and is now fixed:
- `{RAZON_AUSTRALIA}` = the **official cover story** Pablo tells publicly.
- `{RAZON_FALSA_AUS}` = the **real reason** the group knows he's fleeing.
- Joke reads: "he *says* {RAZON_AUSTRALIA}, we *know* {RAZON_FALSA_AUS}."
- Fixed in `TOKENS.md` and `PABLO_FACTS_CHECKLIST.md`.

## 5. Bracketeering seeding (Blocker #5 — RESOLVED)
- Bracket size = 8 (next power of 2 for 3–8 players). Real answers seeded first.
- For 5–7 players, Arn house fillers fill remaining seeds **interleaved on
  non-adjacent seeds** so two fillers never meet in round 1 (no filler-vs-filler match).
- 4 players → 4 fillers is allowed (Arn can win; the bank's `arn_wins` line is intended).

## 6. Survive Gene + min (Blocker #6 — RESOLVED)
- `min_players: 3`. Sattolo single-cycle needs n≥2; with 3 humans always safe.
- Gene never scores and never *causes* a payout: votes on Gene-authored content are
  **discarded** (no TWIST_VOTE/BEST_BURN to anyone); Gene-authored originals get **no
  AUTHOR_PITY**. Gene is routing-coverage decoration only.

## 7. Runtime tokens (review note #5)
- `{{PABLO_ANSWER_RUNTIME}}` (Survive voice lines) and host-filled `{{BLANK}}`
  (Bracketeering callbacks) are RUNTIME fills — the ContentLoader must NOT resolve them
  at load time. Only single-brace `{TOKEN}` resolve from the partner facts.

## 8. Callback-harvest host UI (review note #6 — SPECIFIED)
- Host flags a vote-winning line via `C2S.HOST{action:"flag_callback", text}`.
- Later, host injects a harvested line into a Bracketeering `{{BLANK}}` via
  `C2S.HOST{action:"pick_callback", text}`. The TV game-select / bracket scene exposes
  the flagged-line list to the host surface.

## 9. Cue vocabulary (review note #7 — RECONCILED)
- Canonical cue set = `protocol.js` `CUE`. Per-bank `_cue_vocab` strings are advisory;
  map `whoosh`→`whoosh_transition`, drop `mc_voice` (voice is the `CUE.VOICE` arg form).

## 10. Voice graceful-degrade (review note #8 — REQUIRED)
- Every voiced beat (Survive `vl_pablo_reads`, ceremony last word) MUST render an
  on-screen text card when the cloned OGG is absent/silent, so the beat never flatlines
  against `MAX_STATIC_SEC`. Voice OGGs are partner-pending; build degrades to text.
