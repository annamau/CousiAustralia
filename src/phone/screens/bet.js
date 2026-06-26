// bracket/bet screen (Bracketeering / LA COUSA MAYOR): predict the winner of the
// current matchup and bet coins on it. The room economy: each player has a coin
// balance; correct prediction pays out (server-scored). One screen, two picks.
//
// data: { match:{ a:{name,text,isPablo,isFiller}, b:{...} }, coins, seconds,
//         matchId, roundName?, amounts?:[int] }
// sends: net.intent(ACTION.BET, { matchId, pick:"A"|"B", coins })  — ACTION.BET = "bracket/bet"
import { store } from "../store.js";

const ACTION_BET = "bracket/bet"; // protocol ACTION.BET (avoids a server-shared import in the phone bundle)

export function renderBet(app, data, net) {
  const { match = {}, coins = 0, matchId, roundName, amounts } = data;
  const a = side(match.a), b = side(match.b);
  const stakes = (Array.isArray(amounts) && amounts.length ? amounts : [100, 200, 500])
    .filter((n) => n <= coins);
  // always leave at least the smallest affordable stake (or 0/all-in if broke)
  const usable = stakes.length ? stakes : [Math.min(coins, 100)].filter((n) => n > 0);

  let pick = null;            // "A" | "B"
  let amount = usable[0] || 0; // selected stake

  const you = store.you;
  app.innerHTML = `
    <div class="screen bet">
      ${chip(you)}
      <div class="bet-coins">Tienes <b>${coins}</b> monedas</div>
      ${roundName ? `<div class="bet-round">${esc(roundName)}</div>` : ""}
      <p class="bet-q">¿Quién gana este cruce?</p>
      <div class="bet-fighters">
        ${fighterBtn("A", a)}
        <div class="bet-vs">VS</div>
        ${fighterBtn("B", b)}
      </div>
      <div class="bet-amount-label">Apuesta</div>
      <div class="bet-amounts">
        ${usable.map((n, i) => `<button class="bet-amt ${i === 0 ? "sel" : ""}" data-amt="${n}">${n}</button>`).join("")}
      </div>
      <button id="bet-go" class="big-btn coral" disabled>ELIGE UN LADO</button>
    </div>`;

  const fighters = app.querySelectorAll(".bet-fighter");
  const amts = app.querySelectorAll(".bet-amt");
  const go = app.querySelector("#bet-go");

  fighters.forEach((f) => {
    f.addEventListener("pointerdown", () => {
      pick = f.dataset.pick;
      fighters.forEach((x) => x.classList.toggle("sel", x === f));
      refresh();
    });
  });
  amts.forEach((bn) => {
    bn.addEventListener("pointerdown", () => {
      amount = parseInt(bn.dataset.amt, 10) || 0;
      amts.forEach((x) => x.classList.toggle("sel", x === bn));
      refresh();
    });
  });

  function refresh() {
    if (!pick) { go.disabled = true; go.textContent = "ELIGE UN LADO"; return; }
    go.disabled = false;
    const who = pick === "A" ? (a.name || "A") : (b.name || "B");
    go.textContent = amount > 0 ? `${amount} A ${who.toUpperCase()}` : `APOSTAR POR ${who.toUpperCase()}`;
  }

  go.addEventListener("click", () => {
    if (!pick) return;
    net.intent(ACTION_BET, { matchId, pick, coins: amount });
    locked(app, "¡Apuesta hecha!");
  });
}

// a tappable fighter card (pick A / pick B)
function fighterBtn(corner, s) {
  return `
    <button class="bet-fighter" data-pick="${corner}">
      <div class="bet-corner ${corner === "A" ? "a" : "b"}">${corner}</div>
      <div class="bet-name">${s.isPablo ? "★ " : ""}${esc(s.name || (s.isFiller ? "Arn" : "—"))}</div>
      <div class="bet-text">“${esc(s.text || "")}”</div>
    </button>`;
}

function side(s) {
  if (!s) return { name: "", text: "", isPablo: false, isFiller: false };
  return {
    name: s.name ?? s.author ?? (s.isFiller ? "Arn" : ""),
    text: s.text ?? s.answer ?? s.label ?? "",
    isPablo: !!s.isPablo,
    isFiller: !!(s.isFiller || s.filler),
  };
}

function chip(you) {
  if (!you) return "";
  return `<div class="me-chip small" style="--c:${you.color}">
    <span class="dot"></span>${you.isPablo ? "★ " : ""}${esc(you.name)}</div>`;
}
function locked(app, msg) {
  app.querySelector(".screen").innerHTML = `<div class="locked"><div class="check">✓</div><h2>${esc(msg)}</h2><p class="tag">Mira la tele</p></div>`;
}
function esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
