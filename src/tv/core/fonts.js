// Load bundled OFL fonts for the TV before Pixi renders text (else it falls back to
// a system font and the look breaks). Uses the CSS @font-face + document.fonts.ready,
// plus explicit FontFace loads for the display families we draw immediately.
import "../../shared/fonts.css";
import { FONT_FAMILIES } from "../../shared/theme.js";

export async function loadFonts() {
  try {
    // Kick off loads for each family at a representative size, then await readiness.
    await Promise.all(
      FONT_FAMILIES.map((f) => document.fonts.load(`64px "${f}"`).catch(() => {}))
    );
    await document.fonts.ready;
  } catch {
    // non-fatal: Pixi will fall back; the look degrades but the app runs
  }
}
