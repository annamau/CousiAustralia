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
import { JoinLobbyScene } from "./scenes/JoinLobbyScene.js";
import { GameLobbyScene } from "./scenes/GameLobbyScene.js";
import { TutorialScene } from "./scenes/TutorialScene.js";
import { FibbageScene } from "./scenes/FibbageScene.js";
import { SplitScene } from "./scenes/SplitScene.js";
import { QuixortScene } from "./scenes/QuixortScene.js";
import { SurviveScene } from "./scenes/SurviveScene.js";
import { BracketScene } from "./scenes/BracketScene.js";
import { TeeKoScene } from "./scenes/TeeKoScene.js";
import { ScoreboardScene } from "./scenes/ScoreboardScene.js";
import { PortalScene } from "./scenes/PortalScene.js";
import { CeremonyScene } from "./scenes/CeremonyScene.js";
import { IntroScene } from "./scenes/IntroScene.js";
import { BrokenRoomScene } from "./scenes/BrokenRoomScene.js";

// TV-local opening-trailer scene key (NOT a server phase — distinct from PHASE.INTRO,
// which is the per-game title sting). Shown once at TV boot, before the lobby.
const GAME_INTRO_KEY = "game_intro";
// P5: the mysterious broken-room start screen shown BEFORE the trailer.
const BROKEN_ROOM_KEY = "broken_room";
import { FibbageMockScene } from "./scenes/FibbageMockScene.js";
import { PauseMenu } from "./core/PauseMenu.js";
import { PHASE, SCENE, GAME, HOST } from "../shared/protocol.js";

