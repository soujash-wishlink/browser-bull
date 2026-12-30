// The Shared data row of the panel. See site-data.js.
import { drawBlock, drawNumbers, setUpCopy, writeRows } from "./cards.js";
import { describeSite, findAllowed } from "./site-data.js";

const byId = (id) => document.getElementById(id);
const button = byId("site");
const box = byId("site-details");
const BLOCKS = { others: "Other sites that get data", allowed: "Permissions", saved: "Saved on your computer", readable: "Can read without asking" };

// The small pictures of what the user allowed.
const ICONS = {
  Location: "M12 20.5s6.5-5.6 6.5-10.5a6.5 6.5 0 0 0-13 0c0 4.9 6.5 10.5 6.5 10.5zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
  Camera: "M3.5 7h11v10h-11zM14.5 11l6-3.5v9l-6-3.5",
  Microphone: "M12 3.5a2.7 2.7 0 0 1 2.7 2.7v5a2.7 2.7 0 0 1-5.4 0v-5A2.7 2.7 0 0 1 12 3.5zM6 11.5a6 6 0 0 0 12 0M12 17.5v3",
  Notifications: "M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5zM10 20.8h4",
  "Read the clipboard": "M8.5 5.5H6v14.5h12V5.5h-2.5M8.5 3.8h7v3.4h-7z",
  "Local network": "M9.5 4h5v4.5h-5zM4 15.5h5V20H4zM15 15.5h5V20h-5zM12 8.5V12M6.5 15.5V12h11v3.5",
  "Window places": "M4 4.5h11v9.5H4zM9 14v5.5h11V10h-5",
  "When you are away": "M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z",
  "Your fonts": "M5.5 19.5l6.5-15 6.5 15M8 14h8",
  "MIDI devices": "M9 17.5V6l9.5-2v11.5M9 17.5a2.5 2.5 0 1 1-2.5-2.5H9M18.5 15.5A2.5 2.5 0 1 1 16 13h2.5",
};
const SVG = "http://www.w3.org/2000/svg";

function drawIcon(label) {
  const box = document.createElement("span");
  box.title = `${label} is allowed`;
  box.setAttribute("role", "listitem");
  box.setAttribute("aria-label", label);
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", ICONS[label]);
  svg.append(path);
  box.append(svg);
  return box;
}

// Returns show(page), which shows another page while the row is open.
export function setUpSiteRow() {
  let page = {};
  let details = null;

  // On the row itself, so that it is visible without a click.
  async function showAllowed() {
    const from = page;
    const allowed = await findAllowed(from);
    if (from !== page) return; // The user is in another tab now.
    byId("site-note").hidden = allowed.length > 0;
    byId("site-icons").hidden = allowed.length === 0;
    byId("site-icons").replaceChildren(...allowed.map(drawIcon));
  }

  async function read() {
    const from = page;
    const found = await describeSite(from);
    if (from !== page) return; // The user is in another tab now.
    details = found;
    byId("site-name").textContent = found ? new URL(from.url).hostname : "This page";
    byId("site-state").textContent = found?.state ?? "Not readable";
    byId("site-state").classList.toggle("bad", found?.isEncrypted === false);
    byId("site-numbers").hidden = !found;
    byId("site-copy").disabled = !found;
    drawNumbers(byId("site-numbers"), found?.numbers ?? []);
    for (const name of Object.keys(BLOCKS)) drawBlock(byId(`site-${name}`), found?.[name] ?? []);
  }

  for (const [name, title] of Object.entries(BLOCKS)) byId(`site-${name}`).querySelector("h4").textContent = title;
  button.addEventListener("click", () => {
    box.hidden = !box.hidden;
    button.textContent = box.hidden ? "Show" : "Close";
    if (!box.hidden) read();
  });
  // A request of the page ended. The user can also allow something while the page is open.
  chrome.runtime.onMessage.addListener(({ pageChanged }) => {
    if (pageChanged === undefined || pageChanged !== page.id) return;
    showAllowed();
    if (!box.hidden) read();
  });
  setUpCopy(byId("site-copy"), () => {
    const blocks = Object.entries(BLOCKS)
      .filter(([name]) => details[name].length > 0)
      .map(([name, title]) => `${title}\n${writeRows(details[name])}`);
    return [`Shared data of ${new URL(page.url).hostname}\nConnection: ${details.state}`, ...blocks].join("\n\n");
  });

  return (next) => {
    page = next;
    showAllowed();
    if (!box.hidden) read();
  };
}
