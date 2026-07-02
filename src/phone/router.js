// Screen router (SERVER_PHONE_SPEC §8.1): a flat map screen → render(container,data,net).
// Exactly one screen mounted at a time (one task per screen).
import { renderJoin } from "./screens/join.js";
import { renderLobby } from "./screens/lobby.js";
import { renderWaiting } from "./screens/waiting.js";
import { renderTextEntry } from "./screens/textEntry.js";
import { renderVote } from "./screens/vote.js";
import { renderLikeOptions } from "./screens/likeOptions.js";
import { renderVoteBinary } from "./screens/voteBinary.js";
import { renderCharacterSelect } from "./screens/characterSelect.js";
import { renderReorder } from "./screens/reorder.js";
import { renderBet } from "./screens/bet.js";
import { renderTieBreaker } from "./screens/tieBreaker.js";
import { renderDraw } from "./screens/draw.js";
import { renderBuild } from "./screens/build.js";
import { renderSlogan } from "./screens/slogan.js";
import { renderRemote } from "./screens/remote.js";

const SCREENS = {
  join: renderJoin,
  lobby: renderLobby,
  waiting: renderWaiting,
  wait: renderWaiting, // server SCREEN.WAIT → the waiting screen
  game_select_remote: renderRemote, // P3: VIP TV-remote for the board
  character_select: renderCharacterSelect,
  text_entry: renderTextEntry,
  vote: renderVote,
  like_options: renderLikeOptions,
  vote_binary: renderVoteBinary,
  "quixort/reorder": renderReorder,
  "bracket/bet": renderBet,
  "bracket/tie_breaker": renderTieBreaker,
  "teeko/draw": renderDraw,
  "teeko/build": renderBuild,
  "teeko/slogan": renderSlogan,
};

let _current = null;

export function mount(screen, data, net) {
  const app = document.getElementById("app");
  const fn = SCREENS[screen] || SCREENS.waiting;
  if (_current === screen && (screen === "join")) {
    // re-mounting join (e.g. on error) is fine; otherwise avoid needless churn
  }
  app.innerHTML = "";
  _current = screen;
  fn(app, data || {}, net);
}

export function currentScreen() { return _current; }

export function showToast(message) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.remove("hidden");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add("hidden"), 3200);
}
