// Opens the tab search. It opens at the toolbar icon, not in the page, because
// Chrome does not let extensions draw on its own pages, such as New Tab.
const PAGE = "search.html";

let opening = false;

async function open() {
  // The key repeats when it is held down.
  if (opening) return;
  opening = true;
  try {
    const documentUrls = [chrome.runtime.getURL(PAGE)];
    const [shown] = await chrome.runtime.getContexts({ documentUrls });
    if (!shown) await show();
    else if (shown.windowId > 0) await chrome.windows.update(shown.windowId, { focused: true });
  } catch (error) {
    console.log("Tab search did not open:", error);
  } finally {
    opening = false;
  }
}

async function show() {
  await chrome.action.setPopup({ popup: PAGE });
  try {
    await chrome.action.openPopup();
  } catch (error) {
    // For example in full screen, when the toolbar is hidden.
    console.log("Tab search opens in a window:", error);
    await chrome.windows.create({ url: PAGE, type: "popup", width: 480, height: 480 });
  } finally {
    await chrome.action.setPopup({ popup: "popup.html" });
  }
}

chrome.commands.onCommand.addListener((command) => {
  if (command === "search-tabs") open();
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
