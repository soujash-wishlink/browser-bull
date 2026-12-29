import { markMatches, searchTabs, siteName } from "./match.js";

const query = document.getElementById("query");
const list = document.getElementById("list");
const empty = document.getElementById("empty");
let found = [];
let selected = 0;

// All tabs of all windows, without the tab in front: the user is there already.
const tabs = Promise.all([
  chrome.tabs.query({}),
  chrome.tabs.query({ active: true, lastFocusedWindow: true }),
]).then(([all, [front]]) =>
  all.filter(({ id, url }) => id !== front?.id && url !== location.href),
);

// Chrome's own store of site icons, so this does not load anything.
function iconOf({ url }) {
  const icon = new URL(chrome.runtime.getURL("/_favicon/"));
  icon.search = new URLSearchParams({ pageUrl: url, size: "32" });
  return icon.href;
}

function fill(element, text) {
  for (const { text: part, match } of markMatches(text, query.value)) {
    const piece = match ? document.createElement("b") : document.createTextNode("");
    piece.textContent = part;
    element.append(piece);
  }
}

function createItem(tab, index) {
  const item = document.createElement("li");
  item.id = `tab-${index}`;
  item.setAttribute("role", "option");
  const icon = document.createElement("img");
  icon.src = iconOf(tab);
  icon.alt = "";
  const title = document.createElement("span");
  title.className = "title";
  fill(title, tab.title || tab.url);
  const address = document.createElement("span");
  address.className = "address";
  fill(address, siteName(tab.url));
  item.append(icon, title, address);
  item.title = tab.url;
  item.addEventListener("mousemove", () => index !== selected && select(index));
  item.addEventListener("click", () => jump(tab));
  return item;
}

function select(index) {
  list.children[selected]?.setAttribute("aria-selected", "false");
  selected = index;
  const item = list.children[selected];
  item?.setAttribute("aria-selected", "true");
  item?.scrollIntoView({ block: "nearest" });
  query.setAttribute("aria-activedescendant", item?.id ?? "");
}

async function render() {
  found = searchTabs(await tabs, query.value);
  list.replaceChildren(...found.map(createItem));
  list.hidden = found.length === 0;
  empty.hidden = found.length > 0;
  select(0);
}

// The background worker goes to the tab, because this page closes as soon as
// another tab or window comes to the front.
function jump(tab) {
  if (!tab) return;
  chrome.runtime.sendMessage({ jumpTo: { id: tab.id, windowId: tab.windowId } });
  window.close();
}

query.addEventListener("input", render);
query.addEventListener("keydown", (event) => {
  if (event.isComposing) return; // Enter ends the word in some languages.
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (step && found.length > 0) select((selected + step + found.length) % found.length);
  else if (event.key === "Enter") jump(found[selected]);
  else if (event.key === "Escape") window.close();
  else return;
  event.preventDefault();
});
render();
