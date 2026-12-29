// Closes the extra tabs, and opens them again on Undo.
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

const findIn = async (windowId) => findDuplicates(await chrome.tabs.query({ windowId }));

// Closes the extra tabs in the window of this tab.
function start({ windowId }) {
  return alone(async () => {
    const extra = await findIn(windowId);
    if (extra.length === 0) return;
    const time = Date.now();
    // If the tab in front closes, go to the same page in the tab that stays.
    const front = extra.find(({ tab }) => tab.active);
    if (front) await chrome.tabs.update(front.kept.id, { active: true });
    await Promise.allSettled(extra.map(({ tab }) => chrome.tabs.remove(tab.id)));
    // A page can ask to stay open, so look which tabs are really closed.
    const left = new Set((await chrome.tabs.query({ windowId })).map(({ id }) => id));
    const closed = extra
      .filter(({ tab }) => !left.has(tab.id))
      .map(({ tab: { url, index, active } }) => ({ url, index, active }));
    task.set({ text: `Closed ${countTabs(closed.length)}`, closed, time, windowId });
  });
}

function undo() {
  return alone(async () => {
    const { closed, time, windowId } = task.state ?? {};
    if (!closed?.length) return;
    task.set({ text: "Opening the tabs…", windowId });
    const front = await chrome.windows.getLastFocused();
    const active = await chrome.tabs.query({ active: true });
    // Chrome remembers the last 25 closed tabs, with their history.
    const remembered = (await chrome.sessions.getRecentlyClosed())
      .filter(({ tab, lastModified }) => tab && lastModified * 1000 >= time - 2000)
      .map(({ tab }) => tab);
    const opened = [];
    for (const { url, index, active: inFront } of closed) {
      const found = remembered.findIndex((tab) => tab.url === url);
      const [tab] = found < 0 ? [] : remembered.splice(found, 1);
      const restored = tab && (await chrome.sessions.restore(tab.sessionId).catch(() => null));
      const { id } = restored?.tab ?? (await chrome.tabs.create({ url, active: false }));
      opened.push({ id, index, inFront });
    }
    // From left to right, so that each tab gets its old place. If the window is
    // closed now, the tab stays where it is.
    opened.sort((a, b) => a.index - b.index);
    for (const { id, index } of opened) {
      await chrome.tabs.move(id, { windowId, index }).catch(() => {});
    }
    // Chrome brings each restored tab to the front, so put the old ones back.
    active.push(...opened.filter(({ inFront }) => inFront));
    for (const { id } of active) await chrome.tabs.update(id, { active: true }).catch(() => {});
    await chrome.windows.update(front.id, { focused: true });
    task.set({ text: `Opened ${countTabs(closed.length)}`, windowId });
  });
}

chrome.commands.onCommand.addListener(async (command, { id, windowId }) => {
  if (command !== "close-duplicates") return;
  if ((await findIn(windowId)).length === 0) return showNotice(id, "No duplicate tabs");
  await start({ windowId });
  const [front] = await chrome.tabs.query({ active: true, windowId });
  await showNotice(front.id, task.state.text);
});
