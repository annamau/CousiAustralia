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
  const sizing = fitDragRows(app, holder, blocks.length);
  dragSortList(holder, blocks, (ids) => { currentOrder = ids; }, sizing);

  app.querySelector("#ds-go").addEventListener("click", () => {
    net.intent(action, { order: currentOrder });
    locked(app, "¡Orden enviado!");
  });
}

function fitDragRows(app, holder, count) {
  const screen = app.querySelector(".screen");
  if (!screen || !holder || !count) return {};

  const styles = getComputedStyle(screen);
  const gap = parseFloat(styles.gap || "14") || 14;
  const padY = (parseFloat(styles.paddingTop || "0") || 0) + (parseFloat(styles.paddingBottom || "0") || 0);
  const fixed = [...screen.children]
    .filter((el) => el !== holder)
    .reduce((sum, el) => sum + el.getBoundingClientRect().height, 0);
  const available = Math.max(220, screen.clientHeight - padY - fixed - gap * (screen.children.length - 1));

  const minGap = 6;
  const rowHeight = Math.floor(Math.max(44, Math.min(64, (available - minGap * (count - 1)) / count)));
  const rowGap = Math.floor(Math.max(minGap, Math.min(12, (available - rowHeight * count) / Math.max(1, count - 1))));

  holder.style.setProperty("--ds-row-h", `${rowHeight}px`);
  holder.style.setProperty("--ds-gap", `${rowGap}px`);
  return { rowHeight, gap: rowGap };
}

function chip(you) {
  if (!you) return "";
  return `<div class="me-chip small" style="--c:${you.color}"><span class="dot"></span>${you.isPablo ? "★ " : ""}${esc(you.name)}</div>`;
}
function locked(app, msg) {
  app.querySelector(".screen").innerHTML = `<div class="locked"><div class="check">✓</div><h2>${esc(msg)}</h2><p class="tag">Mira la tele</p></div>`;
}
function esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
