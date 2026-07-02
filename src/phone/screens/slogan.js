// teeko/slogan screen — write a slogan for a shirt (Tee K.O. / COUSO K.O.).
// A text field + a "Dame una frase" suggestion button (parallels draw's "Dame una
// idea"). The player writes TWICE (the server re-prompts); this screen submits one
// slogan per prompt via net.intent(action,{text}). `action` comes from the server
// (defaults to submit_text so it also works behind SCREEN.TEXT_ENTRY).
import { store } from "../store.js";
import { ACTION } from "../../shared/protocol.js";
import { currentScreen } from "../router.js";

// a few safe-but-savage fallback seeds if the server sends no suggestions
const SEEDS = [
  "Pablo lo intentó. Pablo falló.",
  "Patrocinado por las malas decisiones de Pablo.",
  "Yo sobreviví a una noche con Couso.",
  "Edición limitada: la dignidad de Pablo.",
];

export function renderSlogan(app, data, net) {
  const {
    prompt = "Escribe un eslogan para una camiseta.",
    placeholder = "Suelta tu frase…",
    maxLen = 60,
    suggestions = [],
    action = ACTION.SUBMIT_TEXT,
  } = data;
  const you = store.you;

  app.innerHTML = `
    <div class="screen entry slogan">
      ${chip(you)}
      <p class="prompt">${esc(prompt)}</p>
      <textarea id="sl-input" maxlength="${maxLen}" rows="3"
        placeholder="${esc(placeholder)}" autocomplete="off" autocapitalize="sentences"></textarea>
      <div class="counter"><span id="sl-count">0</span>/${maxLen}</div>
      <div class="draw-actions">
        <button id="sl-idea" class="mini-btn">Dame una frase</button>
      </div>
      <button id="sl-send" class="big-btn coral">ENVIAR</button>
    </div>`;

  const input = app.querySelector("#sl-input");
  const count = app.querySelector("#sl-count");
  input.focus();
  input.addEventListener("input", () => { count.textContent = input.value.length; });

  // suggestion: drop a server-supplied (or fallback) line straight into the field
  app.querySelector("#sl-idea").addEventListener("click", () => {
    const pool = suggestions.length ? suggestions : SEEDS;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    input.value = String(pick).slice(0, maxLen);
    count.textContent = input.value.length;
    input.focus();
  });

  const send = app.querySelector("#sl-send");
  send.addEventListener("click", () => {
    const text = input.value.trim();
    if (!text || send.disabled) { input.focus(); return; }
    // Disable IMMEDIATELY (prevents a double-tap) and show "Enviando…" right
    // away — but the REAL "¡Eslogan enviado!" lock only appears once
    // net.intent's onSent confirms actual delivery, not optimistically. A
    // real-phone reconnect blip queues + auto-replays instead of silently
    // dropping the slogan while this screen claims it was sent.
    send.disabled = true;
    send.textContent = "Enviando…";
    net.intent(action, { text }, () => {
      if (currentScreen() !== "teeko/slogan") return;
      locked(app, "¡Eslogan enviado!");
    });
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
