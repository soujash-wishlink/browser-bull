// The "Recently closed" part below the list of tabs. The browser keeps these tabs and windows
// itself, and opens them again with their history.
import { searchTabs, shortAddress } from "./match.js";
import { createDrawing, createIcon } from "./search-icons.js";
import { isClosedShown, showClosed } from "./search-windows.js";
import { timeAgo } from "./time-ago.js";

const MOST = 10;
const box = document.getElementById("closed");
const heading = document.getElementById("closed-heading");
const last = document.getElementById("closed-last");
const list = document.getElementById("closed-list");

// An empty tab is not worth opening again.
const isUseful = ({ url = "" }) => url !== "" && !/^(chrome|brave|about):\/*(newtab|blank)/.test(url) && !url.startsWith(location.origin);
const nameOf = ({ title, url }) => title || shortAddress(url);

// Returns [{ sessionId, name, tabs, ago }], the last one first.
async function read() {
  const sessions = await chrome.sessions.getRecentlyClosed();
  return sessions
    .map(({ lastModified, tab, window }) => {
      const tabs = (tab ? [tab] : window.tabs).filter(isUseful);
      const name = tab ? nameOf(tab) : tabs.length > 0 ? `${nameOf(tabs[0])}${tabs.length > 1 ? ` and ${tabs.length - 1} more` : ""}` : "";
      return { sessionId: (tab ?? window).sessionId, isWindow: !tab, name, tabs, ago: timeAgo(Date.now() - lastModified * 1000) };
    })
    .filter(({ tabs }) => tabs.length > 0)
    .slice(0, MOST);
}

function createRow({ sessionId, isWindow, name, tabs, ago }) {
  const row = document.createElement("li");
  row.title = tabs.map(({ url }) => url).join("\n");
  const title = document.createElement("span");
  title.className = "title";
  title.textContent = name;
  const time = document.createElement("span");
  time.className = "address";
  time.textContent = isWindow ? `Window · ${ago}` : ago;
  row.append(isWindow ? createDrawing("window-sign") : createIcon(tabs[0].url), title, time);
  row.addEventListener("click", () => {
    chrome.sessions.restore(sessionId).catch((error) => console.log("The browser did not open it again:", error));
  });
  return row;
}

let turn = 0;
export async function drawClosed(query) {
  const now = ++turn;
  const all = await read();
  if (now !== turn) return; // A newer one is on its way.
  const isTyped = query.trim() !== "";
  const entries = all.filter(({ tabs }) => searchTabs(tabs, query).length > 0);
  const isShown = isTyped || isClosedShown();
  box.hidden = entries.length === 0;
  heading.setAttribute("aria-expanded", isShown);
  last.textContent = isShown ? "" : entries[0]?.name ?? "";
  list.hidden = !isShown;
  list.replaceChildren(...(isShown ? entries.map(createRow) : []));
}

export function setUpClosed(redraw) {
  heading.addEventListener("click", () => {
    showClosed(!isClosedShown());
    redraw();
  });
  // The search keeps the keys.
  box.addEventListener("mousedown", (event) => event.preventDefault());
  chrome.sessions.onChanged.addListener(redraw);
}
