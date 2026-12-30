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

async function jump({ id, windowId }) {
  try {
    await chrome.tabs.update(id, { active: true });
    const { state } = await chrome.windows.get(windowId);
    await chrome.windows.update(windowId, { focused: true, ...(state === "minimized" && { state: "normal" }) });
  } catch (error) {
    console.log("The tab closed before the jump:", error);
  }
}

chrome.runtime.onMessage.addListener(({ jumpTo }) => {
  if (jumpTo) jump(jumpTo);
});
