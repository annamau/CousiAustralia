// Phone entry: boot net + router, wire S2C → screens. (P0)
import { Net } from "./net.js";
import { store } from "./store.js";
import { mount, currentScreen, showToast } from "./router.js";
import { PHASE } from "../shared/protocol.js";

const net = new Net();

net.on({
  welcome: (d) => {
    if (d.you) {
      store.you = d.you;
      if (d.snapshot) { store.phase = d.snapshot.phase; store.game = d.snapshot.game; if (d.snapshot.roster) store.roster = d.snapshot.roster; }
      // joined (or resumed): if a per-player prompt exists, the server will send it;
      // otherwise show lobby (in LOBBY phase) or waiting.
      if (d.snapshot?.prompt) {
        mount(d.snapshot.prompt.screen, d.snapshot.prompt.data, net);
      } else if (store.phase === PHASE.LOBBY) {
        mount("lobby", {}, net);
      } else {
        mount("waiting", {}, net);
      }
    } else {
      // not joined yet → join screen
      if (d.snapshot?.roster) store.roster = d.snapshot.roster;
      mount("join", {}, net);
    }
  },
  prompt: (screen, data) => { mount(screen, data, net); },
  phase: (d) => {
    store.phase = d.phase; store.game = d.game;
    // if we're a joined player with no active prompt, park on lobby/waiting
    if (store.you) {
      if (d.phase === PHASE.LOBBY) { if (currentScreen() !== "lobby") mount("lobby", {}, net); }
      // other phases: the game module pushes a PROMPT; until then waiting is fine
    }
  },
  roster: (d) => {
    store.roster = d;
    // refresh your own chip data
    if (store.you) {
      const me = d.players.find((p) => p.id === store.you.id);
      if (me) store.you = me;
    }
    // re-render lobby/waiting live as the roster changes
    const cur = currentScreen();
    if (cur === "lobby") mount("lobby", {}, net);
    else if (cur === "waiting") mount("waiting", {}, net);
  },
  cue: () => {},
  error: (d) => {
    showToast(d.message || "Error");
    // re-enable the join button if we were on join
    const app = document.getElementById("app");
    if (currentScreen() === "join" && app._resetJoin) { app._resetJoin(); app._showJoinErr?.(d.message || "Error"); }
    if (d.code === "bad_token") mount("join", {}, net);
  },
});

mount("join", {}, net); // initial paint before socket opens
net.connect();

window.__despedida = { net, store };
