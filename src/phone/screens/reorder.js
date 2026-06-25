// quixort/reorder screen — drag-sort the blocks, then CONFIRMAR. (Quixort / COUS-ORDEN)
import { store } from "../store.js";
import { dragSortList } from "../widgets/dragSort.js";

export function renderReorder(app, data, net) {
  const { title, prompt, axis, blocks = [], action, practice } = data;
  const you = store.you;
  app.innerHTML = `
    <div class="screen reorder">
      ${chip(you)}
      ${practice ? '<div class="practice-badge">PRÁCTICA · no puntúa</div>' : ""}
      <p class="prompt small">${esc(prompt || title || "")}</p>
      <p class="axis">${esc(axis || "")}</p>
      <div class="ds-holder"></div>
      <button id="ds-go" class="big-btn">CONFIRMAR</button>
    </div>`;

  const holder = app.querySelector(".ds-holder");
  let currentOrder = blocks.map((b) => b.id);
  dragSortList(holder, blocks, (ids) => { currentOrder = ids; });

  app.querySelector("#ds-go").addEventListener("click", () => {
    net.intent(action, { order: currentOrder });
    locked(app, "¡Orden enviado!");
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
