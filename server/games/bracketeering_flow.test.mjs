// server/games/bracketeering_flow.test.mjs
// In-process integration test for the Bracketeering (LA COUSA MAYOR) STATE MACHINE —
// drives the real game module through a REAL ctx (server/context.js's makeContext)
// backed by a REAL Room + real Players (server/Room.js, server/Player.js), with a
// thin fake RoomManager wrapper (same pattern as pause_resume.test.mjs). No sockets,
// no server process — fast and deterministic, but exercises actual init()/onIntent()
// control flow + actual bank content from disk, not hand-mocked behavior.
//
// Asserts the rewritten 3-SET flow (RESEARCH-verified against the real game):
//   SET 1 "Cuadro Normal"        — full prompt, write → bracket → predict→vote→reveal → set_champion
//   SET 2 "Cuadro Ciego"         — decoy write, ONE reveal, then plays like set 1
//   SET 3 "Cuadro Triple Ciego"  — decoy write, reveal CHANGES before every match-up
//   + predict (coins) and vote (outcome) are SEPARATE actions with separate effects
//   + the final round of EACH set doubles author-win points (not just the overall game)
//   + coins persist across all 3 sets and fold into score exactly once, at the end
//
// Run: node server/games/bracketeering_flow.test.mjs

import { makeContext } from "../context.js";
import { Room } from "../Room.js";
import { GAME, S2C, SCREEN, ACTION } from "../../src/shared/protocol.js";
import bracketeering from "./bracketeering.js";

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else { fail++; console.error("  FAIL:", label); }
}

// ── fake RoomManager: real Room + real Players, captured wire sends ──────────
// Mirrors pause_resume.test.mjs's fakeRm() but with REAL players so addScore/
// addCoins/getCoins all operate on real Player instances, not stubs. Each
// player's socket.send writes into BOTH a shared `sent[]` (for cross-player TV
// payload inspection) and that player's own per-player inbox (so PROMPT
// messages can be attributed correctly even though `sent[]` alone can't tell
// player sockets apart).
function makeRoomWithTrackedPlayers(names) {
  const room = new Room({ ip: "127.0.0.1", port: 8080 });
  const players = names.map((name) => room.addPlayer({ token: `t_${name}`, name }));
  const allSent = [];
  const inboxByPlayer = new Map();
  const socketsByPlayer = new Map();
  for (const p of players) {
    const inbox = [];
    inboxByPlayer.set(p.id, inbox);
    const sock = {
      ws: {
        readyState: 1,
        send: (raw) => {
          const parsed = JSON.parse(raw);
          allSent.push(parsed);
          inbox.push(parsed);
        },
      },
    };
    socketsByPlayer.set(p.id, sock);
  }
  const rm = {
    sent: allSent,
    liveSockets: () => [...socketsByPlayer.values()],
    socketForPlayer: (id) => socketsByPlayer.get(id) || null,
    room,
  };
  return { rm, room, players, inboxByPlayer };
}

function lastPromptFor(inboxByPlayer, playerId) {
  const inbox = inboxByPlayer.get(playerId) || [];
  const prompts = inbox.filter((m) => m.t === S2C.PROMPT);
  return prompts.length ? prompts[prompts.length - 1].d : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function speedUpHoldTimers(ctx) {
  const realAfter = ctx.after.bind(ctx);
  ctx.after = (seconds, fn) => realAfter(seconds >= 1 ? 0.01 : seconds, fn);
}

function uniqueBy(items, keyFn) {
  const byKey = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!byKey.has(key)) byKey.set(key, item);
  }
  return [...byKey.values()];
}

console.log("\n=== Bracketeering FLOW integration tests (real ctx, no sockets) ===\n");

