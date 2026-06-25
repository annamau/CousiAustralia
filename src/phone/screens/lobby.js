// Lobby/waiting-for-host screen (SERVER_PHONE_SPEC §8.3): your chip + roster.
import { store } from "../store.js";

export function renderLobby(app, data, net) {
  const you = store.you;
  const players = store.roster.players || [];
  const chip = you
    ? `<div class="me-chip" style="--c:${you.color}">
         <span class="dot"></span>${you.isPablo ? "👑 " : ""}${esc(you.name)}
       </div>`
    : "";

  app.innerHTML = `
    <div class="screen lobby">
      ${chip}
      <h2>¡Estás dentro!</h2>
      <p class="tag">Mira la tele 📺 — el anfitrión empieza en breve.</p>
      <div class="roster">
        ${players.map((p) => `
          <div class="rrow ${p.connected ? "" : "off"}" style="--c:${p.color}">
            <span class="dot"></span>${p.isPablo ? "👑 " : ""}${esc(p.name)}
          </div>`).join("")}
      </div>
    </div>`;
}

function esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
