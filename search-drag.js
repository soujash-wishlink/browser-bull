// Drags the rows of the tab list. A line shows where the row will land.
const START_PX = 5; // A shorter move is a click.
const EDGE_PX = 36; // The list scrolls while the pointer is this near to its end.
const SCROLL_PX = 8;

// getRows gives the rows that can move, canDrag says if they can move now, and
// drop(from, to, isAbove) gets the places of two rows. isBusy is true from the press to
// the end, so that the list does not change under the pointer.
export function setUpDrag(list, { getRows, canDrag, drop, end }) {
  let drag = null;

  function clearLine() {
    drag.target?.classList.remove("line-above", "line-below");
    drag.target = null;
  }

  // Finds the row that is nearest to the pointer, and on which side of it the pointer is.
  function showLine() {
    clearLine();
    let least = Infinity;
    for (const row of getRows()) {
      const { top, height } = row.getBoundingClientRect();
      const away = drag.y - (top + height / 2);
      if (Math.abs(away) >= least) continue;
      least = Math.abs(away);
      drag.target = row;
      drag.isAbove = away < 0;
    }
    drag.target?.classList.add(drag.isAbove ? "line-above" : "line-below");
  }

  function scroll() {
    if (!drag?.isMoving) return;
    const { top, bottom } = list.getBoundingClientRect();
    const step = drag.y < top + EDGE_PX ? -SCROLL_PX : drag.y > bottom - EDGE_PX ? SCROLL_PX : 0;
    if (step) {
      list.scrollTop += step;
      showLine();
    }
    requestAnimationFrame(scroll);
  }

  function stop() {
    if (!drag) return;
    clearLine();
    drag.row.classList.remove("dragged");
    list.classList.remove("dragging");
    drag = null;
    end();
  }

  list.addEventListener("pointerdown", (event) => {
    const row = event.target.closest("li");
    if (event.button !== 0 || event.target.closest(".close") || !getRows().includes(row) || !canDrag()) return;
    drag = { row, startY: event.clientY, y: event.clientY, target: null, isAbove: false, isMoving: false };
  });
  list.addEventListener("pointermove", (event) => {
    if (!drag) return;
    if (event.buttons === 0) return stop(); // The button went up outside of the panel.
    drag.y = event.clientY;
    if (!drag.isMoving) {
      if (Math.abs(drag.y - drag.startY) < START_PX) return;
      drag.isMoving = true;
      list.setPointerCapture(event.pointerId); // The row does not get a click after this.
      drag.row.classList.add("dragged");
      list.classList.add("dragging");
      requestAnimationFrame(scroll);
    }
    showLine();
  });
  list.addEventListener("pointerup", () => {
    if (!drag) return;
    const { row, target, isAbove, isMoving } = drag;
    const rows = getRows();
    if (isMoving && target && target !== row) drop(rows.indexOf(row), rows.indexOf(target), isAbove);
    stop();
  });
  list.addEventListener("pointercancel", stop);

  return { isBusy: () => drag !== null, cancel: stop };
}
