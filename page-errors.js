// Remembers the errors of each page for the Page errors row. They stay in the memory of
// Chrome, until the tab closes or goes to another page.
const MOST = 30; // Different errors.
const MOST_LETTERS = 600;
const OLD_MS = 500;
const keyOf = (tabId) => `pageErrors:${tabId}`;

let last = Promise.resolve(); // One change at a time, because each one reads first.
function change(tabId, update) {
  last = last.then(async () => {
    const key = keyOf(tabId);
    const { [key]: log } = await chrome.storage.session.get(key);
    const next = update(log);
    if (!next) return;
    await chrome.storage.session.set({ [key]: next });
    chrome.runtime.sendMessage({ errorsChanged: tabId }).catch(() => {}); // The panel can be closed.
  }).catch((error) => console.log("Page errors failed:", error));
}

// The same error again only counts up.
export function addErrors(log, errors) {
  const list = [...log.list];
  for (const { kind, text, where, time } of errors) {
    const at = list.findIndex((item) => item.text === text && item.where === where);
    const old = at < 0 ? { count: 0 } : list.splice(at, 1)[0];
    list.push({ kind, text: text.slice(0, MOST_LETTERS), where, time, count: old.count + 1 });
  }
  return { ...log, count: log.count + errors.length, list: list.slice(-MOST) };
}

globalThis.chrome?.runtime?.onMessage.addListener((message, { tab, frameId }, answer) => {
  const { pageStart, pageErrors, start, errorsOf } = message;
  if (tab && pageStart !== undefined && frameId === 0) {
    // The first errors can arrive before this.
    change(tab.id, (log) => (log && log.start >= pageStart - OLD_MS ? null : { start: pageStart, count: 0, list: [] }));
  }
  if (tab && Array.isArray(pageErrors)) {
    change(tab.id, (log) => {
      // A frame can start later than its page. A page that starts later is the next one.
      if (frameId === 0 && (!log || log.start < start - OLD_MS)) log = { start, count: 0, list: [] };
      if (!log || start < log.start - OLD_MS) return null; // Of the page before.
      return addErrors(log, pageErrors);
    });
  }
  if (errorsOf === undefined) return;
  last.then(() => chrome.storage.session.get(keyOf(errorsOf))).then(({ [keyOf(errorsOf)]: log }) => answer(log ?? null));
  return true;
});

globalThis.chrome?.tabs?.onRemoved.addListener((tabId) => {
  last = last.then(() => chrome.storage.session.remove(keyOf(tabId)));
});
