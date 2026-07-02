// character_select screen — pick your Couso persona (the 9 "Caras de Couso").
//
// Two states in one screen:
//   • GRID   — not picked yet (or tapped "CAMBIAR"): the 9 personas, taken ones greyed.
//   • PICKED — after choosing: a focused view with ONLY your Couso (big) + name, a
//     "CAMBIAR" back button (reopens the grid), a "QUE DIGA ALGO" button that makes your
//     character speak its one-liner aloud ON THE TV (ACTION.SAY_PHRASE), and — for the
//     VIP — the EMPEZAR ("todos dentro") button. Fits the viewport with no scroll.
//     PHASE 1: once the night is locked (data.locked), CAMBIAR is HIDDEN — the pick
//     is permanent for the whole party and re-picks are rejected server-side.
//
// The server re-pushes this screen on every pick; the PICKED view is driven by
// data.current. "CAMBIAR" is a LOCAL override (re-renders the grid from cached data, no
// server round-trip) so a player can change their pick before EMPEZAR.
import { dinoThumb } from "../widgets/dinoThumb.js";
import { cousoThumb } from "../widgets/cousoThumb.js";
import { HOST, ACTION } from "../../shared/protocol.js";

let _lastData = null, _lastNet = null, _forceGrid = false;
const SAY_PHRASE_COOLDOWN_MS = 8000;
let _phraseCooldownUntil = 0;
let _phraseCooldownTimer = null;

export function renderCharacterSelect(app, data, net) {
  _lastData = data; _lastNet = net;
  // a fresh "not yet picked" push from the server clears the local grid override
  if (!data.current) _forceGrid = false;
  paint(app, data, net);
}

function rerender() {
  const app = document.getElementById("app");
  if (app && _lastData && _lastNet) paint(app, _lastData, _lastNet);
}

function paint(app, data, net) {
  const { current } = data;
  const showPicked = !!current && !_forceGrid;
  app.innerHTML = `<div class="screen charsel">${showPicked ? "" : gridHTML(data)}</div>`;
  if (showPicked) buildPicked(app.querySelector(".charsel"), data, net);
  else buildGrid(app.querySelector(".charsel"), data, net);
}

// ── GRID (the 9 personas) ─────────────────────────────────────────────────────
function gridHTML(data) {
  const { title = "Elige tu Couso", isVip } = data;
  return `
    ${isVip ? '<div class="vip-badge">★ Eres el Couso de honor</div>' : ""}
    <h2>${esc(title)}</h2>
    <div class="char-grid"></div>`;
}

function buildGrid(root, data, net) {
  const { characters = [], current, action } = data;
  const grid = root.querySelector(".char-grid");
  characters.forEach((c) => {
    const cell = document.createElement("button");
    cell.className = "char-cell" + (c.taken ? " taken" : "") + (c.id === current ? " mine" : "");
    cell.disabled = c.taken;
    // Couso persona → image thumb (with placeholder); legacy dino → animated canvas
    const thumb = c.sprite
      ? cousoThumb(c.sprite, c.color || "#888888", 92, initialOf(c.name))
      : dinoThumb(c.sheet, c.tint, 92);
    cell.appendChild(thumb);
    const nm = document.createElement("div");
    nm.className = "char-name";
    nm.textContent = c.name;
    cell.appendChild(nm);
    if (c.taken) { const t = document.createElement("div"); t.className = "char-taken"; t.textContent = "cogido"; cell.appendChild(t); }
    if (c.id === current) { const t = document.createElement("div"); t.className = "char-yours"; t.textContent = "tú"; cell.appendChild(t); }
    if (!c.taken) cell.addEventListener("click", () => { _forceGrid = false; net.intent(action, { characterId: c.id }); });
    grid.appendChild(cell);
  });
}

// ── PICKED (only your character) ──────────────────────────────────────────────
function buildPicked(root, data, net) {
  const { characters = [], current, isVip, locked } = data;
  const me = characters.find((c) => c.id === current) || {};
  root.innerHTML = `
    ${isVip ? '<div class="vip-badge">★ Eres el Couso de honor</div>' : ""}
    <div class="picked">
      <div class="picked-thumb"></div>
      <div class="picked-name">${esc(me.name || "")}</div>
      <div class="picked-actions">
        <button id="phrase" class="big-btn coral">QUE DIGA ALGO</button>
        ${locked ? "" : '<button id="cambiar" class="big-btn ghost">CAMBIAR</button>'}
      </div>
      ${isVip
        ? '<button id="empezar" class="big-btn gold">¡TODOS DENTRO! EMPEZAR</button>'
        : '<div class="wait-vip">Esperando a que el VIP pulse EMPEZAR…</div>'}
    </div>`;

  // big thumbnail of the chosen Couso
  const slot = root.querySelector(".picked-thumb");
  if (slot) {
    const size = pickedThumbSize();
    const thumb = me.sprite
      ? cousoThumb(me.sprite, me.color || "#888888", size, initialOf(me.name))
      : (me.sheet ? dinoThumb(me.sheet, me.tint, size) : null);
    if (thumb) slot.appendChild(thumb);
  }

  const phrase = root.querySelector("#phrase");
  if (phrase) {
    syncPhraseButton(phrase);
    phrase.addEventListener("click", () => {
      if (Date.now() < _phraseCooldownUntil) return;
      net.intent(ACTION.SAY_PHRASE, {});
      _phraseCooldownUntil = Date.now() + SAY_PHRASE_COOLDOWN_MS;
      syncPhraseButton(phrase);
    });
  }

  const cambiar = root.querySelector("#cambiar");
  if (cambiar) cambiar.addEventListener("click", () => { _forceGrid = true; rerender(); });

  const start = root.querySelector("#empezar");
  if (start) start.addEventListener("click", () => net.intent(HOST.EMPEZAR, {}));
}

function pickedThumbSize() {
  // big but always fits: ~48% of the shorter viewport side, clamped
  const vh = window.innerHeight || 700, vw = window.innerWidth || 380;
  return Math.max(150, Math.min(280, Math.round(Math.min(vw, vh) * 0.48)));
}

function syncPhraseButton(btn) {
  if (_phraseCooldownTimer) {
    clearInterval(_phraseCooldownTimer);
    _phraseCooldownTimer = null;
  }
  const tick = () => {
    const remaining = Math.ceil((_phraseCooldownUntil - Date.now()) / 1000);
    if (remaining > 0) {
      btn.disabled = true;
      btn.textContent = `ESPERA ${remaining}s`;
      return;
    }
    btn.disabled = false;
    btn.textContent = "QUE DIGA ALGO";
    if (_phraseCooldownTimer) {
      clearInterval(_phraseCooldownTimer);
      _phraseCooldownTimer = null;
    }
  };
  tick();
  if (Date.now() < _phraseCooldownUntil) _phraseCooldownTimer = setInterval(tick, 250);
}

function initialOf(name) { return (name || "?").replace(/^(el |la |the )/i, "").charAt(0).toUpperCase(); }
function esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
