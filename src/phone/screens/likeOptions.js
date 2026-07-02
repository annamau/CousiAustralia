// Scoreless post-vote likes for El Cousón. Multi-select, then one explicit submit.
import { store } from "../store.js";

export function renderLikeOptions(app, data, net) {
  const { question, prompt, options = [], action } = data;
  const you = store.you;
  const selected = new Set();

  app.innerHTML = `
    <div class="screen vote like-screen">
      ${chip(you)}
      <p class="prompt">${esc(question || prompt || "Marca las mejores trolas")}</p>
      <div class="like-hint">Likes sin puntos</div>
      <div class="options like-options">
        ${options.map((o) => `
          <button class="opt-btn like-opt" data-id="${esc(o.id)}">
            <span>${esc(o.label)}</span><span class="like-mark">LIKE</span>
          </button>`).join("")}
      </div>
      <button class="big-btn gold like-submit" id="send-likes">LISTO</button>
    </div>`;

  app.querySelectorAll(".like-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      if (selected.has(id)) {
        selected.delete(id);
        btn.classList.remove("sel");
      } else {
        selected.add(id);
        btn.classList.add("sel");
      }
    });
  });

  app.querySelector("#send-likes")?.addEventListener("click", () => {
    net.intent(action, { likedIds: [...selected] }, () => locked(app, selected.size ? "¡Likes enviados!" : "Sin likes"));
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
