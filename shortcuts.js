import { fixedKeys, splitKeys, videoKeys } from "./keys.js";

const create = (tag, className, ...children) => {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...children);
  return element;
};

function createRow(name, shortcut) {
  const keys = splitKeys(shortcut).map((key) => create("kbd", "", key));
  return create(
    "li",
    "",
    create("span", "name", name),
    keys.length ? create("span", "keys", ...keys) : create("span", "unset", "Not set"),
  );
}

// Shows the keys that are set in Chrome now. The user can change them, and Chrome
// leaves a key empty if another extension already uses it.
async function render() {
  const [commands, fixed] = await Promise.all([chrome.commands.getAll(), fixedKeys()]);
  const rows = commands.map(({ name, description, shortcut }) =>
    createRow(name === "_execute_action" ? "Open or close the tools" : description, shortcut || fixed[name] || ""),
  );
  rows.push(createRow("Mark parts of the page with numbers", fixed.marker));
  // The shortcuts that have a key come first.
  rows.sort((a, b) => Boolean(b.querySelector("kbd")) - Boolean(a.querySelector("kbd")));
  const { os } = await chrome.runtime.getPlatformInfo();
  const reopen = os === "mac" ? "⌘⇧T" : "Ctrl+Shift+T";
  rows.push(createRow("Open a closed tab again (Chrome's own key)", reopen));
  document.getElementById("list").replaceChildren(...rows);
  // These keys are fixed. See video-speed.js and float.js.
  const { faster, slower, normal, float, download } = await videoKeys();
  document.getElementById("video-keys").replaceChildren(
    createRow("Play faster, up to 3x", faster),
    createRow("Play slower", slower),
    createRow("Normal speed", normal),
    createRow("Float the video on top, or put it back", float),
    createRow("Download the video in the highest quality", download),
  );
}

document.getElementById("change").addEventListener("click", () => {
  chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
});
addEventListener("focus", render); // After a change on Chrome's own page.
render();
