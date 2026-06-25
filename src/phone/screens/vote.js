// vote screen (SERVER_PHONE_SPEC §8.4): a vertical list of big option buttons.
// Serves Fibbage pick, Survive vote, etc. Own answer is disabled (server-marked).
import { store } from "../store.js";

export function renderVote(app, data, net) {
  const { question, prompt, options = [], action } = data;
  const you = store.you;
  app.innerHTML = `
    <div class="screen vote">
      ${chip(you)}
      <p class="prompt">${esc(question || prompt || "¿Cuál es la verdad?")}</p>
      <div class="options">
        ${options.map((o) => `
          <button class="opt-btn ${o.disabled ? "disabled" : ""}" data-id="${esc(o.id)}" ${o.disabled ? "disabled" : ""}>
            ${esc(o.label)}${o.disabled ? '<span class="mine">la tuya</span>' : ""}
          </button>`).join("")}
      </div>
    </div>`;

  app.querySelectorAll(".opt-btn:not(.disabled)").forEach((btn) => {
    btn.addEventListener("click", () => {
      net.intent(action, { choiceId: btn.dataset.id });
      locked(app, "¡Votado!");
    });
  });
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
