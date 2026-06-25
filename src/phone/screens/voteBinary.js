// vote_binary screen (SERVER_PHONE_SPEC §8.4): two huge SÍ / NO buttons (Split the Room).
import { store } from "../store.js";

export function renderVoteBinary(app, data, net) {
  const { prompt, yes = "SÍ", no = "NO", action } = data;
  const you = store.you;
  app.innerHTML = `
    <div class="screen vbin">
      ${chip(you)}
      <p class="prompt">${esc(prompt || "")}</p>
      <div class="vbin-btns">
        <button class="vbin-btn yes" data-v="si">${esc(yes)}</button>
        <button class="vbin-btn no" data-v="no">${esc(no)}</button>
      </div>
    </div>`;
  app.querySelectorAll(".vbin-btn").forEach((b) => {
    b.addEventListener("click", () => {
      net.intent(action, { vote: b.dataset.v });
      locked(app, b.dataset.v === "si" ? "¡Dijiste SÍ!" : "¡Dijiste NO!");
    });
  });
}

function chip(you) {
  if (!you) return "";
  return `<div class="me-chip small" style="--c:${you.color}"><span class="dot"></span>${you.isPablo ? "★ " : ""}${esc(you.name)}</div>`;
}
function locked(app, msg) {
  app.querySelector(".screen").innerHTML = `<div class="locked"><div class="check">✓</div><h2>${esc(msg)}</h2><p class="tag">Mira la tele</p></div>`;
}
function esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
