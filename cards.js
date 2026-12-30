// Draws the cards with details in the panel, such as those of the Internet row.
import { NOTICE_MS } from "./ai-text.js";

const create = (tag, ...children) => {
  const element = document.createElement(tag);
  element.append(...children);
  return element;
};

// Up to three main values, each with its name below.
export function drawNumbers(box, numbers) {
  box.replaceChildren(
    ...numbers.map(([label, value]) => {
      const tile = create("div", create("b", value ?? "–"), create("span", label));
      tile.title = value ? `${label}: ${value}` : "";
      return tile;
    }),
  );
}

// Lines of a name and a value. The third part marks a line that needs attention.
export function drawRows(list, rows) {
  list.replaceChildren(
    ...rows.flatMap(([label, value, isMarked]) => {
      const name = create("dt", label);
      const text = create("dd", value);
      name.title = label;
      text.title = value;
      if (isMarked) name.className = text.className = "bad";
      return [name, text];
    }),
  );
}

// Lines with a heading of their own. Without lines, the heading is hidden too.
export function drawBlock(block, rows) {
  block.hidden = rows.length === 0;
  drawRows(block.querySelector("dl"), rows);
}

export const writeRows = (rows) =>
  rows
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}: ${value}`)
    .join("\n");

export function setUpCopy(button, getText) {
  const name = button.textContent;
  let timer = null;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(getText());
      button.textContent = "Copied";
    } catch {
      button.textContent = "Couldn't copy";
    }
    clearTimeout(timer);
    timer = setTimeout(() => (button.textContent = name), NOTICE_MS);
  });
}
