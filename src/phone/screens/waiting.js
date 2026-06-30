// Waiting screen (SERVER_PHONE_SPEC §8.3): shown when a phase has no per-player task,
// or after you've submitted and are waiting for the others. Animated so it feels alive
// (a pulsing dot-loader + a bobbing "watch the TV" glyph) with the server's contextual
// message ("¡Mentira enviada! Espera a los demás…") and — when the server includes them
// — a live "X/Y listos" readiness counter + progress bar.
//
// During the pre-game TUTORIAL the server reuses SCREEN.WAIT with {tutorial, canSkip,
// message}: the VIP (Pablo) gets a SALTAR TUTORIAL button that sends HOST.SKIP_TUTORIAL.
import { store } from "../store.js";
import { HOST } from "../../shared/protocol.js";

export function renderWaiting(app, data, net) {
  const you = store.you;
  const msg = data.message || "Mira la tele";
  const c = you?.color || "#e8b23a";

  const chip = you
    ? `<div class="me-chip" style="--c:${c}">
         <span class="dot"></span>${you.isPablo ? "★ " : ""}${esc(you.name)}
         <span class="score">${you.score ?? 0}</span>
       </div>`
    : "";

  // Live readiness — only when the server provides count+total on the WAIT data.
  const hasCount = Number.isFinite(data.count) && Number.isFinite(data.total) && data.total > 0;
  const pct = hasCount ? Math.round((data.count / data.total) * 100) : 0;
  const ready = hasCount
    ? `<div class="wait-ready">
         <div class="wait-ready-num">${data.count}<span>/${data.total}</span> listos</div>
         <div class="wait-ready-bar"><i style="width:${pct}%;background:${c}"></i></div>
       </div>`
    : "";

  // VIP-only skip affordance during the tutorial (contract: canSkip true only for Pablo).
  const skipBtn = data.tutorial && data.canSkip
    ? `<button class="big-btn gold" id="skip-tut">SALTAR TUTORIAL</button>`
    : "";

  app.innerHTML = `
    <div class="screen waiting">
      ${chip}
      <div class="wait-stage">
        <div class="tv-glyph bob"></div>
        <div class="wait-loader" style="--c:${c}"><span></span><span></span><span></span></div>
      </div>
      <h2 class="wait-msg">${esc(msg)}</h2>
      ${ready}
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
