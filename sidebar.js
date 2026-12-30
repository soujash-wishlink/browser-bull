// Opens Chrome's side panel with the tools or the tab search. The user chooses in Chrome's
// settings if it is on the left or on the right.
const WAIT_MS = 3000;
const shown = new Map(); // Window id to { view, port } of its open side panel.
const wanted = new Map(); // Window id to the page that its side panel must open.

function openAt(windowId, page) {
  wanted.set(windowId, page);
  setTimeout(() => wanted.delete(windowId), WAIT_MS);
  return chrome.sidePanel.open({ windowId });
}

// Chrome opens the panel only at once after a click or a key, so nothing can wait here.
export async function openSide(windowId, view) {
  const now = shown.get(windowId);
  if (!now) return openAt(windowId, `${view}.html`);
  if (now.view === view) return now.port.postMessage("leave");
  if (view === "tools") return now.port.postMessage("tools");
  // The search needs the keys. Chrome gives them only to a panel that opens, so this closes
  // the panel first. That closes it in the other windows too. Opening it there again could
  // bring a wrong window to the front.
  chrome.sidePanel.setOptions({ enabled: false });
  chrome.sidePanel.setOptions({ enabled: true, path: "side.html" });
  return openAt(windowId, "search.html#tools"); // It goes back to the tools after it.
}

// Each view has a port while it is open. See side-page.js.
chrome.runtime.onConnect.addListener((port) => {
  const [name, view, id] = port.name.split(" ");
  if (name !== "side") return;
  const windowId = Number(id);
  shown.set(windowId, { view, port });
  port.onDisconnect.addListener(() => {
    if (shown.get(windowId)?.port === port) shown.delete(windowId);
  });
});

chrome.runtime.onMessage.addListener(({ sideOpened }, sender, answer) => {
  if (sideOpened !== undefined) answer(wanted.get(sideOpened) ?? "tools.html");
});

function openTools({ windowId }) {
  openSide(windowId, "tools").catch((error) => console.log("The tools did not open:", error));
}
chrome.action.onClicked.addListener(openTools);
chrome.runtime.onMessage.addListener(({ toolsKey }, { tab }) => {
  if (toolsKey && tab) openTools(tab); // See tools-key.js.
});
