// Closes the stale duplicates, and opens them again on Undo.
import { countTabs, findDuplicates } from "./duplicates.js";
import { showNotice } from "./notice.js";
import { createTask } from "./tasks.js";

const task = createTask("duplicates", { start, undo });
let busy = false;

// One action at a time, because each one reads the tabs and then changes them.
async function alone(action) {
  if (busy) return;
  busy = true;
  try {
    await action();
  } catch (error) {
    console.log("Close duplicates failed:", error);
    task.set({ text: "That did not work" });
  } finally {
    busy = false;
  }
}

// Closes the extra tabs in the window of this tab.
function start({ windowId }) {
  return alone(async () => {
    const { extra } = await findDuplicates(windowId);
    if (extra.length === 0) return;
    await Promise.allSettled(extra.map(({ id }) => chrome.tabs.remove(id)));
    // A page can ask to stay open, so look which tabs are really closed.
    const left = new Set((await chrome.tabs.query({ windowId })).map(({ id }) => id));
    const closed = extra
      .filter(({ id }) => !left.has(id))
      .map(({ url, index }) => ({ url, index }));
    const text = `Closed ${countTabs(closed.length)}`;
    task.set({ text, closed, windowId });
  });
}

function undo() {
  return alone(async () => {
    const { closed, windowId } = task.state ?? {};
    if (!closed?.length) return;
    task.set({ text: "Opening the tabs…", windowId });
    // From left to right, so that each tab gets its old place. If the window is
    // closed now, the tab opens in the window in front.
    for (const { url, index } of closed.sort((a, b) => a.index - b.index)) {
      const tab = { url, active: false };
      await chrome.tabs
        .create({ ...tab, windowId, index })
        .catch(() => chrome.tabs.create(tab));
    }
    task.set({ text: `Opened ${countTabs(closed.length)}`, windowId });
  });
}

async function onKey({ id, windowId }) {
  const { extra, withWork } = await findDuplicates(windowId);
  const kept = withWork ? `Kept ${countTabs(withWork)} with your work` : "";
  if (extra.length === 0) return showNotice(id, kept || "No duplicate tabs");
  await start({ windowId });
  await showNotice(id, [task.state.text, kept].filter(Boolean).join(". "));
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "close-duplicates") onKey(tab);
});

// Chrome adds content scripts only to pages that load after the install, so this
// adds work.js to the pages that are already open.
chrome.runtime.onInstalled.addListener(async () => {
  for (const { id } of await chrome.tabs.query({ url: "<all_urls>", discarded: false })) {
    chrome.scripting
      .executeScript({ target: { tabId: id, allFrames: true }, files: ["work.js"] })
      .catch(() => {}); // Chrome blocks some pages, such as the Web Store.
  }
});
