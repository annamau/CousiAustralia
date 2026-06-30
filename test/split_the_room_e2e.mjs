// E2E: Split the Room over real sockets — TV + 3 phones.
// Runway: VIP-skip tutorial → fill (author writes a {{BLANK}}) → vote (others SÍ/NO)
// → reveal (needle/siPct/points) → scoreboard (rows).
//
// The AUTHOR is chosen randomly, so we detect it dynamically: the one phone that gets
// screen:"text_entry" with action:"submit_fill"; the other two get screen:"vote_binary".
//
// We assert the full round-1 phase path + the first scoreboard. The game does NOT
// progress past the first between-round scoreboard on `main` (known platform bug:
// ctx.toScoreboard() tears down the ctx and cancels the next-round timer — surfaced as a
// separate task), so the terminal scoreboard is unreachable over the socket today.
import {
  bootToGame, makeScore, awaitScoreboard, wait, C2S, S2C,
} from "./_e2e_helpers.mjs";

console.log("\n=== Split the Room E2E: a full round over real sockets ===\n");

const { ok, s } = makeScore();
const { tv, phones } = await bootToGame({ game: "split_the_room", ok });

// 1) FILL — find the author (whoever got a submit_fill text_entry).
let author = null;
const tFill = Date.now();
while (Date.now() - tFill < 9000 && !author) {
  for (const p of phones) {
    const m = (p.inbox || []).slice().reverse().find(
      (x) => x.t === S2C.PROMPT && x.d.screen === "text_entry" && x.d.data?.action === "submit_fill"
    );
    if (m) { author = p; break; }
  }
  if (!author) await wait(40);
}
ok(author, "an author got a submit_fill prompt");

if (author) {
  const voters = phones.filter((p) => p !== author);

  // Author fills the {{BLANK}} → server splices + advances straight to vote (close-early).
  author.send(C2S.INTENT, { action: "submit_fill", payload: { text: "algo que divide la sala" } });

  // 2) VOTE — the two non-authors get a vote_binary; submit SÍ/NO immediately.
  const votePrompts = await Promise.all(
    voters.map((p) => p.until(S2C.PROMPT, (m) => m.d.screen === "vote_binary", 8000))
  );
  voters.forEach((p, i) => ok(votePrompts[i], `voter ${p.name} got vote_binary`));
  ok(votePrompts[0]?.d.data?.action === "vote", "vote_binary prompt action is vote");

  // Split the vote so we exercise the needle: first voter SÍ, the rest NO.
  voters.forEach((p, i) => {
    p.send(C2S.INTENT, { action: "vote", payload: { choice: i === 0 ? "si" : "no" } });
  });

  // 3) REVEAL — TV split reveal with siPct + points.
  const reveal = await tv.until(
    S2C.TV, (m) => m.d.scene === "split_the_room" && m.d.data?.state === "reveal", 9000
  );
  ok(reveal, "TV reveal (needle) payload");
  ok(typeof reveal?.d.data.siPct === "number", "reveal payload has numeric siPct");
  ok("points" in (reveal?.d.data || {}), "reveal payload has points");
}

// 4) SCOREBOARD — first scoreboard after the round, with non-empty rows.
await awaitScoreboard(tv, ok, { label: "round scoreboard" });

console.log(`\n=== RESULT: ${s.pass} passed, ${s.fail} failed ===\n`);
process.exit(s.fail ? 1 : 0);
