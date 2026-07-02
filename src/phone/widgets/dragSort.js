// Drag-to-reorder list (Quixort). Pointer Events ONLY — research §C: the HTML
// Drag-and-Drop API does NOT fire from finger touch on iOS Safari. Uses
// setPointerCapture + touch-action:none (set in CSS) + pointercancel == pointerup.
// Reorders the underlying array as the dragged row crosses neighbors' midpoints.

export function dragSortList(container, blocks, onChange, opts = {}) {
  // blocks: [{id, label}] — mutated order is reported via onChange(orderedIds)
  let order = blocks.slice();
  const ROW_H = Number.isFinite(opts.rowHeight) ? opts.rowHeight : 64;
  const GAP = Number.isFinite(opts.gap) ? opts.gap : 12;
  const STEP = ROW_H + GAP;
  const rows = new Map(); // id -> element

  container.classList.add("dragsort");
  container.style.position = "relative";
  render();

  function render() {
    container.innerHTML = "";
    rows.clear();
    container.style.height = order.length * STEP - GAP + "px";
    order.forEach((b, i) => {
      const row = document.createElement("div");
      row.className = "ds-row";
      row.dataset.id = b.id;
      row.style.transform = `translateY(${i * STEP}px)`;
      row.innerHTML = `<span class="ds-num">${i + 1}</span><span class="ds-label">${esc(b.label)}</span><span class="ds-grip">≡</span>`;
      attach(row, b);
      container.appendChild(row);
      rows.set(b.id, row);
    });
  }

  function indexOfId(id) { return order.findIndex((b) => b.id === id); }
  function placeAll(exceptId) {
    order.forEach((b, i) => { if (b.id !== exceptId) { const el = rows.get(b.id); el.style.transform = `translateY(${i * STEP}px)`; const num = el.querySelector(".ds-num"); if (num) num.textContent = i + 1; } });
  }

  function attach(row, b) {
    let dragging = false, startY = 0, baseIdx = 0, curY = 0, pid = null;
    row.addEventListener("pointerdown", (e) => {
      dragging = true; pid = e.pointerId;
      row.setPointerCapture(pid);
      startY = e.clientY; baseIdx = indexOfId(b.id); curY = baseIdx * STEP;
      row.classList.add("dragging");
      e.preventDefault();
    });
    row.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      curY = (baseIdx * STEP) + (e.clientY - startY);
      const maxY = (order.length - 1) * STEP;
      curY = Math.max(0, Math.min(maxY, curY));
      row.style.transform = `translateY(${curY}px)`;
      // target index by where the row's center now sits
      const targetIdx = Math.round(curY / STEP);
      const fromIdx = indexOfId(b.id);
      if (targetIdx !== fromIdx) {
        const [moved] = order.splice(fromIdx, 1);
        order.splice(targetIdx, 0, moved);
        placeAll(b.id); // animate the others to their new slots
      }
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      row.classList.remove("dragging");
      try { row.releasePointerCapture(pid); } catch {}
      const idx = indexOfId(b.id);
      row.style.transform = `translateY(${idx * STEP}px)`;
      placeAll();
      onChange?.(order.map((x) => x.id));
    };
    row.addEventListener("pointerup", end);
    row.addEventListener("pointercancel", end); // system gesture stole the touch
  }

  // initial report so a no-touch submit still sends the shown order
  onChange?.(order.map((x) => x.id));
  return { getOrder: () => order.map((x) => x.id) };
}

function esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
