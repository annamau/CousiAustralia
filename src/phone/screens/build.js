// teeko/build screen — assemble a shirt from the DEALT pieces (Tee K.O. / COUSO K.O.).
// The server deals you ARTS (other players' drawings as PNG dataURLs) + SLOGANS (text)
// — Sattolo-style so nobody only gets their own material. Tap ONE art + ONE slogan;
// a live preview shows the shirt; CONFIRMAR → net.intent(ACTION.BUILD_SHIRT,{artId,sloganId}).
import { store } from "../store.js";
import { ACTION } from "../../shared/protocol.js";

export function renderBuild(app, data, net) {
  const { arts = [], slogans = [] } = data;
  const you = store.you;

  app.innerHTML = `
    <div class="screen build">
      ${chip(you)}
      <p class="prompt small">Monta la camiseta más bestia: un dibujo + un eslogan.</p>

      <div class="shirt-preview" id="bp-preview">
        <div class="shirt-art" id="bp-art"><span class="ph">elige un dibujo ↓</span></div>
        <div class="shirt-slogan" id="bp-slogan">elige un eslogan ↓</div>
      </div>

      <p class="build-sub">DIBUJOS</p>
      <div class="art-grid" id="bp-arts">
        ${arts.map((a) => `
          <button class="art-cell" data-id="${esc(a.id)}">
            <img src="${esc(a.png || "")}" alt="dibujo" draggable="false">
          </button>`).join("")}
      </div>

      <p class="build-sub">ESLÓGANES</p>
      <div class="slogan-list" id="bp-slogans">
        ${slogans.map((s) => `
          <button class="slogan-cell" data-id="${esc(s.id)}">${esc(s.text || "")}</button>`).join("")}
      </div>

      <button id="bp-done" class="big-btn coral" disabled>CONFIRMAR</button>
    </div>`;

  let artId = null, sloganId = null;
  const artBox = app.querySelector("#bp-art");
  const sloganBox = app.querySelector("#bp-slogan");
  const done = app.querySelector("#bp-done");

  function refresh() {
    done.disabled = !(artId && sloganId);
  }

  app.querySelectorAll("#bp-arts .art-cell").forEach((b) => {
    b.addEventListener("click", () => {
      artId = b.dataset.id;
      app.querySelectorAll("#bp-arts .art-cell").forEach((x) => x.classList.toggle("sel", x === b));
      const img = b.querySelector("img");
      artBox.innerHTML = `<img src="${esc(img?.src || "")}" alt="dibujo" draggable="false">`;
      refresh();
    });
  });

  app.querySelectorAll("#bp-slogans .slogan-cell").forEach((b) => {
    b.addEventListener("click", () => {
      sloganId = b.dataset.id;
      app.querySelectorAll("#bp-slogans .slogan-cell").forEach((x) => x.classList.toggle("sel", x === b));
      sloganBox.textContent = '"' + (b.textContent || "") + '"';
      refresh();
    });
  });

  done.addEventListener("click", () => {
    if (!artId || !sloganId) return;
    net.intent(ACTION.BUILD_SHIRT, { artId, sloganId });
    locked(app, "¡Camiseta montada!");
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
