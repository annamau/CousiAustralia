// Couso persona thumbnail for the phone picker (no Pixi). Shows the transparent
// persona PNG /assets/characters/couso/{sprite}.png; if it's absent (art not dropped
// in yet) it renders a colored placeholder square with the persona's initial — so the
// picker is fully usable before the real sprites exist. Mirrors dinoThumb's contract
// (returns a DOM node with a no-op _stop).

/** @param {string} sprite persona sprite id  @param {string} color accent  @param {number} size px  @param {string} initial */
export function cousoThumb(sprite, color = "#888888", size = 96, initial = "?") {
  const wrap = document.createElement("div");
  wrap.className = "couso-thumb";
  wrap.style.cssText =
    `width:${size}px;height:${size}px;border-radius:14px;` +
    `display:flex;align-items:center;justify-content:center;overflow:hidden;` +
    `background:${color};border:3px solid #1c1a26;box-sizing:border-box;`;

  // placeholder initial (shown until/unless the PNG loads over it)
  const ph = document.createElement("div");
  ph.textContent = initial;
  ph.style.cssText =
    `font-family:'Lilita One',sans-serif;font-weight:800;color:#f7f0e2;` +
    `font-size:${Math.round(size * 0.46)}px;line-height:1;`;
  wrap.appendChild(ph);

  const img = new Image();
  img.alt = "";
  img.style.cssText = `width:100%;height:100%;object-fit:contain;display:none;`;
  img.onload = () => { img.style.display = "block"; ph.style.display = "none"; wrap.style.background = "transparent"; };
  img.onerror = () => { /* keep the placeholder */ };
  img.src = `/assets/characters/couso/${sprite}.png`;
  wrap.appendChild(img);

  wrap._stop = () => {};
  return wrap;
}
