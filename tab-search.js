// Opens the tab search in the side panel. The same key closes it.
import { openSide } from "./sidebar.js";

async function open(tab) {
  try {
    await openSide(tab, "search");
  } catch (error) {
    // For example a window without a side panel.
    console.log("Tab search opens in a window:", error);
    await chrome.windows.create({ url: "search.html", type: "popup", width: 480, height: 480 });
  }
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "search-tabs" && tab) open(tab);
});

// A window that the list made in the background opens as large as the window of the user. On a
// Mac, it can't go to full screen while it still comes out of the Dock, so this tries again.
const TRIES = 5;
const TRY_MS = 800;
async function matchSize(windowId, fromId) {
  const key = `behind-${windowId}`;
  if (!(await chrome.storage.session.get(key))[key]) return;
  await chrome.storage.session.remove(key);
  const { state } = await chrome.windows.get(fromId);
  if (state !== "fullscreen" && state !== "maximized") return;
  for (let i = 0; i < TRIES; i++) {
    await new Promise((resolve) => setTimeout(resolve, TRY_MS));
    if ((await chrome.windows.get(windowId)).state === state) return;
    await chrome.windows.update(windowId, { state });
  }
}

async function jump({ id, windowId, fromId }) {
  try {
    await chrome.tabs.update(id, { active: true });
    const { state } = await chrome.windows.get(windowId);
    await chrome.windows.update(windowId, { focused: true, ...(state === "minimized" && { state: "normal" }) });
    if (fromId !== undefined) await matchSize(windowId, fromId);
  } catch (error) {
    console.log("The tab closed before the jump:", error);
  }
}

chrome.runtime.onMessage.addListener(({ jumpTo }) => {
  if (jumpTo) jump(jumpTo);
});
