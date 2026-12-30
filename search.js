import { groupByWindow, markMatches, searchTabs, siteName } from "./match.js";

const query = document.getElementById("query");
const list = document.getElementById("list");
const empty = document.getElementById("empty");
let found = [];
let items = []; // The rows of the found tabs.
let selected = 0;

// All tabs of all windows, without the tab in front: the user is there already.
async function readTabs() {
  const [all, current] = await Promise.all([chrome.tabs.query({}), chrome.windows.getCurrent()]);
  const others = all.filter(({ url }) => url !== location.href);
  const active = others.filter((tab) => tab.active);
  // The search can have a window of its own. Then the window before it counts.
  const here =
    active.find(({ windowId }) => windowId === current.id) ??
    active.sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
  const tabs = others.filter(({ id }) => id !== here?.id);
  const windowId = here?.windowId;
  return { tabs, windowId, hasOthers: tabs.some((tab) => tab.windowId !== windowId) };
}
let open = readTabs();

// Chrome's own store of site icons, so this does not load anything.
function iconOf({ url }) {
  const icon = new URL(chrome.runtime.getURL("/_favicon/"));
  icon.search = new URLSearchParams({ pageUrl: url, size: "32" });
  return icon.href;
}

// Says if an icon is hard to see, such as a black one in the dark look.
const isDark = matchMedia("(prefers-color-scheme: dark)").matches;
const canvas = new OffscreenCanvas(16, 16).getContext("2d", { willReadFrequently: true });

function isFaint(icon) {
  canvas.clearRect(0, 0, 16, 16);
  canvas.drawImage(icon, 0, 0, 16, 16);
  const { data } = canvas.getImageData(0, 0, 16, 16);
  let light = 0;
  let solid = 0;
  for (let i = 0; i < data.length; i += 4) {
    const share = data[i + 3] / 255;
    solid += share;
    light += (share * (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11)) / 255;
  }
  // An icon with its own background, such as a black tile, is easy to see.
  if (solid === 0 || solid > 240) return false;
  return isDark ? light / solid < 0.3 : light / solid > 0.85;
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
  icon.addEventListener("load", () => icon.classList.toggle("faint", isFaint(icon)));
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

function createHeading(name) {
  const heading = document.createElement("li");
  heading.className = "heading";
  heading.setAttribute("role", "presentation");
  heading.textContent = name;
  return heading;
}

function select(index) {
  items[selected]?.setAttribute("aria-selected", "false");
  selected = index;
  const item = items[selected];
  item?.setAttribute("aria-selected", "true");
  item?.scrollIntoView({ block: "nearest" });
  if (index === 0) list.scrollTop = 0; // Also shows the heading.
  query.setAttribute("aria-activedescendant", item?.id ?? "");
}

// Keeps the selected tab, if its id is given and it is still in the list.
async function render(keptId) {
  const { tabs, windowId, hasOthers } = await open;
  const groups = groupByWindow(searchTabs(tabs, query.value), windowId);
  found = groups.flatMap((group) => group.tabs);
  items = found.map(createItem);
  list.replaceChildren(
    ...groups.flatMap((group) => {
      const rows = group.tabs.map((tab) => items[found.indexOf(tab)]);
      return hasOthers ? [createHeading(group.name), ...rows] : rows;
    }),
  );
  list.hidden = found.length === 0;
  empty.hidden = found.length > 0;
  const kept = found.findIndex(({ id }) => id === keptId);
  select(Math.max(0, kept));
}

// The background worker goes to the tab, because this page closes as soon as
// another tab or window comes to the front.
function jump(tab) {
  if (!tab) return;
  chrome.runtime.sendMessage({ jumpTo: { id: tab.id, windowId: tab.windowId } });
  window.close();
}

// The side panel can stay open while the tabs change.
let refresh = null;
function refreshSoon() {
  clearTimeout(refresh);
  refresh = setTimeout(() => {
    open = readTabs();
    render(found[selected]?.id);
  }, 150);
}
for (const event of ["onActivated", "onCreated", "onRemoved", "onAttached"]) {
  chrome.tabs[event].addListener(refreshSoon);
}
chrome.tabs.onUpdated.addListener((id, { title, url }) => {
  if (title || url) refreshSoon();
});

// The key closes the search again. The key that opened it can arrive here too.
const openedAt = Date.now();
chrome.runtime.onMessage.addListener(({ tabSearchKey }) => {
  if (tabSearchKey === undefined || Date.now() - openedAt < 500) return;
  chrome.windows.getCurrent().then(({ id }) => {
    if (id === tabSearchKey) window.close();
  });
});

query.addEventListener("input", () => render());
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
// Chrome gives the keys to the side panel only if the page asks for them.
window.focus();
query.focus();

// Only the user can move the side panel, in Chrome's settings. This helps once.
const KEEP = "keepSidePanelSide";
async function offerLeft() {
  const layout = await chrome.sidePanel.getLayout?.(); // Since Chrome 140.
  const { [KEEP]: isKept } = await chrome.storage.local.get(KEEP);
  const { type } = await chrome.windows.getCurrent();
  document.getElementById("side").hidden = layout?.side !== "right" || isKept || type !== "normal";
}
document.getElementById("to-left").addEventListener("click", () => {
  chrome.tabs.create({ url: "chrome://settings/?search=side+panel" });
});
document.getElementById("keep-side").addEventListener("click", async () => {
  await chrome.storage.local.set({ [KEEP]: true });
  offerLeft();
});
offerLeft();
