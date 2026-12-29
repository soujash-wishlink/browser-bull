// The start and the end of a part of a video: a line with two handles, and two fields
// for the exact times. Both show the same.
import { formatTime, readRange } from "./time.js";

const create = (tag, properties, ...children) => {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
};

// onMove gets the time of the handle that moves. onDrop gets the part, and if the user
// moved its end. onReset runs after the whole video is selected again.
export function createRange(box, { onChange, onMove, onDrop, onReset }) {
  const handle = (label) => {
    const input = create("input", { type: "range", min: 0, step: 1 });
    input.setAttribute("aria-label", label);
    return input;
  };
  const field = (placeholder) =>
    create("input", { type: "text", className: "time", placeholder, size: 6, autocomplete: "off" });
  const left = handle("Start of the part");
  const right = handle("End of the part");
  const from = field("0:00");
  const to = field("end");
  const slider = create("div", { className: "slider" }, left, right);
  const reset = create("button", { type: "button", className: "reset", title: "Select the whole video" }, "Reset");
  const fields = create(
    "div",
    { className: "times" },
    create("label", {}, "From ", from),
    create("label", {}, "to ", to),
    reset,
  );
  box.append(slider, fields);
  let seconds; // The length of the video.
  let max = 0;

  const read = () => (box.hidden ? null : readRange(from.value, to.value, seconds));

  function draw() {
    slider.style.setProperty("--from", left.value / max);
    slider.style.setProperty("--to", right.value / max);
    for (const input of [left, right]) {
      input.setAttribute("aria-valuetext", formatTime(input.value));
    }
    // Both handles can be at the end. Then the left one must be on top to move back.
    reset.disabled = from.value === "" && to.value === "";
    left.style.zIndex = Number(left.value) > max / 2 ? 2 : 1;
  }

  function changed() {
    box.classList.toggle("wrong", read() === undefined);
    draw();
    onChange();
  }

  // A handle stops one second before the other one.
  left.addEventListener("input", () => {
    left.value = Math.min(left.value, right.value - 1);
    from.value = Number(left.value) === 0 ? "" : formatTime(left.value);
    changed();
    onMove(Number(left.value), seconds);
  });
  right.addEventListener("input", () => {
    right.value = Math.max(right.value, Number(left.value) + 1);
    to.value = Number(right.value) === max ? "" : formatTime(right.value);
    changed();
    onMove(Number(right.value), seconds);
  });
  // The user let go of the handle.
  for (const input of [left, right]) {
    input.addEventListener("change", () => {
      onDrop({ start: Number(left.value), end: Number(right.value) }, input === right);
    });
  }
  fields.addEventListener("input", () => {
    const part = read();
    if (part !== undefined) {
      left.value = part?.start ?? 0;
      right.value = part?.end ?? max;
    }
    changed();
  });

  function selectAll() {
    box.classList.remove("wrong");
    from.value = to.value = "";
    left.value = 0;
    right.value = max;
    draw();
  }
  reset.addEventListener("click", () => {
    selectAll();
    onChange();
    onReset();
  });

  return {
    read,
    // Starts with the whole video. Without a number, the length is not known.
    show(length) {
      seconds = length;
      box.hidden = length === undefined;
      to.placeholder = length ? formatTime(length) : "end";
      max = Math.floor(length ?? 0);
      slider.hidden = max < 2;
      left.max = right.max = max;
      selectAll();
    },
  };
}
