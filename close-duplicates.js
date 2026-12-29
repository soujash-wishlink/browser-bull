// Closes the extra tabs, and opens them again on Undo.
import { countTabs, findDuplicates } from "./duplicates.js";
import { showNotice } from "./notice.js";
import { createTask } from "./tasks.js";

const UNDO_KEY_MS = 15_000; // The key works as Undo for this time.
const REPEAT_MS = 1000; // A key that is held down must not undo.
const NOTICE_MS = 4000;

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

function start() {
  return alone(async () => {
    const extra = findDuplicates(await chrome.tabs.query({ windowType: "normal" }));
    if (extra.length === 0) return;
    const time = Date.now();
    await Promise.allSettled(extra.map(({ id }) => chrome.tabs.remove(id)));
    // A page can ask to stay open, so look which tabs are really closed.
    const left = new Set((await chrome.tabs.query({})).map(({ id }) => id));
    const closed = extra
      .filter(({ id }) => !left.has(id))
      .map(({ url, windowId, index }) => ({ url, windowId, index }));
    task.set({ text: `Closed ${countTabs(closed.length)}`, closed, time });
  });
}

function undo() {
  return alone(async () => {
    const { closed, time } = task.state ?? {};
    if (!closed?.length) return;
    task.set({ text: "Opening the tabs…" });
    const front = await chrome.windows.getLastFocused();
    const active = await chrome.tabs.query({ active: true });
    // Chrome remembers the last 25 closed tabs, with their history.
    const remembered = (await chrome.sessions.getRecentlyClosed())
      .filter(({ tab, lastModified }) => tab && lastModified * 1000 >= time - 2000)
      .map(({ tab }) => tab);
    const opened = [];
    for (const { url, windowId, index } of closed) {
      const found = remembered.findIndex((tab) => tab.url === url);
      const [tab] = found < 0 ? [] : remembered.splice(found, 1);
      const restored = tab && (await chrome.sessions.restore(tab.sessionId).catch(() => null));
      const { id } = restored?.tab ?? (await chrome.tabs.create({ url, active: false }));
      opened.push({ id, windowId, index });
    }
    // From left to right, so that each tab gets its old place. If the window is
    // closed now, the tab stays where it is.
    opened.sort((a, b) => a.index - b.index);
    for (const { id, windowId, index } of opened) {
      await chrome.tabs.move(id, { windowId, index }).catch(() => {});
    }
    // Chrome brings each restored tab to the front, so put the old ones back.
    for (const { id } of active) await chrome.tabs.update(id, { active: true }).catch(() => {});
    await chrome.windows.update(front.id, { focused: true });
    task.set({ text: `Opened ${countTabs(closed.length)}` });
  });
}

async function onKey(tab) {
  await task.restored;
  const extra = findDuplicates(await chrome.tabs.query({ windowType: "normal" }));
  const { closed, time = 0 } = task.state ?? {};
  const age = Date.now() - time;
  if (extra.length > 0) await start();
  else if (closed?.length && age < REPEAT_MS) return;
  else if (closed?.length && age < UNDO_KEY_MS) await undo();
  else return showNotice(tab.id, "No duplicate tabs");
  const again = task.state.closed?.length ? ". Press the key again to undo." : "";
  await showNotice(tab.id, task.state.text + again, NOTICE_MS);
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "close-duplicates") onKey(tab);
});
