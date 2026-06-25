// character_select screen — pick your Pablo-dino. Shows animated dino thumbnails;
// taken ones grey out. (Player model: every player is a Pablo; 1st joiner = VIP.)
import { store } from "../store.js";
import { dinoThumb } from "../widgets/dinoThumb.js";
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
    const canvas = dinoThumb(c.sheet, c.tint, 96); // animated idle dino
    cell.appendChild(canvas);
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
