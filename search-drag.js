// Drags the rows of the tab list. The row follows the pointer, and the others slide away to
// show the free place where it will land.
const START_PX = 5; // A shorter move is a click.
const EDGE_PX = 36; // The list scrolls while the pointer is this near to its end.
const SCROLL_PX = 8;
const SETTLE_MS = 160; // As long as the transition in search.css.

const shift = (element, y) => (element.style.transform = y ? `translateY(${y}px)` : "");

// getRows gives the rows that can move, and canDrag says if they can move now. After a drag,
// drop(row, above, below) gets the parts of the list around its new place, and then end()
// must draw the list again. The zone is a place below the list, and leave(row) gets a row
// that lands there. isBusy is true from the press to the end, so that nothing else changes the list.
export function setUpDrag(list, { getRows, canDrag, drop, zone, leave, end }) {
  let drag = null;

  // Finds the places where the row can land: before each of the other parts of the list, or
  // at the end. A window's name is a part too, so a row can land above or below it.
  function start(pointerId) {
    const { row } = drag;
    const parts = [...list.children];
    const rows = getRows();
    const boxes = parts.map((part) => part.getBoundingClientRect());
    drag.from = parts.indexOf(row);
    drag.height = boxes[drag.from].height;
    drag.others = parts.filter((part) => part !== row);
    // A name that sticks to the top is not in its own place, so the row before it counts.
    const tops = parts.map((part, i) => (rows.includes(part) || i === 0 ? boxes[i].top : boxes[i - 1].bottom));
    tops.push(boxes.at(-1).bottom);
    drag.top = tops[drag.from];
    drag.places = [...tops.slice(0, drag.from + 1), ...tops.slice(drag.from + 2).map((top) => top - drag.height)];
    drag.first = rows.includes(parts[0]) ? 0 : 1; // Nothing lands above the first name.
    drag.place = drag.from;
    drag.startScroll = list.scrollTop;
    drag.isMoving = true;
    list.setPointerCapture(pointerId); // The row does not get a click after this.
    row.classList.add("dragged");
    list.classList.add("dragging");
    zone.classList.add("ready");
    requestAnimationFrame(scroll);
  }

  function show() {
    const { row, top, places, first, others, from, height } = drag;
    const wanted = top + drag.y - drag.startY + list.scrollTop - drag.startScroll;
    const now = Math.min(Math.max(wanted, places[first]), places.at(-1));
    shift(row, now - top);
    let place = first;
    for (let i = first; i < places.length; i++) {
      if (Math.abs(places[i] - now) < Math.abs(places[place] - now)) place = i;
    }
    drag.isOut = drag.y >= zone.getBoundingClientRect().top;
    row.classList.toggle("leaving", drag.isOut);
    zone.classList.toggle("over", drag.isOut);
    if (drag.isOut) {
      place = from; // The row waits in its old place.
      shift(row, 0);
    }
    drag.place = place;
    others.forEach((part, i) => {
      if (i >= from && i < place) shift(part, -height);
      else shift(part, i < from && i >= place ? height : 0);
    });
  }

  function scroll() {
    if (!drag?.isMoving) return;
    const { top, bottom } = list.getBoundingClientRect();
    const step = drag.y < top + EDGE_PX ? -SCROLL_PX : drag.y > bottom - EDGE_PX && drag.y < bottom ? SCROLL_PX : 0;
    if (step) {
      list.scrollTop += step;
      show();
    }
    requestAnimationFrame(scroll);
  }

  // Lets the row slide to its place, and moves the tab at the same time.
  async function stop(isDrop) {
    if (!drag?.isMoving) {
      if (!drag?.isEnding) drag = null;
      return;
    }
    const { row, others, places, top, from } = drag;
    const isLeaving = isDrop && drag.isOut;
    const place = isDrop ? drag.place : from;
    drag.isMoving = false;
    drag.isEnding = true;
    zone.classList.remove("ready", "over");
    row.classList.add("settling");
    if (!isLeaving) row.classList.remove("leaving");
    if (!isLeaving) shift(row, places[place] - top);
    if (!isDrop) for (const part of others) shift(part, 0);
    const settled = new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    if (isLeaving) await leave(row);
    else if (place !== from) await drop(row, others[place - 1], others[place]);
    await settled;
    await end();
    list.classList.remove("dragging");
    drag = null;
  }

  list.addEventListener("pointerdown", (event) => {
    const row = event.target.closest("li");
    if (drag || event.button !== 0 || event.target.closest(".close, .media, .sound") || !getRows().includes(row) || !canDrag()) return;
    drag = { row, startY: event.clientY, y: event.clientY, isMoving: false, isEnding: false };
  });
  list.addEventListener("pointermove", (event) => {
    if (!drag || drag.isEnding) return;
    if (event.buttons === 0) return stop(false); // The button went up outside of the panel.
    drag.y = event.clientY;
    if (!drag.isMoving) {
      if (Math.abs(drag.y - drag.startY) < START_PX) return;
      start(event.pointerId);
    }
    show();
  });
  list.addEventListener("pointerup", () => stop(true));
  list.addEventListener("pointercancel", () => stop(false));

  return { isBusy: () => drag !== null, cancel: () => stop(false) };
}
