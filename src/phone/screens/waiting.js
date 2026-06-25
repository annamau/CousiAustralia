// Waiting screen (SERVER_PHONE_SPEC §8.3): "Mira la tele 📺" — the default fallback
// when a phase has no per-player task. Shows your name/color/score chip.
import { store } from "../store.js";

export function renderWaiting(app, data, net) {
  const you = store.you;
  const msg = data.message || "Mira la tele 📺";
  const chip = you
    ? `<div class="me-chip" style="--c:${you.color}">
         <span class="dot"></span>${you.isPablo ? "👑 " : ""}${esc(you.name)}
         <span class="score">${you.score ?? 0}</span>
       </div>`
    : "";
  app.innerHTML = `
    <div class="screen waiting">
      ${chip}
      <div class="big-emoji">📺</div>
      <h2>${esc(msg)}</h2>
    </div>`;
}

function esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
