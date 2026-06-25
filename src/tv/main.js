// TV entry: boot Pixi, connect to the server, render the lobby. (P0)
// P1 swaps the single LobbyScene for the full SceneManager + themes.
import { createApp, enableFullscreenKey } from "./core/App.js";
import { loadFonts } from "./core/fonts.js";
import { TvNet } from "./core/net.js";
import { LobbyScene } from "./scenes/LobbyScene.js";
import { FibbageMockScene } from "./scenes/FibbageMockScene.js";
import { SCENE } from "../shared/protocol.js";

(async () => {
  await loadFonts(); // bundled OFL fonts ready before Pixi draws text
  const { app, world } = await createApp();
  enableFullscreenKey();

  // TEMP look-approval route (?mock=fibbage) — static world, no server. Removed in P6.
  const mock = new URLSearchParams(location.search).get("mock");
  if (mock === "fibbage") {
    const scene = new FibbageMockScene(world);
    app.ticker.add((ticker) => scene.update(ticker.deltaMS / 1000));
    return;
  }

  const lobby = new LobbyScene(world);
  app.ticker.add((ticker) => {
    const dt = ticker.deltaMS / 1000;
    lobby.update?.(dt);
  });

  const net = new TvNet({
    onWelcome: (d) => {
      lobby.setCode(d.roomCode);
      if (d.snapshot?.roster) lobby.setRoster(d.snapshot.roster.players);
    },
    onRoster: (d) => lobby.setRoster(d.players),
    onPhase: () => {},
    onTV: (scene, data) => {
      if (scene === SCENE.LOBBY) {
        if (data.qr) lobby.setQR(data.qr);
        if (data.code) lobby.setCode(data.code);
        if (data.players) lobby.setRoster(data.players);
      }
    },
    onCue: () => {},
    onError: (d) => console.warn("server error:", d),
  });
  net.connect();

  // expose for debugging
  window.__despedida = { app, net, lobby };
})();
