// The "Recently closed" part below the list of tabs. The browser keeps these tabs and windows
// itself, and can open them again with their history.
import { searchTabs, shortAddress } from "./match.js";
import { createDrawing, createIcon } from "./search-icons.js";
import { isClosedShown, showClosed } from "./search-windows.js";
import { timeAgo } from "./time-ago.js";

const FROM = "from-"; // The window of a closed tab. See closed-tabs.js.
const MOST = 10;
const AGAIN = "again-"; // Marks a tab that is open again but still in the list of the browser.
const box = document.getElementById("closed");
const heading = document.getElementById("closed-heading");
const last = document.getElementById("closed-last");
const list = document.getElementById("closed-list");

// An empty tab is not worth opening again.
const isUseful = ({ url = "" }) => url !== "" && !/^(chrome|brave|about):\/*(newtab|blank)/.test(url) && !url.startsWith(location.origin);
const nameOf = ({ title, url }) => title || shortAddress(url);

// Returns [{ sessionId, name, tabs, ago }], the last one first.
async function read() {
  const [sessions, known] = await Promise.all([chrome.sessions.getRecentlyClosed(), chrome.storage.session.get()]);
  return sessions
    .filter(({ tab }) => !(tab && AGAIN + tab.sessionId in known))
    .map(({ lastModified, tab, window }) => {
      const tabs = (tab ? [tab] : window.tabs).filter(isUseful);
      const name = tab ? nameOf(tab) : tabs.length > 0 ? `${nameOf(tabs[0])}${tabs.length > 1 ? ` and ${tabs.length - 1} more` : ""}` : "";
      return { sessionId: (tab ?? window).sessionId, isWindow: !tab, name, tabs, ago: timeAgo(Date.now() - lastModified * 1000) };
    })
    .filter(({ tabs }) => tabs.length > 0)
    .slice(0, MOST);
}

// Opens a tab in the window of the user. The browser does that only for a tab that was in this
// window. It would open any other in its old window or in a new one, so then only the page
// opens here, without its history.
async function openAgain({ sessionId, isWindow, tabs: [tab] }) {
  const windowId = await getWindowId();
  if (isWindow || (await chrome.storage.session.get(FROM + sessionId))[FROM + sessionId] === windowId) {
    await chrome.sessions.restore(sessionId);
    return;
  }
  await chrome.tabs.create({ windowId, url: tab.url, pinned: tab.pinned });
  await chrome.storage.session.set({ [AGAIN + sessionId]: true });
  redraw();
}

function createRow(entry) {
  const { isWindow, name, tabs, ago } = entry;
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
    openAgain(entry).catch((error) => console.log("The browser did not open it again:", error));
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

let redraw = null;
let getWindowId = null; // Gives the window of the user.
export function setUpClosed(options) {
  ({ redraw, getWindowId } = options);
  heading.addEventListener("click", () => {
    showClosed(!isClosedShown());
    redraw();
  });
  // The search keeps the keys.
  box.addEventListener("mousedown", (event) => event.preventDefault());
  chrome.sessions.onChanged.addListener(() => redraw());
  setInterval(() => redraw(), 60000); // The times change.
}
