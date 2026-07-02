// teeko/build screen — assemble a shirt from the DEALT pieces (Tee K.O. / COUSO K.O.).
// The server deals you ARTS (other players' drawings as PNG dataURLs) + SLOGANS (text)
// — Sattolo-style so nobody only gets their own material. Two independent carousels
// drive a live shirt preview that mirrors TeeKoScene's _shirtCard silhouette
// (collar/print/slogan), so the phone preview matches what the TV later renders.
// WHAT YOU SEE IS WHAT YOU SEND: the currently-shown item in each carousel IS the
// selection (no extra tap-to-pick step — that hidden gate made CONFIRMAR silently
// no-op and read as "my shirt reset"). CONFIRMAR is live from the first paint and
// the FIRST tap sends → net.intent(ACTION.BUILD_SHIRT,{artId,sloganId}).
import { store } from "../store.js";
import { ACTION } from "../../shared/protocol.js";
import { currentScreen } from "../router.js";

export function renderBuild(app, data, net) {
  const { arts = [], slogans = [] } = data;
  const you = store.you;

  app.innerHTML = `
    <div class="screen build">
      ${chip(you)}
      <p class="prompt small">Monta la camiseta más bestia: un dibujo + un eslogan.</p>

      <div class="shirt-preview" id="bp-preview">
        <svg viewBox="0 0 200 220" class="shirt-svg" preserveAspectRatio="xMidYMid meet">
          <path class="shirt-body" d="M 70 10
            L 24 34 L 42 76 L 62 64
            L 62 200 Q 62 206 68 206 L 132 206 Q 138 206 138 200 L 138 64
            L 158 76 L 176 34 L 130 10
            A 30 22 0 0 1 70 10 Z"/>
        </svg>
        <div class="shirt-print" id="bp-print"></div>
        <p class="shirt-slogan" id="bp-slogan"></p>
      </div>

      <div class="carousel" id="bp-arts">
        <p class="build-sub">DIBUJOS <span class="build-count"></span></p>
        <div class="car-row">
          <button class="car-arrow" data-dir="-1" aria-label="anterior dibujo">‹</button>
          <button class="car-card art-card sel" type="button">
            <img src="" alt="dibujo" draggable="false">
          </button>
          <button class="car-arrow" data-dir="1" aria-label="siguiente dibujo">›</button>
        </div>
      </div>

      <div class="carousel" id="bp-slogans">
        <p class="build-sub">ESLÓGANES <span class="build-count"></span></p>
        <div class="car-row">
          <button class="car-arrow" data-dir="-1" aria-label="anterior eslogan">‹</button>
          <button class="car-card slogan-card sel" type="button"></button>
          <button class="car-arrow" data-dir="1" aria-label="siguiente eslogan">›</button>
        </div>
      </div>

      <button id="bp-done" class="big-btn coral">CONFIRMAR</button>
    </div>`;

  let artId = null, sloganId = null;

  const done = app.querySelector("#bp-done");
  const printEl = app.querySelector("#bp-print");
  const sloganEl = app.querySelector("#bp-slogan");

  // The shown item IS the selection — browsing (arrows or tapping the card to
  // cycle forward) moves both the preview AND the selection together, so the
  // player can never be looking at one shirt and accidentally send another.
  function makeCarousel(root, items, { onShow, cardClass }) {
    let idx = 0;
    const card = root.querySelector(`.${cardClass}`);
    const count = root.querySelector(".build-count");
    const arrows = root.querySelectorAll(".car-arrow");

    function paint() {
      onShow(items[idx]);
      count.textContent = items.length ? `${idx + 1}/${items.length}` : "";
      arrows.forEach((b) => (b.disabled = items.length < 2));
    }

    arrows.forEach((b) => {
      b.addEventListener("click", () => {
        if (!items.length) return;
        idx = (idx + Number(b.dataset.dir) + items.length) % items.length;
        paint();
      });
    });

    // tapping the card itself also advances (a natural "next" gesture on touch)
    card.addEventListener("click", () => {
      if (items.length < 2) return;
      idx = (idx + 1) % items.length;
      paint();
    });

    paint();
  }

  makeCarousel(app.querySelector("#bp-arts"), arts, {
    cardClass: "art-card",
    onShow: (a) => {
      artId = a?.id || null;
      const img = app.querySelector("#bp-arts img");
      img.src = a?.png || "";
      printEl.style.backgroundImage = a?.png ? `url("${a.png}")` : "none";
    },
  });

  makeCarousel(app.querySelector("#bp-slogans"), slogans, {
    cardClass: "slogan-card",
    onShow: (s) => {
      sloganId = s?.id || null;
      app.querySelector("#bp-slogans .slogan-card").textContent = s?.text || "";
      sloganEl.textContent = s?.text ? `"${s.text}"` : "";
    },
  });

  done.addEventListener("click", () => {
    if (done.disabled) return;
    // Disable IMMEDIATELY (prevents a double-tap from firing twice) and show
    // "Enviando…" right away — the "¡Camiseta enviada!" lock screen appears
    // once net.intent's onSent confirms the socket actually delivered it. A
    // real-phone reconnect blip queues the intent for automatic replay (see
    // net.js) instead of silently dropping it while this screen claims success.
    // artId/sloganId may be null in a degenerate empty-hand case — the server
    // falls back to the first dealt piece, so we still send rather than trap
    // the player on a screen with nothing to pick.
    done.disabled = true;
    done.textContent = "Enviando…";
    net.intent(ACTION.BUILD_SHIRT, { artId, sloganId }, () => {
      // Guard: if the player's already been moved to a different screen by the
      // time this confirms (a queued send that landed after a reconnect, while
      // a later server push already advanced them), don't clobber it.
      if (currentScreen() !== "teeko/build") return;
      locked(app, "¡Camiseta enviada!");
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
