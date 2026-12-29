// Finds the stale duplicates of one window: older copies of a tab with exactly the
// same address, also after the #. The copy that was opened last always stays. The
// tab in front, a pinned tab, a tab that plays sound and a tab with the user's
// work are not stale.
const isInUse = (tab) => tab.active || tab.pinned || tab.audible;
const NEW_TAB = "chrome://newtab/";
const ANSWER_MS = 1000;

// Returns the older copies that are not in use.
export function findOlder(tabs) {
  const groups = new Map();
  for (const tab of tabs) {
    // Websites and Chrome's own pages. A page of another extension can hold work,
    // and it does not answer. A tab on its way to another page is not a duplicate.
    if (!/^(https?|chrome):/.test(tab.url ?? "")) continue;
    if (tab.pendingUrl && tab.pendingUrl !== tab.url) continue;
    groups.set(tab.url, [...(groups.get(tab.url) ?? []), tab]);
  }
  return [...groups.values()].flatMap((group) => {
    group.sort((a, b) => b.id - a.id); // Chrome gives a newer tab a higher id.
    // New tabs are all empty, so one is enough: the one in front, if there is one.
    if (group[0].url === NEW_TAB) group.sort((a, b) => Boolean(b.active) - Boolean(a.active));
    return group.slice(1).filter((tab) => !isInUse(tab));
  });
}

// Asks the page. See work.js. If a page does not answer, its tab stays open.
async function hasWork(tab) {
  if (tab.discarded) return false; // Chrome does not put a tab with typed text to sleep.
  const answers = chrome.scripting
    .executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: () => globalThis.browserBullHasWork?.() ?? null,
    })
    .then(
      (frames) => frames.some(({ frameId, result }) => result || (frameId === 0 && result === null)),
      () => false, // An error page, a PDF, or one of Chrome's own pages.
    );
  const late = new Promise((resolve) => setTimeout(resolve, ANSWER_MS, true));
  return Promise.race([answers, late]);
}

// Returns the tabs to close, and how many older copies stay because of work.
export async function findDuplicates(windowId) {
  const older = findOlder(await chrome.tabs.query({ windowId }));
  const work = await Promise.all(older.map(hasWork));
  return { extra: older.filter((_, i) => !work[i]), withWork: work.filter(Boolean).length };
}

export const countTabs = (count) => `${count} ${count === 1 ? "tab" : "tabs"}`;
