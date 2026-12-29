// The background part of Copy for AI: the shortcut, and the last click of each tab.
import { cleanAddress } from "./address.js";
import {
  clickKey, COPY_FAILED, countTokens, describePage, formatCopied, NotReadable, NOTICE_MS,
} from "./ai-text.js";
import { withHiddenPage } from "./hidden.js";
import { showNotice } from "./notice.js";
import { restoreBadge } from "./slow.js";

const BLUE = "#3d5f8f";
const GREY = "#555c68"; // The colour of the speed. See background.js.

let isCopying = false;

async function copyForAi(tab) {
  if (!tab || isCopying) return;
  isCopying = true;
  let notice;
  let badge = "!";
  try {
    const text = await describePage(tab);
    await withHiddenPage((ask) => ask("copy", { text }));
    const tokens = countTokens(text);
    notice = formatCopied(tokens);
    badge = tokens < 1000 ? String(tokens) : `${(tokens / 1000).toFixed(1)}k`;
  } catch (error) {
    notice = error instanceof NotReadable ? error.message : COPY_FAILED;
  } finally {
    isCopying = false;
  }
  showBadge(tab.id, badge);
  await showNotice(tab.id, notice); // The badge has space for about 4 characters.
}

// A badge for one tab covers the speed, which is the badge for all tabs.
const timers = new Map(); // Tab id to timer.
async function showBadge(tabId, text) {
  const setColor = (color) => chrome.action.setBadgeBackgroundColor({ tabId, color });
  clearTimeout(timers.get(tabId));
  const clear = async () => {
    timers.delete(tabId);
    if (!(await restoreBadge(tabId))) await setColor(GREY);
  };
  timers.set(tabId, setTimeout(() => clear().catch(() => {}), NOTICE_MS));
  try {
    await setColor(BLUE);
    await chrome.action.setBadgeText({ tabId, text });
  } catch {
    // The tab is closed.
  }
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "copy-for-ai") copyForAi(tab);
});

chrome.runtime.onMessage.addListener(({ copyForAi: isKey, pageClick }, { tab }) => {
  if (!tab) return;
  if (isKey) copyForAi(tab);
  if (pageClick) {
    const { id, text, address } = pageClick;
    const click = { id, text, address: cleanAddress(address ?? tab.url ?? "") };
    chrome.storage.session.set({ [clickKey(tab.id)]: click });
  }
});

chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove(clickKey(tabId)));
