// What both views of the side panel share: the tools and the tab search.
const TOOLS = "tools.html";
const SEARCH = "search.html";
const FROM_TOOLS = "#tools"; // The search goes back to the tools after it.
export const VISIT = "#visit"; // The user came here with a click on a tab of this window.
const KEEP = "keepSidePanelSide";
const AWAKE_MS = 20000; // Chrome stops the worker after 30 seconds.

// Ends the search after Esc or a choice: back to the tools if it came from there.
export function leave() {
  if (location.hash === FROM_TOOLS) location.replace(TOOLS);
  else window.close();
}

// The background worker uses the port to see which view is open, and to close or change it.
// A message now and then keeps the worker awake, so that it does not forget this.
async function connect(view) {
  const { id, type } = await chrome.windows.getCurrent();
  if (type !== "normal") return;
  const port = chrome.runtime.connect({ name: `side ${view} ${id}` });
  const tell = () => port.postMessage({ hasKeys: document.hasFocus() });
  const timer = setInterval(tell, AWAKE_MS);
  const controller = new AbortController();
  for (const event of ["focus", "blur"]) addEventListener(event, tell, { signal: controller.signal });
  tell();
  port.onMessage.addListener((order) => {
    if (order === "tools") location.replace(TOOLS);
    else if (order === "search") location.replace(SEARCH + FROM_TOOLS);
    else if (order === "visit") location.replace(SEARCH + VISIT);
    else window.close();
  });
  port.onDisconnect.addListener(() => {
    clearInterval(timer);
    controller.abort();
    connect(view);
  });
}

// A message about a page where Chrome does not let the extension show it. See notice.js.
const NOTICE_MS = 3000;
let hideTimer = null;
let ownWindow = null;
chrome.windows.getCurrent().then(({ id, type }) => (ownWindow = type === "normal" ? id : null));
chrome.runtime.onMessage.addListener(({ panelNotice }, sender, answer) => {
  if (!panelNotice || panelNotice.windowId !== ownWindow) return;
  let box = document.getElementById("panel-notice");
  if (!box) {
    box = document.createElement("div");
    box.id = "panel-notice";
    box.setAttribute("role", "status");
    document.body.append(box);
  }
  box.textContent = panelNotice.text;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => box.remove(), NOTICE_MS);
  answer(true);
});

// Copies a screenshot if the panel has the keyboard. See copy-picture.js.
chrome.runtime.onMessage.addListener(({ copyPicture: url }, sender, answer) => {
  if (!url || !document.hasFocus()) return;
  const picture = fetch(url).then((response) => response.blob());
  navigator.clipboard.write([new ClipboardItem({ "image/png": picture })]).then(
    () => answer(true),
    () => answer(false),
  );
  return true;
});

export function setUpSide(view) {
  connect(view);
  document.getElementById("version").textContent = `Version ${chrome.runtime.getManifest().version}`;
  // The keys of page-keys.js, while the panel has the keyboard.
  addEventListener("keydown", (event) => {
    const { code, altKey, ctrlKey, metaKey, shiftKey, repeat } = event;
    if (!["KeyC", "KeyD", "KeyM", "KeyO"].includes(code) || !altKey || ctrlKey || metaKey || shiftKey) return;
    event.preventDefault();
    if (repeat) return;
    if (code === "KeyC") chrome.runtime.sendMessage({ pageKey: "copy-title" });
    else if (code === "KeyD") chrome.runtime.sendMessage({ pageKey: "download" });
    else if (code === "KeyM") chrome.runtime.sendMessage({ pageKey: "marker" });
    else if (view === "tools") window.close();
    else location.replace(TOOLS);
  });
  document.getElementById("to-left").addEventListener("click", () => {
    chrome.tabs.create({ url: "chrome://settings/?search=side+panel" });
  });
  document.getElementById("keep-side").addEventListener("click", async () => {
    await chrome.storage.local.set({ [KEEP]: true });
    showParts();
  });
  showParts();
}

// Only the user can move the side panel, in Chrome's settings. The line at the bottom
// helps once. The search can also have a window of its own, without these parts.
async function showParts() {
  const layout = await chrome.sidePanel.getLayout?.(); // Since Chrome 140.
  const { [KEEP]: isKept } = await chrome.storage.local.get(KEEP);
  const isSide = (await chrome.windows.getCurrent()).type === "normal";
  document.querySelector("nav").hidden = !isSide;
  document.getElementById("side").hidden = layout?.side !== "right" || isKept || !isSide;
}
