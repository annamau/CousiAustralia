// Waiting screen (SERVER_PHONE_SPEC §8.3): "Mira la tele 📺" — the default fallback
// when a phase has no per-player task. Shows your name/color/score chip.
// During the pre-game TUTORIAL the server reuses SCREEN.WAIT with extra fields
// {tutorial:true, canSkip:bool, message}: the VIP (Pablo) gets a SALTAR TUTORIAL
// button that sends HOST.SKIP_TUTORIAL; everyone else just watches the TV.
import { store } from "../store.js";
import { HOST } from "../../shared/protocol.js";

export function renderWaiting(app, data, net) {
  const you = store.you;
  const msg = data.message || "Mira la tele";
  const chip = you
    ? `<div class="me-chip" style="--c:${you.color}">
         <span class="dot"></span>${you.isPablo ? "★ " : ""}${esc(you.name)}
         <span class="score">${you.score ?? 0}</span>
       </div>`
    : "";
  // VIP-only skip affordance during the tutorial (contract: canSkip true only for Pablo).
  const skipBtn = data.tutorial && data.canSkip
    ? `<button class="big-btn gold" id="skip-tut">SALTAR TUTORIAL</button>`
    : "";
  app.innerHTML = `
    <div class="screen waiting">
      ${chip}
      <div class="tv-glyph"></div>
      <h2>${esc(msg)}</h2>
      ${skipBtn}
    </div>`;

  if (data.tutorial && data.canSkip) {
    const btn = app.querySelector("#skip-tut");
    btn?.addEventListener("click", () => {
      btn.disabled = true; // one-shot; server clears the timer and starts the game
      net.intent(HOST.SKIP_TUTORIAL, {});
    });
  }
}

function esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
