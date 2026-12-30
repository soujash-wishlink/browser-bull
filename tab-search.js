// Opens the tab search in Chrome's side panel. The same key closes it. The user chooses
// in Chrome's settings if the side panel is on the left or on the right.
const PAGE = "search.html";

async function open(windowId) {
  // Closes a search that is open for some time already. See search.js.
  chrome.runtime.sendMessage({ tabSearchKey: windowId }).catch(() => {});
  try {
    // Chrome allows this only at once after the key, so nothing can wait before it.
    await chrome.sidePanel.open({ windowId });
  } catch (error) {
    // For example a window without a side panel.
    console.log("Tab search opens in a window:", error);
    await chrome.windows.create({ url: PAGE, type: "popup", width: 480, height: 480 });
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
