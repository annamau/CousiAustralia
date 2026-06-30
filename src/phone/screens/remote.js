// GAME_SELECT_REMOTE screen (P3) — VIP's TV-remote for the board.
//
// Two views in one screen:
//   • VIP (data.isVip === true): a scroll-free d-pad with UP / DOWN arrows that
//     send BOARD_NAV {dir} to move the highlight, and a full-width "EMPEZAR JUEGO"
//     gold button that sends BOARD_PICK and then one-shot disables.
//     The center label shows: "AHORA: «<data.current.name>»" and updates on every
//     server push (main.js re-mounts the screen on each s2c/prompt, so the new
//     data.current.name arrives automatically without optimistic local moves).
//   • Non-VIP (data.isVip === false or missing): a button-free waiting view.
//     A disabled d-pad is NOT rendered — it would invite mashing. Reuses .waiting style.
//
// D-pad debounce: each arrow is disabled for 250ms after a tap so one tap = one game
// step, matching the SAY_PHRASE debounce (characterSelect.js:102-105).
// EMPEZAR JUEGO: one-shot disable (disabled=true, text "EMPEZANDO…"), never re-enabled.
//
// This file is a pure DOM render function — no state (the server drives everything).
import { ACTION } from "../../shared/protocol.js";
import { store } from "../store.js";

export function renderRemote(app, data, net) {
  if (data && data.isVip) {
    renderVipRemote(app, data, net);
  } else {
    renderNonVipWait(app, data, net);
  }
}

function renderVipRemote(app, data, net) {
  const currentName = data.current?.name || "…";
  const scoreShown = !!data.scoreboardShown;
  app.innerHTML = `
    <div class="screen remote-vip">
      <div class="vip-badge">ERES EL VIP</div>
      <div class="remote-now">AHORA: &laquo;${esc(currentName)}&raquo;</div>
      <div class="dpad">
        <button id="nav-up" class="big-btn coral dpad-btn">ARRIBA</button>
        <button id="nav-down" class="big-btn coral dpad-btn">ABAJO</button>
      </div>
      <button id="empezar" class="big-btn gold remote-start">EMPEZAR JUEGO</button>
      <button id="score" class="big-btn sage remote-aux">${scoreShown ? "OCULTAR MARCADOR" : "VER MARCADOR"}</button>
      <button id="endnight" class="big-btn danger remote-aux">TERMINAR LA NOCHE</button>
    </div>`;

  const upBtn = app.querySelector("#nav-up");
  const downBtn = app.querySelector("#nav-down");
  const startBtn = app.querySelector("#empezar");
  const scoreBtn = app.querySelector("#score");
  const endBtn = app.querySelector("#endnight");

  // VER/OCULTAR MARCADOR — toggle the standings on the TV. The label flips when the
  // server re-pushes (scoreboardShown), so no optimistic text change here. Debounced.
  scoreBtn.addEventListener("click", () => {
    net.intent(ACTION.SHOW_SCORE, {});
    scoreBtn.disabled = true;
    setTimeout(() => { scoreBtn.disabled = false; }, 300);
  });

  // TERMINAR LA NOCHE — two-tap confirm (it ends the whole night → ceremony). First tap
  // arms ("¿SEGURO?"); second tap within 3.5s fires END_NIGHT, then one-shot disables.
  let endArmed = false, endTimer = null;
  endBtn.addEventListener("click", () => {
    if (!endArmed) {
      endArmed = true;
      endBtn.textContent = "¿SEGURO? PULSA OTRA VEZ";
      endBtn.classList.add("armed");
      endTimer = setTimeout(() => { endArmed = false; endBtn.textContent = "TERMINAR LA NOCHE"; endBtn.classList.remove("armed"); }, 3500);
      return;
    }
    clearTimeout(endTimer);
    net.intent(ACTION.END_NIGHT, {});
    endBtn.disabled = true;
    endBtn.textContent = "TERMINANDO…";
  });

  // UP button — debounce 250ms so one tap = one step (not optimistic: label updates from server)
  upBtn.addEventListener("click", () => {
    net.intent(ACTION.BOARD_NAV, { dir: "up" });
    upBtn.disabled = true;
    setTimeout(() => { upBtn.disabled = false; }, 250);
  });

  // DOWN button — same debounce
  downBtn.addEventListener("click", () => {
    net.intent(ACTION.BOARD_NAV, { dir: "down" });
    downBtn.disabled = true;
    setTimeout(() => { downBtn.disabled = false; }, 250);
  });

  // EMPEZAR JUEGO — one-shot: disabled + text change; never re-enabled (mirrors waiting.js:33)
  startBtn.addEventListener("click", () => {
    net.intent(ACTION.BOARD_PICK, {});
    startBtn.disabled = true;
    startBtn.textContent = "EMPEZANDO…";
  });
}

function renderNonVipWait(app, data, net) {
  const you = store.you;
  const chip = you
    ? `<div class="me-chip" style="--c:${you.color}">
         <span class="dot"></span>${you.isPablo ? "★ " : ""}${esc(you.name)}
         <span class="score">${you.score ?? 0}</span>
       </div>`
    : "";
  // Button-free waiting view: no d-pad at all (a disabled d-pad invites mashing)
  app.innerHTML = `
    <div class="screen waiting">
      ${chip}
      <div class="tv-glyph"></div>
      <h2>El VIP está eligiendo el juego… mira la tele</h2>
    </div>`;
}

function esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