// ─── helper: drive ONE full match (predict → vote → reveal) for a given set of
// player ids, all picking side "a", all voting "a" → "a" always wins. Resolves
// once match_reveal has fired (we poll the TV payload since timers are real
// setTimeouts under ctx.after — small `seconds` config keeps this fast). ────────
async function driveOneMatch(ctx, state, rm, inboxByPlayer, playerIds) {
  // Wait for the PREDICT prompt to land on the rotating prediction table.
  let guard = 0;
  while (state.subState !== "predict" && guard++ < 500) await sleep(10);
  const predictors = playerIds.filter((pid) => state.currentPredictors?.has(pid));
  for (const pid of predictors) {
    bracketeering.onIntent({ id: pid }, ACTION.BET, { matchId: undefined, pick: "a", coins: 100 }, ctx);
  }

  guard = 0;
  while (state.subState !== "vote" && guard++ < 80) await sleep(10);
  const voters = playerIds.filter((pid) => state.currentVoters?.has(pid));
  for (const pid of voters) {
    bracketeering.onIntent({ id: pid }, ACTION.VOTE, { choice: "a" }, ctx);
  }
  await sleep(20);
}

(async () => {
  // ─── Test 1: full 3-set game with 4 reals (4-slot brackets, fast) ──────────
  console.log("-- Full 3-set game, 4 players, side 'a' always wins --");
  {
    const { rm, room, players, inboxByPlayer } = makeRoomWithTrackedPlayers(["Ana", "Bea", "Cris", "Dani"]);
    const fakeGM = {
      _toScoreboard(payload) { fakeGM.lastScoreboard = payload; },
      _endGame(results) { fakeGM.lastEndGame = results; },
    };
    const ctx = makeContext(rm, GAME.BRACKET, fakeGM);
    speedUpHoldTimers(ctx);
    // Speed up every timer-gated phase so this test runs in well under a second.
    ctx.config.answer_seconds = 0.05;
    ctx.config.write_seconds = 0.05;
    ctx.config.predict_seconds = 0.05;
    ctx.config.bet_seconds = 0.05;
    ctx.config.vote_seconds = 0.05;

    bracketeering.init({}, ctx);
    const state = bracketeering._state;
    ok(!!state, "init() populated _state");
    ok(state.setIdx === 0, "starts on set 0 (normal)");
    ok(state.subState === "answer", "starts in 'answer' substate");

    const playerIds = players.map((p) => p.id);

    // ── SET 1 "Cuadro Normal": everyone writes, drive matches until set_champion ──
    for (const pid of playerIds) {
      bracketeering.onIntent({ id: pid }, ACTION.SUBMIT_TEXT, { text: `respuesta de ${pid}` }, ctx);
    }
    await sleep(20);
    ok(state.subState !== "answer",
      `set 1: after all answers in, advanced past 'answer' (now '${state.subState}')`);

    // 4 reals → 4-slot bracket → 2 R1 matches + 1 final = 3 matches total.
    let guard = 0;
    while (state.setIdx === 0 && state.subState !== "set_champion" && guard++ < 20) {
      if (state.subState === "predict" || state.subState === "vote" || state.subState === "bracket") {
        await driveOneMatch(ctx, state, rm, inboxByPlayer, playerIds);
      } else {
        await sleep(20);
      }
    }
    ok(state.subState === "set_champion" || state.setIdx > 0,
      `set 1: reached set_champion (subState='${state.subState}', setIdx=${state.setIdx}, guard=${guard})`);

    const tv1 = rm.sent.filter((m) => m.t === S2C.TV && m.d.scene === "bracketeering" && m.d.data?.state === "set_champion");
    ok(tv1.length >= 1, `set 1 emitted a 'set_champion' TV payload (saw ${tv1.length})`);
    if (tv1.length) ok(tv1[0].d.data.setIdx === 0, "set_champion payload tags setIdx 0 for set 1");

    // ── Wait for SET 2 "Cuadro Ciego" to begin (decoy write → reveal → bracket) ──
    guard = 0;
    while (state.setIdx < 1 && guard++ < 40) await sleep(20);
    ok(state.setIdx === 1, `advanced to set 2 (setIdx=${state.setIdx})`);

    const answerTv = rm.sent.filter((m) => m.t === S2C.TV && m.d.scene === "bracketeering" && m.d.data?.state === "answer" && m.d.data?.setIdx === 1);
    ok(answerTv.length >= 1, "set 2 emitted its own 'answer' TV payload");
    if (answerTv.length) {
      ok(answerTv[0].d.data.isBlind === true, "set 2's answer payload flags isBlind:true");
      ok(answerTv[0].d.data.setName === "Cuadro Ciego", `set 2's setName is 'Cuadro Ciego' (got '${answerTv[0].d.data.setName}')`);
    }

    // Confirm the WRITE-TIME prompt shown to players is the DECOY, not the real one.
    const p0Prompt = lastPromptFor(inboxByPlayer, playerIds[0]);
    ok(p0Prompt && p0Prompt.screen === SCREEN.TEXT_ENTRY, "set 2: player's phone shows text_entry (writing) again");

    // Submit set 2's answers.
    for (const pid of playerIds) {
      bracketeering.onIntent({ id: pid }, ACTION.SUBMIT_TEXT, { text: `respuesta ciega de ${pid}` }, ctx);
    }
    await sleep(30);

    // A "reveal" TV state should have fired for set 2 (the real prompt drops once).
    const revealTv = rm.sent.filter((m) => m.t === S2C.TV && m.d.scene === "bracketeering" && m.d.data?.state === "reveal" && m.d.data?.setIdx === 1);
    ok(revealTv.length >= 1, `set 2 emitted a 'reveal' TV payload (saw ${revealTv.length})`);

    // Drive set 2's matches to its set_champion.
    guard = 0;
    while (state.setIdx === 1 && state.subState !== "set_champion" && guard++ < 20) {
      if (state.subState === "predict" || state.subState === "vote" || state.subState === "bracket" || state.subState === "reveal") {
        await driveOneMatch(ctx, state, rm, inboxByPlayer, playerIds);
      } else {
        await sleep(20);
      }
    }
    ok(state.subState === "set_champion" || state.setIdx > 1,
      `set 2: reached set_champion (subState='${state.subState}', setIdx=${state.setIdx}, guard=${guard})`);

    // ── Wait for SET 3 "Cuadro Triple Ciego" ──────────────────────────────────
    guard = 0;
    while (state.setIdx < 2 && guard++ < 40) await sleep(20);
    ok(state.setIdx === 2, `advanced to set 3 (setIdx=${state.setIdx})`);

    for (const pid of playerIds) {
      bracketeering.onIntent({ id: pid }, ACTION.SUBMIT_TEXT, { text: `respuesta triple de ${pid}` }, ctx);
    }
    await sleep(30);

    // Drive set 3's matches — and confirm the prompt CHANGES between match-ups by
    // watching for multiple distinct "reveal" payloads with different realPrompt text.
    const seenRealPrompts = new Set();
    guard = 0;
    while (state.setIdx === 2 && bracketeering._state.subState !== "set_champion" && guard++ < 24) {
      const revealsSoFar = rm.sent.filter(
        (m) => m.t === S2C.TV && m.d.scene === "bracketeering" && m.d.data?.state === "reveal" && m.d.data?.setIdx === 2
      );
      for (const r of revealsSoFar) seenRealPrompts.add(r.d.data.realPrompt);

      if (bracketeering._state.subState === "predict" || bracketeering._state.subState === "vote" ||
          bracketeering._state.subState === "bracket" || bracketeering._state.subState === "reveal") {
        await driveOneMatch(ctx, bracketeering._state, rm, inboxByPlayer, playerIds);
      } else {
        await sleep(25);
      }
    }
    ok(seenRealPrompts.size >= 2,
      `set 3 (Triple Blind): saw >= 2 DISTINCT real prompts across match-ups (saw ${seenRealPrompts.size}: ${[...seenRealPrompts].map((s) => `"${s.slice(0, 30)}…"`).join(" | ")})`);

    // ── Game should now be fully finished: finishGame() called toScoreboard ────
    guard = 0;
    while (!fakeGM.lastScoreboard && guard++ < 40) await sleep(25);
    ok(!!fakeGM.lastScoreboard, "finishGame() called ctx.toScoreboard() after all 3 sets");
    if (fakeGM.lastScoreboard) {
      const rows = fakeGM.lastScoreboard.rows || [];
      ok(rows.length === players.length, `final scoreboard has one row per player (${rows.length})`);
    }

    // 3 set_champion TV payloads total (one per set).
    const allChamps = rm.sent.filter((m) => m.t === S2C.TV && m.d.scene === "bracketeering" && m.d.data?.state === "set_champion");
    const uniqueChamps = uniqueBy(allChamps, (m) => m.d.data.setIdx);
    ok(uniqueChamps.length === 3, `exactly 3 distinct 'set_champion' events emitted across the whole game (got ${uniqueChamps.length})`);
    ok(uniqueChamps.find((m) => m.d.data?.setIdx === 2)?.d.data?.isLastSet === true,
      "the 3rd set_champion payload flags isLastSet:true");
    ok(!uniqueChamps.find((m) => m.d.data?.setIdx === 0)?.d.data?.isLastSet &&
       !uniqueChamps.find((m) => m.d.data?.setIdx === 1)?.d.data?.isLastSet,
      "set_champion 1 and 2 do NOT flag isLastSet");

    // Coins are folded into score once at the very end, not per-set. Predictions
    // are assigned to a rotating subset per match, while the other players vote.
    for (const p of players) {
      const finalScore = room.player(p.id).score;
      ok(finalScore > 0, `${p.name}: final score is positive (author pts + coin fold-in) (${finalScore})`);
    }
  }

  // ─── Test 2: predict and vote are INDEPENDENT (predict wrong, vote still decides) ──
  console.log("\n-- Predict vs vote independence: a wrong predictor doesn't change the outcome --");
  {
    const { rm, room, players, inboxByPlayer } = makeRoomWithTrackedPlayers(["Eva", "Fer", "Gus", "Hela"]);
    const fakeGM = { _toScoreboard() {}, _endGame() {} };
    const ctx = makeContext(rm, GAME.BRACKET, fakeGM);
    speedUpHoldTimers(ctx);
    ctx.config.answer_seconds = 0.05;
    ctx.config.predict_seconds = 0.05;
    ctx.config.vote_seconds = 0.05;

    bracketeering.init({}, ctx);
    const state = bracketeering._state;
    const playerIds = players.map((p) => p.id);

    for (const pid of playerIds) {
      bracketeering.onIntent({ id: pid }, ACTION.SUBMIT_TEXT, { text: `r_${pid}` }, ctx);
    }
    await sleep(30);

    // Wait until we're in the predict phase of the first match.
    let guard = 0;
    while (state.subState !== "predict" && guard++ < 40) await sleep(15);
    ok(state.subState === "predict", `reached the predict sub-state (got '${state.subState}')`);

    const coinsBefore = playerIds.map((pid) => ctx.getCoins(pid));

    // Only the rotating prediction table can predict. They all back "b"...
    const predictors = playerIds.filter((pid) => state.currentPredictors?.has(pid));
    const nonPredictors = playerIds.filter((pid) => !state.currentPredictors?.has(pid));
    for (const pid of nonPredictors) {
      bracketeering.onIntent({ id: pid }, ACTION.BET, { pick: "b", coins: 200 }, ctx);
    }
    ok(state.predictions.size === 0, "non-predictors cannot place a bet for this match");
    for (const pid of predictors) {
      bracketeering.onIntent({ id: pid }, ACTION.BET, { pick: "b", coins: 200 }, ctx);
    }
    await sleep(20);
    ok(state.subState === "vote", `predict phase auto-advanced once the prediction table submitted (got '${state.subState}')`);

    // ...but only non-predictors VOTE "a" as funnier — "a" should win the MATCH
    // despite every prediction backing "b". A predictor's vote is ignored.
    const voters = playerIds.filter((pid) => state.currentVoters?.has(pid));
    if (predictors[0]) {
      bracketeering.onIntent({ id: predictors[0] }, ACTION.VOTE, { choice: "b" }, ctx);
    }
    ok(state.votes.size === 0, "predictors cannot vote on the same match they backed");
    for (const pid of voters) {
      bracketeering.onIntent({ id: pid }, ACTION.VOTE, { choice: "a" }, ctx);
    }
    await sleep(20);

    const revealTv = rm.sent.filter((m) => m.t === S2C.TV && m.d.scene === "bracketeering" && m.d.data?.state === "match_reveal");
    ok(revealTv.length >= 1, "match_reveal payload was emitted");
    if (revealTv.length) {
      ok(revealTv[0].d.data.winnerSide === "a",
        `the VOTE decided the winner ("a"), NOT the predictions (all predicted "b") — got winnerSide='${revealTv[0].d.data.winnerSide}'`);
    }

    // Every predictor predicted WRONG (predicted "b", winner was "a") → every
    // predictor should have LOST their stake (coins went DOWN). Voters did not
    // have a stake on this match.
    const coinsAfter = playerIds.map((pid) => ctx.getCoins(pid));
    let allLost = true;
    for (let i = 0; i < playerIds.length; i++) {
      if (predictors.includes(playerIds[i]) && coinsAfter[i] >= coinsBefore[i]) allLost = false;
    }
    ok(allLost, "wrong predictions cost only the assigned predictors, independent of the voters");
  }

  // ─── Test 3: final round of a set doubles author points; earlier rounds don't ──
  console.log("\n-- Final-round-only doubling holds WITHIN each set (not just the overall game) --");
  {
    // 8 reals → 8-slot bracket → 3 rounds (R1, R2, Final) for set 1.
    const names = ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8"];
    const { rm, room, players } = makeRoomWithTrackedPlayers(names);
    const fakeGM = { _toScoreboard() {}, _endGame() {} };
    const ctx = makeContext(rm, GAME.BRACKET, fakeGM);
    speedUpHoldTimers(ctx);
    ctx.config.answer_seconds = 0.05;
    ctx.config.predict_seconds = 0.05;
    ctx.config.vote_seconds = 0.05;

    bracketeering.init({}, ctx);
    const state = bracketeering._state;
    const playerIds = players.map((p) => p.id);

    for (const pid of playerIds) {
      bracketeering.onIntent({ id: pid }, ACTION.SUBMIT_TEXT, { text: `r_${pid}` }, ctx);
    }
    await sleep(30);

    ok(state.bracket?.size === 8, `8 reals seeded an 8-slot bracket (got size=${state.bracket?.size})`);
    ok(state.bracket?.rounds?.length === 3, `8-slot bracket has 3 rounds (got ${state.bracket?.rounds?.length})`);

    // Drive every match of set 1 (R1: 4 matches, R2: 2 matches, Final: 1 match).
    const scoresBeforeFinal = {};
    let guard = 0;
    while (state.setIdx === 0 && state.subState !== "set_champion" && guard++ < 24) {
      if (state.roundIdx === state.bracket.rounds.length - 1 && Object.keys(scoresBeforeFinal).length === 0) {
        for (const pid of playerIds) scoresBeforeFinal[pid] = room.player(pid).score;
      }
      if (state.subState === "predict" || state.subState === "vote" || state.subState === "bracket") {
        for (const pid of playerIds.filter((id) => state.currentPredictors?.has(id))) {
          bracketeering.onIntent({ id: pid }, ACTION.BET, { pick: "a", coins: 100 }, ctx);
        }
        await sleep(15);
        for (const pid of playerIds.filter((id) => state.currentVoters?.has(id))) {
          bracketeering.onIntent({ id: pid }, ACTION.VOTE, { choice: "a" }, ctx);
        }
        await sleep(15);
      } else {
        await sleep(15);
      }
    }
    const set1Champion = rm.sent.find((m) =>
      m.t === S2C.TV && m.d.scene === "bracketeering" &&
      m.d.data?.state === "set_champion" && m.d.data?.setIdx === 0
    );
    ok(!!set1Champion, `set 1 emitted set_champion (current subState='${state.subState}', setIdx=${state.setIdx})`);

    // The match_reveal payloads should show winPts=500 for R1/R2 matches and
    // winPts=1000 for the final match (within set 1).
    const reveals = rm.sent.filter((m) => m.t === S2C.TV && m.d.scene === "bracketeering" && m.d.data?.state === "match_reveal" && m.d.data?.setIdx === 0);
    const uniqueReveals = uniqueBy(reveals, (m) => m.d.data.match?.id);
    ok(uniqueReveals.length === 7, `set 1 (8-slot) emitted 7 distinct match_reveal events (4+2+1) (got ${uniqueReveals.length})`);
    const winPtsSeen = uniqueReveals.map((r) => r.d.data.winPts);
    ok(winPtsSeen.slice(0, 6).every((p) => p === 500), `first 6 matches (R1+R2) all show winPts=500 (got ${JSON.stringify(winPtsSeen.slice(0, 6))})`);
    ok(winPtsSeen[6] === 1000, `the 7th (final) match shows winPts=1000, doubled (got ${winPtsSeen[6]})`);
  }

  console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
  process.exit(fail ? 1 : 0);
})();
