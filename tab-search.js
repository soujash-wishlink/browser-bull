// Opens the tab search in the side panel. The same key closes it.
import { openSide } from "./sidebar.js";

async function open(windowId) {
  try {
    await openSide(windowId, "search");
  } catch (error) {
    // For example a window without a side panel.
    console.log("Tab search opens in a window:", error);
    await chrome.windows.create({ url: "search.html", type: "popup", width: 480, height: 480 });
  }
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "search-tabs" && tab) open(tab.windowId);
});

async function jump({ id, windowId }) {
  try {
    await chrome.tabs.update(id, { active: true });
    await chrome.windows.update(windowId, { focused: true });
  } catch (error) {
    console.log("The tab closed before the jump:", error);
  }
}

chrome.runtime.onMessage.addListener(({ jumpTo }) => {
  if (jumpTo) jump(jumpTo);
});
