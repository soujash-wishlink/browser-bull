// Closes the stale duplicates. Chrome's own key opens a closed tab again.
import { countTabs, findDuplicates } from "./duplicates.js";
import { showNotice } from "./notice.js";

let busy = false;

// Closes the extra tabs in this window, and returns the message for the user.
async function close(windowId) {
  const { extra, withWork } = await findDuplicates(windowId);
  await Promise.allSettled(extra.map(({ id }) => chrome.tabs.remove(id)));
  // A page can ask to stay open, so look which tabs are really closed.
  const left = new Set((await chrome.tabs.query({ windowId })).map(({ id }) => id));
  const closed = extra.filter(({ id }) => !left.has(id)).length;
  const parts = [];
  if (closed > 0) parts.push(`Closed ${countTabs(closed)}`);
  if (withWork > 0) parts.push(`Kept ${countTabs(withWork)} with your work`);
  return parts.join(". ") || "No duplicate tabs";
}

async function onKey({ id, windowId }) {
  if (busy) return; // The key repeats when it is held down.
  busy = true;
  try {
    await showNotice(id, await close(windowId));
  } catch (error) {
    console.log("Close duplicates failed:", error);
    await showNotice(id, "Could not close the tabs");
  } finally {
    busy = false;
  }
}

chrome.commands.onCommand.addListener((command, tab) => {
  // Without a tab, a window that is not a browser window is in front.
  if (command === "close-duplicates" && tab) onKey(tab);
});
