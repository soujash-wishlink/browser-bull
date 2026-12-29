import { isStale, measureSample } from "./speed.js";
import { saveSpeed } from "./store.js";

let running = false; // One check at a time, for all tabs together.

async function refresh() {
  if (running) return;
  running = true;
  try {
    const { speed } = await chrome.storage.local.get("speed");
    if (!isStale(speed, Date.now())) return;
    let mbps = null;
    try {
      mbps = await measureSample();
    } catch (error) {
      console.warn("Speed check failed:", error);
    }
    await saveSpeed(mbps);
  } finally {
    running = false;
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message !== "refresh") return false;
  refresh().finally(() => reply(null));
  return true; // Keeps this worker alive until the check ends.
});

// Chrome adds content scripts only to pages that load after the install, so
// this adds the label to the pages that are already open.
chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
  for (const tab of tabs) {
    chrome.scripting
      .executeScript({ target: { tabId: tab.id }, files: ["overlay.js"] })
      .catch(() => {}); // Chrome blocks some pages, such as the Web Store.
  }
});