(async () => {
  await loadFonts();
  const { app, world } = await createApp();
  enableFullscreenKey();

  // particle layer sits above scenes, inside world (so shake + scale apply)
  const fxLayer = new Container(); fxLayer.zIndex = 5000; world.addChild(fxLayer);
  const particles = new Particles(app, fxLayer);
  const ctx = { app, world, particles, audio: AudioManager };

  // Unlock + turn the music ON at the first host interaction (Chrome autoplay policy
  // blocks audio until a gesture). The cabinet's first touch IS "the party begins", so
  // we resume the context AND unmute + (re)start the current track in that same gesture —
  // otherwise music stayed silent on load until the user hit SONANDO or switched a game.
  // (Respects a deliberate prior mute: if the user muted last session we honor it.)
  const unlock = () => {
    AudioManager.unlock();
    AudioManager.startOnFirstGesture?.();
    window.removeEventListener("keydown", unlock);
    window.removeEventListener("pointerdown", unlock);
  };
  window.addEventListener("keydown", unlock); window.addEventListener("pointerdown", unlock);

  // ── TEMP look-approval route (?mock=fibbage) ──
  if (new URLSearchParams(location.search).get("mock") === "fibbage") {
    const scene = new FibbageMockScene(world);
    app.ticker.add((t) => scene.update(t.deltaMS / 1000));
    return;
  }

  const sm = new SceneManager(ctx);
  // ctx.send lets scenes (GameSelect tiles) issue host actions; set after net connects
  // P2b: SCENE.LOBBY = post-trailer JOIN screen (QR + roster + ranking).
  //       SCENE.GAME_SELECT = the board (carousel + JUGAR + preview).
  sm.register(SCENE.LOBBY, (c) => new JoinLobbyScene(c));
  sm.register(SCENE.GAME_SELECT, (c) => new LobbyScene(c));
  sm.register(SCENE.GAME_LOBBY, (c) => new GameLobbyScene(c));
  sm.register(SCENE.TUTORIAL, (c) => new TutorialScene(c));
  sm.register(SCENE.FIBBAGE, (c) => new FibbageScene(c));
  sm.register(SCENE.SPLIT, (c) => new SplitScene(c));
  sm.register(SCENE.QUIXORT, (c) => new QuixortScene(c));
  sm.register(SCENE.SURVIVE, (c) => new SurviveScene(c));
  sm.register(SCENE.BRACKET, (c) => new BracketScene(c));
  sm.register(SCENE.TEEKO, (c) => new TeeKoScene(c));
  sm.register(SCENE.SCOREBOARD, (c) => new ScoreboardScene(c));
  sm.register(SCENE.PORTAL, (c) => new PortalScene(c));
  // Phase 3 finale. NOT added to GAME_SCENES (main.js:~110) → it gets the generic black
  // wipe-in transition, and its payload arrives via the onSettled→onTV replay path
  // (which CeremonyScene reads in BOTH enter() and onTV()).
  sm.register(SCENE.CEREMONY, (c) => new CeremonyScene(c));

  // single per-frame heartbeat: our tween engine + shake + particles + scene idle.
  // (We use our own Tweens, not GSAP — GSAP's ticker is frozen in this bundle.)
  // While the Esc pause menu is open, the WORLD freezes as a still frame (no
  // countdown drain, no shake, no particles, no scene idle, no game tweens).
  // The pause menu's own tweens opt into ignorePause so it can still open/close.
  // `pauseRef` is a late-bound handle: the menu is constructed further down.
  let pauseRef = null;
  app.ticker.add((t) => {
    const dt = Math.min(t.deltaMS / 1000, 0.05); // clamp huge frames (tab refocus)
    const paused = !!pauseRef?.visible;
    Tweens.setPaused(paused);
    Tweens.update(dt);
    if (paused) return; // freeze-frame behind the Esc menu
    Shake.update(dt, world);
    particles.update(dt);
    sm.update(dt);
  });

  // Boot chain: BrokenRoom (mystery door) → trailer → join-lobby.
  // A server PHASE/TV message arriving during either opening scene is cached by
  // lastTV and replayed once the lobby settles, so nothing is lost.
  let _introDone = false;
  const goLobby = () => { if (_introDone) return; _introDone = true; sm.goTo(SCENE.LOBBY, {}); };
  const goIntro = () => sm.goTo(GAME_INTRO_KEY, {});   // START button → the trailer
  sm.register(BROKEN_ROOM_KEY, (c) => new BrokenRoomScene(c, goIntro));
  sm.register(GAME_INTRO_KEY, (c) => new IntroScene(c, goLobby));
  await sm.goTo(BROKEN_ROOM_KEY, {});   // ← the FIRST scene now (was GAME_INTRO_KEY)

  function keyFor(phase, game) {
    return (phase === PHASE.GAME || phase === PHASE.INTRO) && game ? game : phase;
  }

  // cache the latest TV payload per scene key so a payload that arrives DURING a
  // scene's entry transition isn't lost — replay it once the scene has entered.
  const lastTV = new Map(); // sceneKey -> data
  // after ANY scene swap settles, replay the latest cached TV payload for it (covers
  // payloads that arrived mid-swap and back-to-back phase msgs that re-queue the swap).
  sm.onSettled = (key) => { const pending = lastTV.get(key); if (pending) applyTV(key, pending); };
  function applyTV(sceneKey, data) {
    if (sceneKey === SCENE.LOBBY) {
      if (data.qr) sm.current?.setQR?.(data.qr);
      if (data.code) sm.current?.setCode?.(data.code);
      if (data.players) sm.current?.setRoster?.(data.players);
      // P2b: forward cumulative night standings to JoinLobbyScene
      if (data.standings) sm.current?.setStandings?.(data.standings);
    } else {
      sm.onTV(data);
    }
  }

  // Did the TV connect to a night that's ALREADY UNDERWAY? (a mid-night reload of the
  // big screen). If so we must NOT replay the broken-room/trailer cabinet intro — jump
  // straight to the live scene so no game/lobby state is lost. The cabinet intro plays
  // ONLY on a genuine COLD boot: PHASE.LOBBY with zero players joined. The moment anyone
  // has joined (or any later phase), a reload resumes in place — no repeated door anim.
  let _resumed = false;
  let _livePhase = null;
  let _liveGame = null;
  // ctx.send must be set BEFORE onWelcome may need it (for the resume prompt).
  // We assign it here (not after net.connect()) so the first onWelcome can already use it.
  ctx.send = (action, payload) => net.send("c2s/host", { action, payload });

  const net = new TvNet({
    onWelcome: (d) => {
      const snap = d.snapshot;
      const onIntro = sm.current?.key === BROKEN_ROOM_KEY || sm.current?.key === GAME_INTRO_KEY;

      // DYNAMIC crash-recovery (no prompt): the server auto-hydrates a fresh (<30 min)
      // snapshot at boot, so a mid-party restart arrives here with the LIVE resumed
      // phase → jump straight to that scene. A cold/stale boot arrives in LOBBY with no
      // players → fall through to the normal broken-room start. (The host can still
          // reset a live night via the TV pause menu's "Empezar de cero" button.)
      sm.current?.onWelcome?.(d);
      if (snap) {
        if (snap.phase) {
          _livePhase = snap.phase;
          _liveGame = snap.game || null;
        }
        const joined = snap.roster?.players?.length || 0;
        const nightUnderway = (snap.phase && snap.phase !== PHASE.LOBBY) || joined > 0;
        if (nightUnderway) {
          _resumed = true;
          _introDone = true; // neutralize the trailer's one-shot goLobby
          const key = keyFor(snap.phase || PHASE.LOBBY, snap.game);
          // A reconnect can happen while the TV is showing a stale board or old game.
          // Trust the server snapshot and realign the visible scene immediately.
          if (key !== sm.current?.key || onIntro) sm.goTo(key, snap.state || {}, { transition: false });
        }
      }

      if (d.snapshot?.roster) sm.current?.setRoster?.(d.snapshot.roster.players);
      if (d.roomCode) sm.current?.setCode?.(d.roomCode);
    },
    onRoster: (d) => sm.current?.setRoster?.(d.players),
    onPhase: (d) => {
      // While the opening scenes (broken-room or trailer) are on screen, don't let a
      // server phase (the lobby refresh) swap the scene out from under them. The
      // payload is cached by lastTV/onTV below and replays once the lobby settles.
      if (sm.current?.key === GAME_INTRO_KEY || sm.current?.key === BROKEN_ROOM_KEY) return;
      const key = keyFor(d.phase, d.game);
      // Starting a new run of the SAME game sends PHASE.INTRO with the same scene key
      // as the old running game. Recreate the scene so old sub-state visuals do not
      // remain underneath the new run.
      const restartSameGameScene = key === sm.current?.key && d.phase === PHASE.INTRO &&
        d.game === _liveGame && _livePhase !== PHASE.INTRO;
      if (key !== sm.current?.key || restartSameGameScene) {
        // The per-game gameplay scenes play their OWN themed box-morph reveal in
        // enter(); skip the generic black wipe for them so the reveal is visible.
        const GAME_SCENES = new Set([SCENE.FIBBAGE, SCENE.SPLIT, SCENE.QUIXORT, SCENE.SURVIVE, SCENE.BRACKET, SCENE.TEEKO]);
        const transition = !GAME_SCENES.has(key);
        sm.goTo(key, d.state, { transition });
      } else {
        sm.onPhase(d.state);
      }
      _livePhase = d.phase;
      _liveGame = d.game || null;
    },
    onTV: (scene, data) => {
      lastTV.set(scene, data); // cache so onSettled can replay after a swap
      // apply immediately only if that scene is already current (not mid-swap)
      if (sm.current?.key === scene) applyTV(scene, data);
    },
    onCue: (cue, args) => sm.onCue(cue, args),
    onError: (d) => console.warn("server error:", d),
  });
  net.connect();

  // let scenes issue host actions (GameSelect tiles, etc.)
  ctx.send = (action, payload) => net.send("c2s/host", { action, payload });

  // Escape pause menu — a TV overlay above all scenes
  const pause = new PauseMenu(ctx.send);
  pauseRef = pause; // ticker freeze-frame gate (declared next to the heartbeat above)
  world.sortableChildren = true;
  pause.zIndex = 99999;
  world.addChild(pause);
  // ONE menu: the Esc PauseMenu is the only overlay (nav + EMPEZAR DE CERO + SONIDO:
  // mute/music vol/SFX vol/credits). The old separate SettingsPanel + the board's ⚙
  // AJUSTES card were removed — everything lives here now.
  // RESUME everything whenever the pause menu closes — by Esc, by SEGUIR, or by clicking
  // OUTSIDE the card. (Previously resume only ran on the Esc key, so clicking out left
  // the game/music/video frozen.) close() fires this once.
  pause._onClose = () => {
    Tweens.setPaused(false);
    AudioManager.resumeAll();
    ctx.send(HOST.RESUME, {});
    sm.current?.onPause?.(false);
  };

  // "Empezar de cero" now lives in the Esc pause menu (two-tap confirm →
  // HOST.NEW_NIGHT: reset scores/coins, unlock character picks, return to the join lobby).
  // P2b: SCENE.LOBBY is now the join screen; SCENE.GAME_SELECT is the board.
  // Both are treated as "on the board" for the pause-menu context so Escape shows
  // the right controls from either pre-game screen.
  const BOARD_KEYS = new Set([SCENE.LOBBY, SCENE.GAME_SELECT]);
  const isBoard = () => BOARD_KEYS.has(sm.current?.key);
  // Return-to-selection appears only during real game flow, not the local cabinet
  // intro/trailer or the final ceremony.
  const RETURNABLE_KEYS = new Set([
    SCENE.GAME_LOBBY, SCENE.TUTORIAL, SCENE.SCOREBOARD, SCENE.PORTAL,
    ...Object.values(GAME),
  ]);
  const canReturnToGameSelection = () => RETURNABLE_KEYS.has(sm.current?.key);

  // Fullscreen toggle (F). Entering fullscreen LOCKS the Escape key to the page
  // (Keyboard Lock API) so a single Esc opens the pause menu instead of the browser
  // exiting fullscreen. To EXIT fullscreen the host presses F again (or holds Esc,
  // which the browser still honors as the fullscreen-exit gesture).
  const toggleFullscreen = () => {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      try { navigator.keyboard?.unlock?.(); } catch {}
      (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
    } else {
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      Promise.resolve(req?.call(el)).then(() => {
        // lock Escape so it reaches the page (→ pause menu) instead of exiting fullscreen
        try { navigator.keyboard?.lock?.(["Escape"]); } catch {}
      }).catch(() => {});
    }
  };

  // host keyboard controls (the TV is the host surface)
  window.addEventListener("keydown", (e) => {
    if (e.key === "f" || e.key === "F") { toggleFullscreen(); return; }
    if (e.key === "Escape") {
      const wasOpen = pause.visible;
      pause.toggle({ onBoard: isBoard(), inGame: canReturnToGameSelection() });
      // Opening Esc FREEZES the whole moment: music, the server game-timers (HOST.PAUSE),
      // and the current scene's video (scene.onPause). RESUMING is handled by the menu's
      // _onClose hook so it fires on EVERY close path (Esc, SEGUIR, click-outside).
      if (!wasOpen) { Tweens.setPaused(true); AudioManager.pauseAll(); ctx.send(HOST.PAUSE, {}); sm.current?.onPause?.(true); }
      return;
    }
    if (pause.visible) return; // menu open swallows hotkeys
    if (e.key === "s" || e.key === "S") ctx.send(HOST.START_GAME, {});
    // P3 keyboard backup: ArrowUp/Down move the board highlight via HOST.BOARD_NAV;
    // Enter picks the highlighted game via HOST.BOARD_PICK.
    // These converge on room.boardIndex (same as the VIP phone path) so the TV and
    // phone stay in sync. The host socket is trusted — no isPablo check needed here.
    else if (e.key === "ArrowUp") ctx.send(HOST.BOARD_NAV, { dir: "up" });
    else if (e.key === "ArrowDown") ctx.send(HOST.BOARD_NAV, { dir: "down" });
    else if (e.key === "Enter") ctx.send(HOST.BOARD_PICK, {});
    // 1-6 = direct PICK_GAME by index (TV-keyboard backup, same as before)
    else if (e.key === "1") ctx.send(HOST.PICK_GAME, { game: GAME.FIBBAGE });
    else if (e.key === "2") ctx.send(HOST.PICK_GAME, { game: GAME.SPLIT });
    else if (e.key === "3") ctx.send(HOST.PICK_GAME, { game: GAME.QUIXORT });
    else if (e.key === "4") ctx.send(HOST.PICK_GAME, { game: GAME.SURVIVE });
    else if (e.key === "5") ctx.send(HOST.PICK_GAME, { game: GAME.BRACKET });
    else if (e.key === "6") ctx.send(HOST.PICK_GAME, { game: GAME.TEEKO });
    else if (e.key === "n" || e.key === "N") ctx.send(HOST.NEXT, {});
    else if (e.key === "b" || e.key === "B") ctx.send(HOST.ADD_BOT, {}); // +CPU bot (solo/duo test)
    else if (e.key === "m" || e.key === "M") {
      // toggle master mute (audio boots MUTED by default while developing)
      const muted = AudioManager.toggleMute();
      console.log(`[audio] ${muted ? "MUTED" : "unmuted"} (press M to toggle)`);
    }
  });

  // P4 E2E hook: report the live game scene's active display font (data-driven from
  // its theme, stored as scene._themeDisplay on construct) so a test can assert the
  // requested font is the one actually in use. null when no game scene is active.
  window.__despedida = {
    app, net, sm, audio: AudioManager, send: ctx.send, Tweens, pause,
    currentFont: () => sm.current?._themeDisplay ?? null,
  };
})();
