// Finds the extra tabs of one window: tabs with exactly the same address as
// another tab, also after the #. It keeps the tab that was opened last. It never
// picks a pinned tab or a tab that plays sound, and keeps that one instead.
const isProtected = (tab) => tab.pinned || tab.audible;

// Returns [{ tab, kept }]: each tab to close, and the tab that stays open for it.
export function findDuplicates(tabs) {
  const groups = new Map();
  for (const tab of tabs) {
    // Without an address, this is one of Chrome's own pages. A tab that is on its
    // way to another page is not a duplicate.
    if (!/^https?:/.test(tab.url ?? "") || (tab.pendingUrl && tab.pendingUrl !== tab.url)) continue;
    groups.set(tab.url, [...(groups.get(tab.url) ?? []), tab]);
  }
  return [...groups.values()].flatMap((group) => {
    group.sort((a, b) => b.id - a.id); // Chrome gives a newer tab a higher id.
    const kept = group.find(isProtected) ?? group[0];
    return group
      .filter((tab) => tab !== kept && !isProtected(tab))
      .map((tab) => ({ tab, kept }));
  });
}

export const countTabs = (count) => `${count} ${count === 1 ? "tab" : "tabs"}`;
