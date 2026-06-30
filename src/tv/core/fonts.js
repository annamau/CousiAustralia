// Load bundled OFL fonts for the TV before Pixi renders text (else it falls back to
// a system font and the look breaks). Uses the CSS @font-face + document.fonts.ready,
// plus explicit FontFace loads for the display families we draw immediately.
import "../../shared/fonts.css";
import { FONT_FAMILIES } from "../../shared/theme.js";

export async function loadFonts() {
  try {
    // Kick off loads for each family at a representative size, then await readiness.
    // Request BOTH 400 and 700 so weight-700-only faces (e.g. Oswald) are actually
    // fetched up front — otherwise Pixi caches fallback metrics on first render and
    // the real face never shows.
    await Promise.all(
      FONT_FAMILIES.flatMap((f) => [
        document.fonts.load(`64px "${f}"`).catch(() => {}),
        document.fonts.load(`700 64px "${f}"`).catch(() => {}),
      ])
    );
    await document.fonts.ready;
  } catch {
    // non-fatal: Pixi will fall back; the look degrades but the app runs
  }
}
