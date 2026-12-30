// The Shared data row of the panel. See site-data.js.
import { cleanAddress } from "./address.js";
import { drawBlock, drawNumbers, setUpCopy, writeRows } from "./cards.js";
import { describeSite } from "./site-data.js";

const byId = (id) => document.getElementById(id);
const button = byId("site");
const box = byId("site-details");
const BLOCKS = { others: "Other sites that get data", allowed: "Permissions", saved: "Saved on your computer", readable: "Can read without asking" };

// Returns show(page), which shows another page while the row is open.
export function setUpSiteRow() {
  let page = {};
  let details = null;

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
  // A request of the page ended while the row is open.
  chrome.runtime.onMessage.addListener(({ pageChanged }) => {
    if (pageChanged !== undefined && pageChanged === page.id && !box.hidden) read();
  });
  setUpCopy(byId("site-copy"), () => {
    const blocks = Object.entries(BLOCKS)
      .filter(([name]) => details[name].length > 0)
      .map(([name, title]) => `${title}\n${writeRows(details[name])}`);
    return [`Shared data of ${cleanAddress(page.url)}\nConnection: ${details.state}`, ...blocks].join("\n\n");
  });

  return (next) => {
    page = next;
    if (!box.hidden) read();
  };
}
