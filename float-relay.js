// The background part of the floating video. See float.js.
import { showNotice } from "./notice.js";

const KEY = "floatTab"; // The tab with the video that floats now.
const NOTICES = {
  needsClick: "Click the video, then press the key again",
  failed: "This video can't float",
};

// Not an async listener: its promise would answer messages for others.
chrome.runtime.onMessage.addListener(({ floatVideo }, { tab, frameId }) => {
  if (tab && floatVideo) react(floatVideo, tab, frameId);
});

async function react(floatVideo, tab, frameId) {
  if (NOTICES[floatVideo]) return showNotice(tab.id, NOTICES[floatVideo], frameId);
  if (floatVideo === "on") return chrome.storage.session.set({ [KEY]: tab.id });
  const { [KEY]: floatTab } = await chrome.storage.session.get(KEY);
  if (floatVideo === "off") {
    if (floatTab === tab.id) chrome.storage.session.remove(KEY);
    return;
  }
  // The frame with the key has no video. Close the one that floats, or ask all frames.
  if (floatTab === undefined) {
    chrome.tabs.sendMessage(tab.id, { floatVideo: "open" }).catch(() => {});
  } else {
    chrome.tabs.sendMessage(floatTab, { floatVideo: "close" }).catch(() => {});
    chrome.storage.session.remove(KEY); // Also if that page is gone.
  }
}

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { [KEY]: floatTab } = await chrome.storage.session.get(KEY);
  if (floatTab === tabId) chrome.storage.session.remove(KEY);
});
