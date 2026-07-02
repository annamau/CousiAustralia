// Focused regression for LA COUSA MAYOR tied votes:
// a non-zero vote tie starts a team tap tie-breaker, players are assigned to the
// side they voted for, and the final winner is chosen by team tap totals.

import { makeContext } from "../context.js";
import { Room } from "../Room.js";
import { ACTION, GAME, S2C, SCREEN } from "../../src/shared/protocol.js";
import bracketeering from "./bracketeering.js";

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log("  PASS:", label); }
  else { fail++; console.error("  FAIL:", label); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(pred, timeoutMs = 900, stepMs = 10) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (pred()) return true;
    await sleep(stepMs);
  }
  return !!pred();
}

function makeRoomWithTrackedPlayers(names) {
  const room = new Room({ ip: "127.0.0.1", port: 8080 });
  const players = names.map((name) => room.addPlayer({ token: `t_${name}`, name }));
  const sent = [];
  const inboxByPlayer = new Map();
  const socketsByPlayer = new Map();
  for (const p of players) {
    const inbox = [];
    inboxByPlayer.set(p.id, inbox);
    socketsByPlayer.set(p.id, {
      ws: {
        readyState: 1,
        send(raw) {
          const parsed = JSON.parse(raw);
          sent.push(parsed);
          inbox.push(parsed);
        },
      },
    });
  }
  return {
    room,
    players,
    inboxByPlayer,
    rm: {
      sent,
      liveSockets: () => [...socketsByPlayer.values()],
      socketForPlayer: (id) => socketsByPlayer.get(id) || null,
      room,
    },
  };
}

function lastPromptFor(inboxByPlayer, playerId) {
  const inbox = inboxByPlayer.get(playerId) || [];
  const prompts = inbox.filter((m) => m.t === S2C.PROMPT);
  return prompts.length ? prompts[prompts.length - 1].d : null;
}

function shortenHoldTimers(ctx) {
  ctx.after = (seconds, fn) => {
    const delay = seconds >= 1 ? 5 : Math.max(1, seconds * 1000);
    const h = setTimeout(fn, delay);
    return { cancel() { clearTimeout(h); } };
  };
}

console.log("\n=== Bracketeering tie-breaker regression ===\n");

(async () => {
  const { rm, players, inboxByPlayer } = makeRoomWithTrackedPlayers(["Ana", "Bea", "Cris", "Dani"]);
  const ctx = makeContext(rm, GAME.BRACKET, { _toScoreboard() {}, _endGame() {} });
  shortenHoldTimers(ctx);
  ctx.config.answer_seconds = 0.2;
  ctx.config.predict_seconds = 0.2;
  ctx.config.vote_seconds = 0.2;
  ctx.config.tie_breaker_seconds = 0.05;

  bracketeering.init({}, ctx);
  const state = bracketeering._state;
  const ids = players.map((p) => p.id);

  for (const pid of ids) bracketeering.onIntent({ id: pid }, ACTION.SUBMIT_TEXT, { text: `answer_${pid}` }, ctx);
  ok(await waitFor(() => state.subState === "predict"), `reached predict (got '${state.subState}')`);

  const predictors = ids.filter((pid) => state.currentPredictors?.has(pid));
  for (const pid of predictors) bracketeering.onIntent({ id: pid }, ACTION.BET, { pick: "A", coins: 100 }, ctx);
  const predictTv = rm.sent.filter((m) => m.t === S2C.TV && m.d.scene === "bracketeering" && m.d.data?.state === "predict");
  const livePot = predictTv[predictTv.length - 1]?.d?.data;
  ok(livePot?.pot === 200 && livePot?.betCount === 2 && livePot?.betTotal === 2,
    `uppercase phone bets update live pot for assigned predictors (pot=${livePot?.pot}, count=${livePot?.betCount}/${livePot?.betTotal})`);
  ok(await waitFor(() => state.subState === "vote"), `reached vote (got '${state.subState}')`);

  const activeVoters = ids.filter((pid) => state.currentVoters?.has(pid));
  ok(activeVoters.length === 2, `two voters assigned for this 4-player match (got ${activeVoters.length})`);
  bracketeering.onIntent({ id: activeVoters[0] }, ACTION.VOTE, { choiceId: "a" }, ctx);
  bracketeering.onIntent({ id: activeVoters[1] }, ACTION.VOTE, { choiceId: "b" }, ctx);
  ok(await waitFor(() => state.subState === "tie_breaker"), `1-1 vote entered tie_breaker (got '${state.subState}')`);

  const tieTv = rm.sent.filter((m) => m.t === S2C.TV && m.d.scene === "bracketeering" && m.d.data?.state === "tie_breaker");
  const tieData = tieTv[tieTv.length - 1]?.d?.data;
  ok(tieData?.teamA === 1 && tieData?.teamB === 1, `teams split by vote side (A=${tieData?.teamA}, B=${tieData?.teamB})`);

  const p0 = lastPromptFor(inboxByPlayer, activeVoters[0]);
  const p2 = lastPromptFor(inboxByPlayer, activeVoters[1]);
  ok(p0?.screen === SCREEN.TIE_BREAKER && p0?.data?.side === "a", "A voter got A tap screen");
  ok(p2?.screen === SCREEN.TIE_BREAKER && p2?.data?.side === "b", "B voter got B tap screen");

  for (let i = 0; i < 9; i++) bracketeering.onIntent({ id: activeVoters[0] }, ACTION.TIE_TAP, { taps: 1 }, ctx);
  for (let i = 0; i < 2; i++) bracketeering.onIntent({ id: activeVoters[1] }, ACTION.TIE_TAP, { taps: 1 }, ctx);

  ok(await waitFor(() => state.subState === "match_reveal"), `tap battle resolved (got '${state.subState}')`);
  const revealTv = rm.sent.filter((m) => m.t === S2C.TV && m.d.scene === "bracketeering" && m.d.data?.state === "match_reveal");
  const reveal = revealTv[revealTv.length - 1]?.d?.data;
  ok(reveal?.winnerSide === "a", `A won by tap totals (winnerSide=${reveal?.winnerSide})`);
  ok(reveal?.tieBreaker === true && reveal.tieTapsA === 9 && reveal.tieTapsB === 2,
    `reveal includes tie tap totals (A=${reveal?.tieTapsA}, B=${reveal?.tieTapsB})`);

  ctx._teardown();
  console.log(`\n=== RESULTS: ${pass} PASS, ${fail} FAIL ===\n`);
  if (fail > 0) process.exit(1);
})();
