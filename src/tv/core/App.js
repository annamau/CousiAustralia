// PixiJS 8 app bootstrap + design-space world scaling. (TV_ENGINE_SPEC §1)
// Verified against installed pixi.js 8.19: async `app.init`, capped resolution.
import { Application, Container } from "pixi.js";

export const DESIGN = { w: 1920, h: 1080 };

export async function createApp() {
  const app = new Application();
  await app.init({
    preference: "webgl",
    background: "#0a0a0f",
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2), // cap at 2 (4K filter cost)
    powerPreference: "high-performance",
    resizeTo: window,
  });
  document.getElementById("stage").appendChild(app.canvas);

  // Everything lives under `world`, authored at 1920x1080 and scaled to fit.
  const world = new Container();
  world.sortableChildren = true;
  app.stage.addChild(world);

  function layout() {
    const s = Math.min(app.renderer.width / DESIGN.w, app.renderer.height / DESIGN.h);
    world.scale.set(s);
    world.x = (app.renderer.width - DESIGN.w * s) / 2;
    world.y = (app.renderer.height - DESIGN.h * s) / 2;
  }
  layout();
  app.renderer.on("resize", layout);
  window.addEventListener("fullscreenchange", layout);

  return { app, world };
}

export function enableFullscreenKey() {
  window.addEventListener("keydown", (e) => {
    if (e.key === "f" || e.key === "F") {
      const el = document.documentElement;
      (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
      const hint = document.getElementById("fshint");
      if (hint) hint.style.display = "none";
    }
  });
}
