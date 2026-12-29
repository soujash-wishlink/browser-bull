// Finds the extra tabs: tabs with exactly the same address as another tab, also
// after the #. It never picks a tab that is in front, pinned or playing sound,
// and it leaves at least one tab in each window.
const isProtected = (tab) => tab.active || tab.pinned || tab.audible;

export function findDuplicates(tabs) {
  const groups = new Map();
  for (const tab of tabs) {
    // Without an address, this is one of Chrome's own pages. A tab that is on its
    // way to another page is not a duplicate.
    if (!/^https?:/.test(tab.url ?? "") || (tab.pendingUrl && tab.pendingUrl !== tab.url)) continue;
    groups.set(tab.url, [...(groups.get(tab.url) ?? []), tab]);
  }
  const extra = new Set();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const open = group.filter((tab) => !isProtected(tab));
    if (open.length === group.length) {
      // Keep the tab that was used last.
      open.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
      open.shift();
    }
    for (const tab of open) extra.add(tab);
  }
  for (const id of new Set(tabs.map((tab) => tab.windowId))) {
    const inWindow = tabs.filter((tab) => tab.windowId === id);
    if (inWindow.every((tab) => extra.has(tab))) extra.delete(inWindow[0]);
  }
  return tabs.filter((tab) => extra.has(tab));
}

export const countTabs = (count) => `${count} ${count === 1 ? "tab" : "tabs"}`;
