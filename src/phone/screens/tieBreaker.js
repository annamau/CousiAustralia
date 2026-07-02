import { store } from "../store.js";

export function renderTieBreaker(app, data, net) {
  const you = store.you;
  const side = data.side === "b" ? "b" : "a";
  const sideLabel = data.sideLabel || (side === "a" ? "LADO A" : "LADO B");
  const action = data.action || "bracket/tie_tap";
  const matchId = data.matchId || data.match?.id || null;
  let localTaps = 0;

  app.innerHTML = `
    <div class="screen tie-tap">
      ${chip(you)}
      <p class="tie-kicker">DESEMPATE</p>
      <p class="tie-side ${side}">${esc(sideLabel)}</p>
      <button id="tie-tap-btn" class="tie-tap-btn ${side}" type="button">
        <span>TOCA</span>
        <b id="tie-local-count">0</b>
      </button>
      <p class="tie-help">Cada toque suma para tu equipo.</p>
    </div>`;

  const btn = app.querySelector("#tie-tap-btn");
  const count = app.querySelector("#tie-local-count");
  btn.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    localTaps++;
    count.textContent = String(localTaps);
    net.intent(action, { matchId, taps: 1 });
  });
}

function chip(you) {
  if (!you) return "";
  return `<div class="me-chip small" style="--c:${you.color}">
    <span class="dot"></span>${you.isPablo ? "* " : ""}${esc(you.name)}</div>`;
}

function esc(s) {
  return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
}
