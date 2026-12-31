// A short sign on the toolbar icon for one tab. It covers the speed, which is the badge for all tabs.
import { restoreBadge } from "./slow-badge.js";

const DARK = "#1f1f21";
const GREY = "#5c5c60"; // The colour of the speed. See background.js.
export const BADGE_MS = 2500;

const timers = new Map(); // Tab id to timer.
export async function showBadge(tabId, text, title) {
  const setColor = (color) => chrome.action.setBadgeBackgroundColor({ tabId, color });
  clearTimeout(timers.get(tabId));
  const clear = async () => {
    timers.delete(tabId);
    if (title) await chrome.action.setTitle({ tabId, title: chrome.runtime.getManifest().action.default_title });
    if (!(await restoreBadge(tabId))) await setColor(GREY);
  };
  timers.set(tabId, setTimeout(() => clear().catch(() => {}), BADGE_MS));
  try {
    await setColor(DARK);
    await chrome.action.setBadgeText({ tabId, text });
    if (title) await chrome.action.setTitle({ tabId, title });
  } catch {
    // The tab is closed.
  }
}
