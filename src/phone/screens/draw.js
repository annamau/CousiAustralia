// teeko/draw screen — the touch-draw canvas (Tee K.O. / COUSO K.O.).
// An HTML <canvas> capped at ~512px drawn with POINTER events (pointerdown/move/up
// — NOT mouse/drag; iOS Safari finger touch needs Pointer Events + touch-action:none).
// Palette of inks + 2-3 brush sizes + UNDO + LIMPIAR + a "Dame una idea" suggestion.
// LISTO exports canvas.toDataURL("image/png") → net.intent(ACTION.DRAW_DONE,{png}).
// The player draws TWICE (the server re-prompts); this screen submits ONE png/prompt.
import { store } from "../store.js";
import { ACTION } from "../../shared/protocol.js";
import { currentScreen } from "../router.js";

// the on-paper inks (comic vibe; warm, no neon) + a paper eraser-white
const INKS = ["#1c1a26", "#e2533b", "#3aa0c4", "#2e8b57", "#e0a52e", "#7c4dff", "#c2476b"];
const SIZES = [6, 14, 28]; // brush widths in canvas px
const CANVAS_PX = 512;     // cap so the PNG dataURL stays small (maxPayload-friendly)

export function renderDraw(app, data, net) {
  const { suggestion = "", seconds } = data;
  const you = store.you;

  app.innerHTML = `
    <div class="screen draw">
      ${chip(you)}
      <p class="prompt small">Dibuja algo brutal sobre Pablo. Tinta sobre papel.</p>
      <div class="draw-wrap">
        <canvas id="dw-canvas" class="draw-canvas" width="${CANVAS_PX}" height="${CANVAS_PX}"></canvas>
      </div>
      <div class="draw-tools">
        <div class="ink-row" id="dw-inks">
          ${INKS.map((c, i) => `<button class="ink ${i === 0 ? "sel" : ""}" data-color="${c}" style="--sw:${c}"></button>`).join("")}
        </div>
        <div class="size-row" id="dw-sizes">
          ${SIZES.map((s, i) => `<button class="sz ${i === 0 ? "sel" : ""}" data-size="${s}"><span style="width:${Math.min(s, 24)}px;height:${Math.min(s, 24)}px"></span></button>`).join("")}
        </div>
      </div>
      <div class="draw-actions">
        <button id="dw-idea" class="mini-btn">Dame una idea</button>
        <button id="dw-undo" class="mini-btn">Deshacer</button>
        <button id="dw-clear" class="mini-btn coral">Limpiar</button>
      </div>
      <div id="dw-idea-box" class="idea-box hidden"></div>
      <button id="dw-done" class="big-btn coral">LISTO</button>
    </div>`;

  const canvas = app.querySelector("#dw-canvas");
  const ctx = canvas.getContext("2d");
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // start on a paper-cream ground so the exported png is never transparent-on-TV
  paper();
  function paper() { ctx.fillStyle = "#fffdf7"; ctx.fillRect(0, 0, CANVAS_PX, CANVAS_PX); }

  let color = INKS[0];
  let size = SIZES[0];
  let drawing = false;
  let pid = null;
  let last = null;            // last point {x,y}
  const undoStack = [];       // ImageData snapshots, pushed at each stroke start
  const MAX_UNDO = 12;

  // map a pointer event to canvas pixel coords (canvas is CSS-scaled to fit width)
  function pt(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (CANVAS_PX / r.width),
      y: (e.clientY - r.top) * (CANVAS_PX / r.height),
    };
  }

  function pushUndo() {
    try { undoStack.push(ctx.getImageData(0, 0, CANVAS_PX, CANVAS_PX)); } catch {}
    if (undoStack.length > MAX_UNDO) undoStack.shift();
  }

  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    drawing = true; pid = e.pointerId;
    try { canvas.setPointerCapture(pid); } catch {}
    pushUndo();
    last = pt(e);
    // a dot for taps that never move
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = size;
    ctx.beginPath();
    ctx.arc(last.x, last.y, size / 2, 0, Math.PI * 2);
    ctx.fill();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!drawing) return;
    e.preventDefault();
    // NOTE: deliberately NOT using getCoalescedEvents (unsupported on iOS Safari).
    const p = pt(e);
    ctx.strokeStyle = color; ctx.lineWidth = size;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last = p;
  });

  const endStroke = (e) => {
    if (!drawing) return;
    drawing = false;
    try { canvas.releasePointerCapture(pid); } catch {}
    last = null;
  };
  canvas.addEventListener("pointerup", endStroke);
  canvas.addEventListener("pointercancel", endStroke);
  canvas.addEventListener("pointerleave", endStroke);

  // ── palette + brush selection ──
  app.querySelectorAll("#dw-inks .ink").forEach((b) => {
    b.addEventListener("click", () => {
      color = b.dataset.color;
      app.querySelectorAll("#dw-inks .ink").forEach((x) => x.classList.toggle("sel", x === b));
    });
  });
  app.querySelectorAll("#dw-sizes .sz").forEach((b) => {
    b.addEventListener("click", () => {
      size = Number(b.dataset.size);
      app.querySelectorAll("#dw-sizes .sz").forEach((x) => x.classList.toggle("sel", x === b));
    });
  });

  // ── undo / clear ──
  app.querySelector("#dw-undo").addEventListener("click", () => {
    const img = undoStack.pop();
    if (img) { try { ctx.putImageData(img, 0, 0); } catch {} }
    else { paper(); }
  });
  app.querySelector("#dw-clear").addEventListener("click", () => {
    pushUndo();
    paper();
  });

  // ── suggestion ("Dame una idea") ──
  const ideaBox = app.querySelector("#dw-idea-box");
  app.querySelector("#dw-idea").addEventListener("click", () => {
    if (!suggestion) { ideaBox.textContent = "Tú mismo: lo que más vergüenza le dé a Pablo."; }
    else { ideaBox.textContent = suggestion; }
    ideaBox.classList.remove("hidden");
  });

  // ── done → export capped PNG ──
  const done = app.querySelector("#dw-done");
  done.addEventListener("click", () => {
    if (done.disabled) return;
    // Disable IMMEDIATELY (prevents a double-tap) and show "Enviando…" right
    // away — but the REAL "¡Dibujo enviado!" lock only appears once
    // net.intent's onSent confirms actual delivery, not optimistically. A
    // real-phone reconnect blip queues + auto-replays instead of silently
    // dropping the drawing while this screen claims it was sent. (The player
    // draws TWICE per round — the server re-prompts with a fresh SCREEN.DRAW,
    // which re-mounts this whole file via the router, so this guard only ever
    // needs to cover ONE tap's lifetime, not across both drawings.)
    done.disabled = true;
    done.textContent = "Enviando…";
    const png = canvas.toDataURL("image/png");
    net.intent(ACTION.DRAW_DONE, { png }, () => {
      if (currentScreen() !== "teeko/draw") return;
      locked(app, "¡Dibujo enviado!");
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
