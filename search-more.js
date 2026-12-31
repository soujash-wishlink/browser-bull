// What the tab search offers when no open tab fits: pages from the history and the bookmarks,
// and a search on the web. It reads them only then, and nothing of it leaves the browser before
// the user opens a row.
import { createDrawing, createIcon } from "./search-icons.js";
import { searchTabs, siteName } from "./match.js";

const MOST = 6;
const MOST_READ = 200;

// Returns [{ id, title, url, isBookmark }] and at the end { id, title, text } for the web.
export async function findMore(query) {
  const text = query.trim();
  const [visited, marked] = await Promise.all([
    chrome.history.search({ text, startTime: 0, maxResults: MOST_READ }).catch(() => []),
    chrome.bookmarks.search(text).catch(() => []),
  ]);
  return [...mergePages(visited, marked, text), { id: "web", title: `Search the web for “${text}”`, text }];
}

// The best fit is first. Of two that fit equally well, it is the one that the user visits more.
export function mergePages(visited, marked, query) {
  const pages = new Map();
  for (const { url, title, visitCount = 0, typedCount = 0 } of visited) {
    pages.set(url, { id: `page ${url}`, title, url, isBookmark: false, windowId: 0, index: visitCount + 3 * typedCount });
  }
  for (const { url, title } of marked) {
    if (!url) continue; // A folder.
    const known = pages.get(url);
    pages.set(url, { id: `page ${url}`, title: title || known?.title, url, isBookmark: true, windowId: 0, index: known?.index ?? 0 });
  }
  const seen = new Set();
  return searchTabs([...pages.values()].filter(({ url }) => /^https?:/.test(url)), query)
    .filter(({ title, url }) => {
      // One page can have many addresses, such as one for each filter.
      const name = `${title || url} ${siteName(url)}`;
      return !seen.has(name) && seen.add(name);
    })
    .slice(0, MOST)
    .map(({ id, title, url, isBookmark }) => ({ id, title, url, isBookmark }));
}

export const isMore = (entry) => typeof entry?.id === "string";

export async function openMore({ url, text }, windowId) {
  if (url) await chrome.tabs.create({ windowId, url });
  else await chrome.search.query({ text, disposition: "NEW_TAB" }); // With the search engine of the browser.
}

export function createMoreHeading() {
  const heading = document.createElement("li");
  heading.className = "heading plain";
  heading.setAttribute("role", "presentation");
  heading.textContent = "Not open now";
  return heading;
}

// fill(element, text) writes a text and marks the letters that the user typed.
export function createMoreRow({ title, url, isBookmark }, fill) {
  const row = document.createElement("li");
  row.setAttribute("role", "option");
  const name = document.createElement("span");
  name.className = "title";
  if (!url) {
    name.textContent = title;
    row.append(createDrawing("glass"), name);
    return row;
  }
  fill(name, title || siteName(url));
  const address = document.createElement("span");
  address.className = "address";
  fill(address, siteName(url));
  row.title = url;
  row.append(createIcon(url), name, ...(isBookmark ? [createDrawing("star")] : []), address);
  return row;
}
