// character_select screen — pick your Couso persona. Shows persona thumbnails (the
// 9 "Caras de Couso"); taken ones grey out. (Player model: every player is a Couso;
// 1st joiner = VIP.) Couso personas render via cousoThumb (PNG + placeholder); the
// legacy dino path (dinoThumb) is kept for any non-Couso roster.
import { store } from "../store.js";
import { dinoThumb } from "../widgets/dinoThumb.js";
import { cousoThumb } from "../widgets/cousoThumb.js";
import { HOST } from "../../shared/protocol.js";

export function renderCharacterSelect(app, data, net) {
  const { title = "Elige tu Pablo", characters = [], current, action, isVip, canStart, waitingForVip } = data;
  app.innerHTML = `
    <div class="screen charsel">
      ${isVip ? '<div class="vip-badge">★ Eres el Pablo de honor</div>' : ""}
      <h2>${esc(title)}</h2>
      <div class="char-grid"></div>
      ${canStart ? '<button id="empezar" class="big-btn gold">EMPEZAR</button>' : ""}
      ${waitingForVip ? '<div class="wait-vip">Esperando a que el VIP pulse EMPEZAR…</div>' : ""}
    </div>`;

  const startBtn = app.querySelector("#empezar");
  if (startBtn) startBtn.addEventListener("click", () => net.intent(HOST.EMPEZAR, {}));

  const grid = app.querySelector(".char-grid");
  characters.forEach((c) => {
    const cell = document.createElement("button");
    cell.className = "char-cell" + (c.taken ? " taken" : "") + (c.id === current ? " mine" : "");
    cell.disabled = c.taken;
    // Couso persona → image thumb (with placeholder); legacy dino → animated canvas
    const initial = (c.name || "?").replace(/^(el |la |the )/i, "").charAt(0).toUpperCase();
    const thumb = c.sprite
      ? cousoThumb(c.sprite, c.color || "#888888", 96, initial)
      : dinoThumb(c.sheet, c.tint, 96);
    cell.appendChild(thumb);
    const nm = document.createElement("div");
    nm.className = "char-name";
    nm.textContent = c.name;
    cell.appendChild(nm);
    if (c.taken) { const t = document.createElement("div"); t.className = "char-taken"; t.textContent = "cogido"; cell.appendChild(t); }
    if (c.id === current) { const t = document.createElement("div"); t.className = "char-yours"; t.textContent = "tú"; cell.appendChild(t); }
    if (!c.taken) cell.addEventListener("click", () => net.intent(action, { characterId: c.id }));
    grid.appendChild(cell);
  });
}

function esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
