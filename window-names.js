// The names that the user gives to windows. The browser gives a window another id after a
// restart, so each name also keeps the pages of its window, and finds it again by them.
const MAX_NAMES = 20;
const MAX_PAGES = 50;

// Without the part after "?" or "#", which can hold secrets, and without empty tabs.
export function pagesOf(tabs) {
  const pages = tabs.map(({ url = "" }) => url.split(/[?#]/)[0]).filter((page) => /^(https?|file):/.test(page));
  return [...new Set(pages)].slice(0, MAX_PAGES);
}

// Takes [{ id, name, pages }] and the open windows as [{ id, pages }]. A name whose window is
// gone goes to the window that has at least half of its pages.
export function matchNames(names, windows) {
  const open = new Map(windows.map(({ id, pages }) => [id, pages]));
  const taken = new Set(names.map(({ id }) => id).filter((id) => open.has(id)));
  return names.slice(-MAX_NAMES).map((entry) => {
    let { id } = entry;
    if (!open.has(id)) {
      const share = ({ pages }) => entry.pages.filter((page) => pages.includes(page)).length / entry.pages.length;
      const [best] = windows
        .filter((window) => !taken.has(window.id) && share(window) >= 0.5)
        .sort((a, b) => share(b) - share(a));
      if (!best) return entry;
      id = best.id;
      taken.add(id);
    }
    return { id, name: entry.name, pages: open.get(id) };
  });
}
