// text_entry screen (SERVER_PHONE_SPEC §8.4): one text field + ENVIAR.
// Serves Fibbage (lie), Split (fill), Survive (caption), Bracket (answer). The
// `action` comes from the server's data, so one screen serves them all.
import { store } from "../store.js";

export function renderTextEntry(app, data, net) {
  const { prompt, promptShort, placeholder = "Escribe aquí…", maxLen = 80, seconds, action,
    originalAnswer, author, platformLabel, category, templateName } = data;
  const you = store.you;
  // Survive twist: show the original answer + which fake platform you're faking
  const twistCategory = originalAnswer && (category || templateName || platformLabel)
    ? `<div class="twist-cat">
         <span>CATEGORÍA</span>
         <strong>${esc(category || templateName || platformLabel)}</strong>
       </div>`
    : "";
  const context = originalAnswer
    ? `<div class="twist-ctx">
         <div class="twist-by">Respuesta original de ${esc(author || "alguien")}:</div>
         <div class="twist-orig">“${esc(originalAnswer)}”</div>
         ${platformLabel ? `<div class="twist-plat">Se publicará en ${esc(platformLabel)}</div>` : ""}
       </div>`
    : "";
  app.innerHTML = `
    <div class="screen entry">
      ${chip(you)}
      ${twistCategory}
      <p class="prompt${originalAnswer ? " survive-prompt" : ""}">${esc(promptShort || prompt || "")}</p>
      ${context}
      <textarea id="te-input" maxlength="${maxLen}" rows="3"
        placeholder="${esc(placeholder)}" autocomplete="off" autocapitalize="sentences"></textarea>
      <div class="counter"><span id="te-count">0</span>/${maxLen}</div>
      <button id="te-send" class="big-btn coral">ENVIAR</button>
    </div>`;

  const input = app.querySelector("#te-input");
  const count = app.querySelector("#te-count");
  const send = app.querySelector("#te-send");
  input.focus();
  input.addEventListener("input", () => { count.textContent = input.value.length; });

  send.addEventListener("click", () => {
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    input.disabled = true;
    send.disabled = true;
    net.intent(action, { text }, () => locked(app, "¡Enviado!"));
  });
}

function chip(you) {
  if (!you) return "";
  return `<div class="me-chip small" style="--c:${you.color}">
    <span class="dot"></span>${you.isPablo ? "★ " : ""}${esc(you.name)}</div>`;
}
function locked(app, msg) {
  app.querySelector(".screen").innerHTML = `<div class="locked"><div class="check">✓</div><h2>${esc(msg)}</h2><p class="tag">Mira la tele</p></div>`;
}
function esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
