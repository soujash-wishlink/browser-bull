// Opens Chrome's side panel with the tools or the tab search. The user chooses in Chrome's
// settings if it is on the left or on the right.
const WAIT_MS = 3000;
const shown = new Map(); // Window id to { view, port, hasKeys } of its open side panel.
const wanted = new Map(); // Window id to the page that its side panel must open.

function want(windowId, page) {
  wanted.set(windowId, page);
  setTimeout(() => wanted.delete(windowId), WAIT_MS);
}

function openAt(windowId, page) {
  want(windowId, page);
  return chrome.sidePanel.open({ windowId });
}

// Chrome opens the panel only at once after a click or a key, so nothing can wait here.
export async function openSide({ windowId, url }, view) {
  const now = shown.get(windowId);
  if (!now) return openAt(windowId, `${view}.html`);
  if (now.view === view) return now.port.postMessage("close");
  // The search gets the keys from the panel or from the web page. See search-keys.js.
  if (view === "tools" || now.hasKeys || /^https?:/.test(url)) return now.port.postMessage(view);
  // Chrome's own pages keep the keys, unless the panel opens again. This closes it in all
  // windows. Opening it in the others too could bring a wrong window to the front.
  chrome.sidePanel.setOptions({ enabled: false });
  chrome.sidePanel.setOptions({ enabled: true, path: "side.html" });
  return openAt(windowId, "search.html#tools"); // It goes back to the tools after it.
}

// Each view has a port while it is open. See side-page.js.
chrome.runtime.onConnect.addListener((port) => {
  const [name, view, id] = port.name.split(" ");
  if (name !== "side") return;
  const windowId = Number(id);
  const side = { view, port, hasKeys: false };
  shown.set(windowId, side);
  port.onMessage.addListener(({ hasKeys }) => (side.hasKeys = hasKeys));
  port.onDisconnect.addListener(() => {
    if (shown.get(windowId)?.port === port) shown.delete(windowId);
  });
});

chrome.runtime.onMessage.addListener(({ sideOpened }, sender, answer) => {
  if (sideOpened !== undefined) answer(wanted.get(sideOpened) ?? "tools.html");
});

// The tab search shows a tab of another window, and that window gets the list too.
chrome.runtime.onMessage.addListener(({ showTabsIn: windowId }) => {
  if (windowId === undefined) return;
  const now = shown.get(windowId);
  if (now?.view === "tools") now.port.postMessage("visit");
  else if (!now) want(windowId, "search.html#visit");
});

function openTools(tab) {
  openSide(tab, "tools").catch((error) => console.log("The tools did not open:", error));
}
chrome.action.onClicked.addListener(openTools);
chrome.runtime.onMessage.addListener(({ pageKey }, { tab }) => {
  if (pageKey === "tools" && tab) openTools(tab); // See page-keys.js.
});
