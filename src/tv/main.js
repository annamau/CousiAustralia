// TV entry: boot Pixi + engine, connect, drive scenes from server messages.
import { Container } from "pixi.js";
import { createApp, enableFullscreenKey, DESIGN } from "./core/App.js";
import { Tweens } from "./core/tween.js";
import { loadFonts } from "./core/fonts.js";
import { TvNet } from "./core/net.js";
import { Shake } from "./core/Shake.js";
import { Particles } from "./core/Particles.js";
import { SceneManager } from "./core/SceneManager.js";
import { AudioManager } from "./audio/AudioManager.js";
import { LobbyScene } from "./scenes/LobbyScene.js";
import { FibbageScene } from "./scenes/FibbageScene.js";
import { SplitScene } from "./scenes/SplitScene.js";
import { QuixortScene } from "./scenes/QuixortScene.js";
import { SurviveScene } from "./scenes/SurviveScene.js";
import { ScoreboardScene } from "./scenes/ScoreboardScene.js";
import { PortalScene } from "./scenes/PortalScene.js";
import { FibbageMockScene } from "./scenes/FibbageMockScene.js";
import { PHASE, SCENE, GAME, HOST } from "../shared/protocol.js";

(async () => {
  await loadFonts();
  const { app, world } = await createApp();
  enableFullscreenKey();

  // particle layer sits above scenes, inside world (so shake + scale apply)
  const fxLayer = new Container(); fxLayer.zIndex = 5000; world.addChild(fxLayer);
  const particles = new Particles(app, fxLayer);
  const ctx = { app, world, particles, audio: AudioManager };

  // unlock audio on first host interaction (Chrome autoplay policy)
  const unlock = () => { AudioManager.unlock(); window.removeEventListener("keydown", unlock); window.removeEventListener("pointerdown", unlock); };
  window.addEventListener("keydown", unlock); window.addEventListener("pointerdown", unlock);

  // ── TEMP look-approval route (?mock=fibbage) ──
  if (new URLSearchParams(location.search).get("mock") === "fibbage") {
    const scene = new FibbageMockScene(world);
    app.ticker.add((t) => scene.update(t.deltaMS / 1000));
    return;
  }

  const sm = new SceneManager(ctx);
  // ctx.send lets scenes (GameSelect tiles) issue host actions; set after net connects
  // the board IS both the initial lobby AND the between-games selection
  sm.register(SCENE.LOBBY, (c) => new LobbyScene(c));
  sm.register(SCENE.GAME_SELECT, (c) => new LobbyScene(c));
  sm.register(SCENE.FIBBAGE, (c) => new FibbageScene(c));
  sm.register(SCENE.SPLIT, (c) => new SplitScene(c));
  sm.register(SCENE.QUIXORT, (c) => new QuixortScene(c));
  sm.register(SCENE.SURVIVE, (c) => new SurviveScene(c));
  sm.register(SCENE.SCOREBOARD, (c) => new ScoreboardScene(c));
  sm.register(SCENE.PORTAL, (c) => new PortalScene(c));

  // single per-frame heartbeat: our tween engine + shake + particles + scene idle.
  // (We use our own Tweens, not GSAP — GSAP's ticker is frozen in this bundle.)
  app.ticker.add((t) => {
    const dt = Math.min(t.deltaMS / 1000, 0.05); // clamp huge frames (tab refocus)
    Tweens.update(dt);
    Shake.update(dt, world);
    particles.update(dt);
    sm.update(dt);
  });

  // start on the lobby immediately (server WELCOME refreshes it)
  await sm.goTo(SCENE.LOBBY, {});

  function keyFor(phase, game) {
    return (phase === PHASE.GAME || phase === PHASE.INTRO) && game ? game : phase;
  }

  // cache the latest TV payload per scene key so a payload that arrives DURING a
  // scene's entry transition isn't lost — replay it once the scene has entered.
  const lastTV = new Map(); // sceneKey -> data
  function applyTV(sceneKey, data) {
    if (sceneKey === SCENE.LOBBY) {
      if (data.qr) sm.current?.setQR?.(data.qr);
      if (data.code) sm.current?.setCode?.(data.code);
      if (data.players) sm.current?.setRoster?.(data.players);
    } else {
      sm.onTV(data);
    }
  }

  const net = new TvNet({
    onWelcome: (d) => {
      sm.current?.onWelcome?.(d);
      if (d.snapshot?.roster) sm.current?.setRoster?.(d.snapshot.roster.players);
      if (d.roomCode) sm.current?.setCode?.(d.roomCode);
    },
    onRoster: (d) => sm.current?.setRoster?.(d.players),
    onPhase: (d) => {
      const key = keyFor(d.phase, d.game);
      if (key !== sm.current?.key) {
        sm.goTo(key, d.state, { transition: true }).then(() => {
          // replay any TV payload that arrived for this scene during the swap
          const pending = lastTV.get(sm.current?.key);
          if (pending) applyTV(sm.current.key, pending);
        });
      } else {
        sm.onPhase(d.state);
      }
    },
    onTV: (scene, data) => {
      lastTV.set(scene, data); // cache for replay
      // only apply now if the matching scene is already current (not mid-swap)
      if (sm.current?.key === scene || (scene === SCENE.LOBBY && sm.current?.key === SCENE.LOBBY)) {
        applyTV(scene, data);
      }
    },
    onCue: (cue, args) => sm.onCue(cue, args),
    onError: (d) => console.warn("server error:", d),
  });
  net.connect();

  // let scenes issue host actions (GameSelect tiles, etc.)
  ctx.send = (action, payload) => net.send("c2s/host", { action, payload });

  // host keyboard controls (the TV is the host surface)
  window.addEventListener("keydown", (e) => {
    if (e.key === "s" || e.key === "S") ctx.send(HOST.START_GAME, {});
    else if (e.key === "1") ctx.send(HOST.PICK_GAME, { game: GAME.FIBBAGE });
    else if (e.key === "2") ctx.send(HOST.PICK_GAME, { game: GAME.SPLIT });
    else if (e.key === "3") ctx.send(HOST.PICK_GAME, { game: GAME.QUIXORT });
    else if (e.key === "4") ctx.send(HOST.PICK_GAME, { game: GAME.SURVIVE });
    else if (e.key === "n" || e.key === "N") ctx.send(HOST.NEXT, {});
    else if (e.key === "Escape") ctx.send(HOST.SKIP, {});
  });

  window.__despedida = { app, net, sm, audio: AudioManager, send: ctx.send, Tweens };
})();
