// Animated, recolored dino thumbnail on a <canvas> (phone-side, no Pixi).
// Loads the 576×24 sheet, plays the idle loop, applies a multiply tint. (24×24 frames)
import { DINO_ANIM, DINO_FRAME } from "../../shared/characters.js";

const sheetCache = new Map(); // url -> HTMLImageElement (loaded)

function loadSheet(sheet) {
  const url = `/assets/characters/dino_${sheet}.png`;
  if (sheetCache.has(url)) return sheetCache.get(url);
  const img = new Image();
  const p = new Promise((res) => { img.onload = () => res(img); img.onerror = () => res(null); });
  img.src = url;
  sheetCache.set(url, p);
  return p;
}

/** Returns a <canvas> that animates the idle dino, tinted. size = display px. */
export function dinoThumb(sheet, tint = "#ffffff", size = 96, anim = "idle") {
  const canvas = document.createElement("canvas");
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = size * dpr; canvas.height = size * dpr;
  canvas.style.width = size + "px"; canvas.style.height = size + "px";
  canvas.style.imageRendering = "pixelated";
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const frames = DINO_ANIM[anim] || DINO_ANIM.idle;
  let i = 0, raf = 0, last = 0;
  const FPS = 8;

  Promise.resolve(loadSheet(sheet)).then((img) => {
    if (!img) return;
    // pre-tint: draw the sheet to an offscreen, multiply-tint if tint != white
    let src = img;
    if (tint && tint.toLowerCase() !== "#ffffff") {
      const off = document.createElement("canvas");
      off.width = img.width; off.height = img.height;
      const octx = off.getContext("2d");
      octx.imageSmoothingEnabled = false;
      octx.drawImage(img, 0, 0);
      octx.globalCompositeOperation = "multiply";
      octx.fillStyle = tint;
      octx.fillRect(0, 0, off.width, off.height);
      // keep only the dino's alpha (multiply painted the transparent areas too)
      octx.globalCompositeOperation = "destination-in";
      octx.drawImage(img, 0, 0);
      src = off;
    }
    const draw = (t) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 1000 / FPS) return;
      last = t;
      const f = frames[i % frames.length]; i++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(src, f * DINO_FRAME, 0, DINO_FRAME, DINO_FRAME, 0, 0, canvas.width, canvas.height);
    };
    raf = requestAnimationFrame(draw);
  });

  canvas._stop = () => cancelAnimationFrame(raf);
  return canvas;
}
