import { formatBadge } from "./speed.js";

// Saves a result. Every open page shows it through chrome.storage.onChanged.
// mbps is null when the test failed.
export async function saveSpeed(mbps) {
  await chrome.storage.local.set({ speed: { mbps, time: Date.now() } });
  await chrome.action.setBadgeBackgroundColor({ color: "#b3261e" });
  await chrome.action.setBadgeTextColor({ color: "#ffffff" });
  await chrome.action.setBadgeText({ text: mbps === null ? "" : formatBadge(mbps) });
}
