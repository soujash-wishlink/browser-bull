// Finds open tabs by a few letters of the title or the address.
const plain = (text) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // So that "cafe" finds "café".
    .toLowerCase();

export function shortAddress(url) {
  try {
    const { protocol, host, pathname } = new URL(url);
    if (!/^https?:$/.test(protocol)) return url.replace(/\/$/, "");
    return host.replace(/^www\./, "") + (pathname === "/" ? "" : pathname);
  } catch {
    return url;
  }
}

// The name of the site, or the whole address of one of Chrome's own pages.
export function siteName(url) {
  return /^https?:/.test(url) ? shortAddress(url).split("/")[0] : shortAddress(url);
}

// How well one word fits, from 4 (the title starts with it) to 0 (not found).
function rate(word, title, address) {
  if (title.startsWith(word)) return 4;
  const at = title.indexOf(word);
  if (at > 0 && title.split(/[^\p{L}\p{N}]+/u).some((part) => part.startsWith(word))) return 3;
  if (address.startsWith(word)) return 3;
  if (at > 0) return 2;
  return address.includes(word) ? 1 : 0;
}

// Returns the tabs that have every word, best first. Tabs that fit equally well,
// and all tabs when nothing is typed, start with the one at the right end of the browser,
// because new tabs open there. Of two best ones, the one in this window is first.
export function searchTabs(tabs, query, hereId) {
  const isOther = ({ windowId }) => (windowId === hereId ? 0 : 1);
  const words = plain(query).split(/\s+/).filter(Boolean);
  return tabs
    .map((tab) => {
      const title = plain(tab.title ?? "");
      const address = plain(shortAddress(tab.url ?? ""));
      const rates = words.map((word) => rate(word, title, address));
      return { tab, score: rates.includes(0) ? -1 : rates.reduce((sum, rate) => sum + rate, 0) };
    })
    .filter(({ score }) => score >= 0)
    .sort((a, b) => b.score - a.score || isOther(a.tab) - isOther(b.tab) || a.tab.windowId - b.tab.windowId || b.tab.index - a.tab.index)
    .map(({ tab }) => tab);
}

// The tab of this window that the user had in front before this one.
export function findLast(tabs, windowId, frontId) {
  return tabs
    .filter((tab) => tab.windowId === windowId && tab.id !== frontId)
    .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
}

// Puts the found tabs in one group for each window. The browser gives no numbers, so the
// windows count from 1 in the order in which they were opened. The number of a window comes
// from all tabs, so that it stays the same while the user types. placeOf(id) gives a window the place of another.
export function groupByWindow(found, all, hereId, placeOf = (id) => id) {
  const ids = [...new Set(all.map(({ windowId }) => windowId))].sort((a, b) => placeOf(a) - placeOf(b));
  return ids
    .map((id, i) => ({
      id,
      name: `Window ${i + 1}`,
      isHere: id === hereId,
      count: all.filter(({ windowId }) => windowId === id).length,
      tabs: found.filter(({ windowId }) => windowId === id),
    }))
    .filter(({ tabs }) => tabs.length > 0);
}

// The number that goes to a tab with Command or Ctrl in the browser: 1 to 8 from the left, and
// 9 for the last tab. The others have none.
export function keyNumber(index, lastIndex) {
  if (index < 8) return index + 1;
  return index === lastIndex ? 9 : null;
}

// Says if a tab is the "next" or the "previous" one of the tab in front. After the last tab, the
// browser starts again with the first. With two tabs, the other one is the next.
export function neighborOf(index, frontIndex, lastIndex) {
  if (index === frontIndex) return null;
  if (index === (frontIndex === lastIndex ? 0 : frontIndex + 1)) return "next";
  return index === (frontIndex === 0 ? lastIndex : frontIndex - 1) ? "previous" : null;
}

// The place in the browser for a tab that lands above or below another one in the list. The
// list is turned around, so above in the list is to the right in the browser.
export function dropIndex(tab, target, isAbove) {
  const isBefore = tab.windowId === target.windowId && tab.index < target.index;
  return target.index - (isBefore ? 1 : 0) + (isAbove ? 1 : 0);
}

// Splits a text into parts, and marks the letters that a word of the query found.
export function markMatches(text, query) {
  const letters = [...text];
  const starts = []; // For each letter, its place in the plain text.
  let whole = "";
  for (const letter of letters) {
    starts.push(whole.length);
    whole += plain(letter);
  }
  const marked = letters.map(() => false);
  for (const word of plain(query).split(/\s+/).filter(Boolean)) {
    const at = whole.indexOf(word);
    if (at < 0) continue;
    for (let i = 0; i < letters.length; i++) {
      if (starts[i] >= at && starts[i] < at + word.length) marked[i] = true;
    }
  }
  const parts = [];
  letters.forEach((letter, i) => {
    if (parts.at(-1)?.match === marked[i]) parts.at(-1).text += letter;
    else parts.push({ text: letter, match: marked[i] });
  });
  return parts;
}
