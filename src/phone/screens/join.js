// Join screen (SERVER_PHONE_SPEC §7.2): name + code (?r= prefill), "¡ENTRAR!".
import { ls, KEYS } from "../net.js";

export function renderJoin(app, data, net) {
  const params = new URLSearchParams(location.search);
  const prefillCode = (params.get("r") || ls.get(KEYS.K_ROOM) || "").toUpperCase();
  const lastName = ls.get(KEYS.K_NAME) || "";

  app.innerHTML = `
    <div class="screen join">
      <h1 class="brand brand-fabio">The <span>F.A.B.I.O</span><br>of one Pablo<br><span class="brand-sub">The Game</span></h1>
      <p class="tag">Entra desde el móvil para despedir a Couso como se merece</p>
      <label class="fld">
        <span>Tu nombre</span>
        <input id="j-name" type="text" maxlength="14" inputmode="text"
               autocomplete="off" autocapitalize="words" placeholder="¿Cómo te llamas?"
               value="${escapeAttr(lastName)}" />
      </label>
      <label class="fld ${prefillCode ? "prefilled" : ""}">
        <span>Código de sala</span>
        <input id="j-code" type="text" maxlength="4" inputmode="text"
               autocomplete="off" autocapitalize="characters" placeholder="ABCD"
               value="${escapeAttr(prefillCode)}" />
      </label>
      <button id="j-go" class="big-btn">¡ENTRAR!</button>
      <p id="j-err" class="err hidden"></p>
    </div>`;

  const nameEl = app.querySelector("#j-name");
  const codeEl = app.querySelector("#j-code");
  const errEl = app.querySelector("#j-err");
  const goBtn = app.querySelector("#j-go");

  codeEl.addEventListener("input", () => { codeEl.value = codeEl.value.toUpperCase().slice(0, 4); });

  function showErr(msg) { errEl.textContent = msg; errEl.classList.remove("hidden"); }

  function go() {
    const name = nameEl.value.trim();
    const code = codeEl.value.trim().toUpperCase();
    if (!name) return showErr("Pon tu nombre.");
    if (code.length !== 4) return showErr("El código tiene 4 letras.");
    errEl.classList.add("hidden");
    goBtn.disabled = true;
    goBtn.textContent = "Entrando…";
    net.join(name, code);
  }
  goBtn.addEventListener("click", go);
  nameEl.addEventListener("keydown", (e) => { if (e.key === "Enter") codeEl.focus(); });
  codeEl.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });

  // expose a way for net error handler to re-enable
  app._resetJoin = () => { goBtn.disabled = false; goBtn.textContent = "¡ENTRAR!"; };
  app._showJoinErr = showErr;
}

function escapeAttr(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
