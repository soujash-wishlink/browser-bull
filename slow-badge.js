// Which tabs are slow, and their sign on the toolbar icon. See slow.js.
export const TABS = "slowTabs"; // Tab id to its choice (milliseconds as text, or "fail"), in the memory of Chrome.
const COLOR = "#1f1f21";

export const getSlowTabs = async () => (await chrome.storage.session.get(TABS))[TABS] ?? {};

export function showSlowBadge(tabId, choice) {
  const text = choice === "fail" ? "fail" : choice ? "slow" : null; // Null is the speed again.
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  if (choice) chrome.action.setBadgeBackgroundColor({ tabId, color: COLOR }).catch(() => {});
}

// Puts the badge back after another tool used it for a moment.
export async function restoreBadge(tabId) {
  const { [tabId]: choice } = await getSlowTabs();
  showSlowBadge(tabId, choice);
  return Boolean(choice);
}
