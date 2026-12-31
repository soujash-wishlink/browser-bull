import { leave, setUpSide, VISIT } from "./side-page.js";
import {
  bringOut,
  createBehind,
  findNames,
  isKeptFolded,
  isWaiting,
  placeOf,
  readKept,
  setFold,
  setName,
  watchKept,
  watchNames,
} from "./search-windows.js";
import { orderVideo, videoOf, watchVideos } from "./search-videos.js";
import { drawClosed, setUpClosed } from "./search-closed.js";
import { createMoreHeading, createMoreRow, findMore, isMore, openMore } from "./search-more.js";
import { createDrawing, createIcon, iconOf, renewIcon } from "./search-icons.js";
import { setUpDrag } from "./search-drag.js";
import { dropIndex, findLast, groupByWindow, keyNumber, markMatches, neighborOf, searchClose, searchTabs, shortAddress, siteName } from "./match.js";

const query = document.getElementById("query");
const list = document.getElementById("list");
const newWindow = document.getElementById("new-window");
let found = [];
let items = []; // The rows of the found tabs.
let selected = 0;
let own = null; // The window of this page.
chrome.windows.getCurrent().then((current) => (own = current));

// All tabs of all windows, and which one is in front.
async function readTabs() {
  const [all, current] = await Promise.all([chrome.tabs.query({}), chrome.windows.getCurrent()]);
  const tabs = all.filter(({ url }) => url !== location.href);
  // A tab that did not load yet has only the address where it goes.
  for (const tab of tabs) tab.url ||= tab.pendingUrl ?? "";
  const active = tabs.filter((tab) => tab.active);
  // The search can have a window of its own. Then the window before it counts.
  const here =
    active.find(({ windowId }) => windowId === current.id) ??
    active.sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
  const windowId = here?.windowId;
  const groups = new Map((await chrome.tabGroups.query({})).map((group) => [group.id, group]));
  return { tabs, groups, names: await findNames(tabs), windowId, frontId: here?.id, hasOthers: tabs.some((tab) => tab.windowId !== windowId) };
}
let open = readTabs();

// The keys of the browser that go to a tab. They work only in the window in front.
const OTHER = { number: "Ctrl ", next: "Ctrl ⇥", previous: "Ctrl ⇧⇥" };
const KEYS = {
  mac: { number: "⌘", next: "⌥⌘→", previous: "⌥⌘←" },
  linux: { ...OTHER, number: "Alt " },
};
const readKeys = chrome.runtime.getPlatformInfo().then(({ os }) => KEYS[os] ?? OTHER);

// One key for each tab, so that the icons stay in line. The next and the previous tab show the
// key for that, and their number is in the title.
function createKey(keys, number, neighbor) {
  const key = document.createElement("span");
  key.className = "key";
  const texts = [neighbor && keys[neighbor], number && keys.number + number].filter(Boolean);
  key.textContent = texts[0] ?? "";
  if (texts.length > 0) key.title = `${texts.join(" or ")} goes to this tab`;
  return key;
}

function fill(element, text) {
  element.textContent = "";
  for (const { text: part, match } of markMatches(text, query.value)) {
    const piece = match ? document.createElement("b") : document.createTextNode("");
    piece.textContent = part;
    element.append(piece);
  }
}

// The buttons of a tab with a video: previous, play or pause, and next.
function drawMedia(box, tabId) {
  const video = videoOf(tabId);
  const [previous, play, next] = box.children;
  box.hidden = !video;
  previous.hidden = next.hidden = !video?.hasNext;
  play.classList.toggle("playing", Boolean(video?.isPlaying));
  play.title = video?.isPlaying ? "Pause" : "Play";
}
watchVideos((tabId) => {
  const item = items[found.findIndex(({ id }) => id === tabId)];
  if (item) drawMedia(item.querySelector(".media"), tabId);
});

function createMedia(tabId) {
  const box = document.createElement("span");
  box.className = "media";
  const add = (name, title, getOrder) => {
    const button = document.createElement("span");
    button.className = name;
    button.title = title;
    button.addEventListener("click", () => orderVideo(tabId, getOrder()));
    box.append(button);
  };
  add("previous", "Previous", () => "previous");
  add("play", "", () => (videoOf(tabId)?.isPlaying ? "pause" : "play"));
  add("next", "Next", () => "next");
  box.addEventListener("click", (event) => event.stopPropagation()); // The row goes to the tab.
  drawMedia(box, tabId);
  return box;
}

// A tab that plays sound has a sign that turns the sound off and on.
function drawSound(sign, { audible, mutedInfo }) {
  const isMuted = Boolean(mutedInfo?.muted);
  sign.hidden = !audible && !isMuted;
  sign.classList.toggle("muted", isMuted);
  sign.title = isMuted ? "Turn the sound on" : "Turn the sound off";
}
function createSound(tab) {
  const sign = document.createElement("span");
  sign.className = "sound";
  sign.append(createDrawing("speaker"));
  sign.addEventListener("click", (event) => {
    event.stopPropagation(); // The row goes to the tab.
    chrome.tabs.update(tab.id, { muted: !sign.classList.contains("muted") }).catch(() => {});
  });
  drawSound(sign, tab);
  return sign;
}

// A coloured line at the side of each tab of a group, and the name of the group at its first tab.
function markGroup(item, { title, color }, isFirst) {
  item.classList.add("grouped");
  item.style.setProperty("--group", `var(--group-${color})`);
  if (!isFirst || !title) return;
  const name = document.createElement("span");
  name.className = "group-name";
  name.textContent = title;
  item.querySelector(".title").before(name);
}

const nameOf = ({ title, url }) => title || shortAddress(url) || "Loading";
function createItem(tab, index, isFront) {
  const item = document.createElement("li");
  item.id = `tab-${index}`;
  item.setAttribute("role", "option");
  const icon = createIcon(tab.url);
  const title = document.createElement("span");
  title.className = "title";
  fill(title, nameOf(tab));
  const address = document.createElement("span");
  address.className = "address";
  fill(address, siteName(tab.url));
  const close = document.createElement("span");
  close.className = "close";
  close.textContent = "✕";
  close.title = "Close this tab";
  close.addEventListener("click", (event) => {
    event.stopPropagation(); // The row goes to the tab.
    closeTab(tab, index);
  });
  if (isFront) {
    item.classList.add("front");
    item.setAttribute("aria-current", "true");
  }
  item.append(icon, title, address, createSound(tab), createMedia(tab.id), close);
  if (tab.pinned) title.before(createDrawing("pin"));
  item.title = tab.url;
  item.addEventListener("mousemove", () => index !== selected && select(index));
  item.addEventListener("click", () => visit(tab, index));
  item.addEventListener("mousedown", (event) => event.preventDefault()); // The search keeps the keys.
  return item;
}

// Closing a window closes many tabs, so the first click only asks.
const ASK_MS = 4000;
let asked = null; // The window that the user can close with one more click.
let askTimer = null;
function askToClose(windowId) {
  clearTimeout(askTimer);
  asked = windowId;
  if (windowId !== null) askTimer = setTimeout(() => askToClose(null), ASK_MS);
  if (!isNaming) redraw(); // The end of a new name does it too.
}

watchKept(refreshSoon);
watchNames(refreshSoon);

// Puts a text box in place of the name of a window. The list waits until it is gone.
const MAX_NAME = 40;
let isNaming = false;
function askName({ id, name, number }, label) {
  const box = document.createElement("input");
  box.className = "name";
  box.value = name === number ? "" : name;
  box.placeholder = number;
  box.maxLength = MAX_NAME;
  box.setAttribute("aria-label", `Name of ${number}`);
  const end = async (isSaved) => {
    if (!isNaming) return;
    isNaming = false;
    if (isSaved) await setName(id, box.value.trim());
    await refresh();
    query.focus();
  };
  box.addEventListener("mousedown", (event) => event.stopPropagation()); // The heading keeps the keys away.
  box.addEventListener("click", (event) => event.stopPropagation());
  box.addEventListener("blur", () => end(true));
  box.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter" || event.key === "Escape") end(event.key === "Enter");
  });
  isNaming = true;
  label.replaceWith(box);
  window.focus();
  box.focus();
  box.select();
}

const isTyped = () => query.value.trim() !== "";
// All windows are open until the user folds one. A search shows what it found in all of them.
const isFolded = ({ id }) => !isTyped() && isKeptFolded(id);

// Rows slide open or closed.
const SLIDE = { duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160, easing: "ease" };
function slide(windowId, direction) {
  const shown = { height: "44px", opacity: 1, overflow: "hidden" };
  const rows = items.filter((_, index) => found[index].windowId === windowId);
  return Promise.all(rows.map((row) => row.animate([shown, { ...shown, height: "0", opacity: 0 }], { ...SLIDE, direction, fill: "forwards" }).finished));
}

async function toggle(group) {
  if (isTyped()) return;
  const willFold = !isFolded(group);
  if (willFold) await slide(group.id, "normal");
  setFold(group.id, willFold);
  await redraw();
  if (!willFold) await slide(group.id, "reverse");
}

function createHeading(group) {
  const { id, name, isHere, count, front, isOnly } = group;
  const heading = document.createElement("li");
  heading.className = "heading";
  heading.classList.toggle("folded", isFolded(group));
  heading.dataset.windowId = id;
  heading.setAttribute("role", "presentation");
  heading.addEventListener("click", (event) => {
    if (!event.target.closest(".close, .add, .rename")) toggle(group);
  });
  const label = document.createElement("strong");
  label.textContent = name;
  label.title = name;
  const rename = document.createElement("span");
  rename.className = "rename";
  rename.title = "Name this window";
  rename.append(document.getElementById("pencil").content.cloneNode(true));
  rename.addEventListener("click", () => askName(group, label));
  const tabs = `${count} ${count === 1 ? "tab" : "tabs"}`;
  const shown = isTyped() ? `${group.tabs.length} of ${tabs}` : tabs;
  const detail = document.createElement("span");
  detail.className = "detail";
  // A folded window shows its front tab on a line of its own. A click goes there.
  detail.textContent = [shown, isHere && !isOnly && "this window"].filter(Boolean).join(" · ");
  const add = document.createElement("span");
  add.className = "add";
  add.textContent = "+";
  add.title = `New tab in ${name}`;
  add.addEventListener("click", () => addTab(id));
  const close = document.createElement("span");
  const isAsked = asked === id;
  close.className = isAsked ? "close sure" : "close";
  close.textContent = isAsked ? `Close ${tabs}?` : "✕";
  close.title = isAsked ? "" : `Close ${name}`;
  close.addEventListener("click", ({ detail: clicks }) => {
    if (!isAsked) askToClose(id);
    else if (clicks === 1) chrome.windows.remove(id).catch(() => {}); // Not the end of a double click.
  });
  heading.addEventListener("mousedown", (event) => event.preventDefault()); // The search keeps the keys.
  close.hidden = isOnly; // The browser closes its last window itself.
  heading.append(label, detail, rename, add, close);
  if (isFolded(group) && front) {
    const line = document.createElement("span");
    line.className = "folded-front";
    const title = document.createElement("span");
    title.className = "title";
    title.textContent = nameOf(front);
    line.append(createIcon(front.url), title);
    line.addEventListener("click", (event) => {
      event.stopPropagation(); // The heading opens the window in the list.
      visit(front);
    });
    heading.append(line);
  }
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

let drawing = null; // The last render. Enter waits for it, so that it opens what the user typed.
let turn = 0;
function render(keptId, place) {
  drawing = draw(keptId, place, ++turn);
  return drawing;
}
// Selects the tab with the id, or else the row at the place. Without both, it selects the
// best fit, or the last used tab, so that Enter alone goes back to it.
async function draw(keptId, place, now) {
  const { tabs, groups: tabGroups, names, windowId, frontId, hasOthers } = await open;
  await readKept;
  const keys = await readKeys;
  let matches = searchTabs(tabs, query.value, windowId);
  let more = [];
  if (matches.length === 0 && isTyped()) {
    matches = searchClose(tabs, query.value, windowId);
    more = await findMore(query.value);
  }
  if (now !== turn) return; // A newer one is on its way.
  const groups = groupByWindow(matches, tabs, windowId, placeOf);
  for (const group of groups) {
    group.front = tabs.find((tab) => tab.active && tab.windowId === group.id);
    group.isOnly = !hasOthers;
    group.number = group.name;
    group.name = names.get(group.id) ?? group.number;
    if (isFolded(group)) group.tabs = [];
  }
  found = groups.flatMap((group) => group.tabs);
  items = found.map((tab, index) => createItem(tab, index, tab.id === frontId));
  const lastIndex = Math.max(...tabs.filter((tab) => tab.windowId === windowId).map(({ index }) => index));
  const frontIndex = tabs.find(({ id }) => id === frontId)?.index;
  found.forEach(({ windowId: id, index }, i) => {
    if (id !== windowId) return;
    items[i].prepend(createKey(keys, keyNumber(index, lastIndex), neighborOf(index, frontIndex, lastIndex)));
  });
  const named = new Set();
  found.forEach(({ groupId }, i) => {
    if (tabGroups.has(groupId)) markGroup(items[i], tabGroups.get(groupId), !named.has(groupId));
    named.add(groupId);
  });
  for (const entry of more) {
    const index = found.push(entry) - 1;
    const row = createMoreRow(entry, fill);
    row.id = `tab-${index}`;
    row.addEventListener("mousemove", () => index !== selected && select(index));
    row.addEventListener("click", () => visitMore(entry, index));
    row.addEventListener("mousedown", (event) => event.preventDefault()); // The search keeps the keys.
    items.push(row);
  }
  drawClosed(query.value);
  list.replaceChildren(
    ...groups.flatMap((group) => {
      const rows = group.tabs.map((tab) => items[found.indexOf(tab)]);
      return [createHeading(group), ...rows];
    }),
    ...(more.length > 0 ? [createMoreHeading(), ...items.slice(-more.length)] : []),
  );
  const first = () => (isTyped() ? matches[0] : findLast(tabs, windowId, frontId))?.id; // The best fit can be in any window.
  const id = keptId ?? (place === undefined ? first() : undefined);
  const kept = found.findIndex((tab) => tab.id === id);
  select(kept >= 0 ? kept : Math.max(0, Math.min(place ?? 0, found.length - 1)));
}

// Draws the list again in the same place.
async function redraw(keptId = found[selected]?.id) {
  const top = list.scrollTop;
  await render(keptId, selected);
  list.scrollTop = top;
}

// The background worker goes to the tab, because this page can close before it is done.
function goTo(tab) {
  if (tab.windowId !== own?.id || !tab.active) chrome.runtime.sendMessage({ jumpTo: { id: tab.id, windowId: tab.windowId } });
}

// Enter goes to the tab and ends the search.
async function jump(tab) {
  if (!tab) return;
  if (isMore(tab)) {
    await openPage(tab);
    return leave();
  }
  if (!(await openWaiting(tab, () => {}))) goTo(tab);
  leave();
}

async function openPage(entry) {
  const { windowId } = await open;
  await openMore(entry, windowId).catch((error) => console.log("The page did not open:", error));
  if (own?.type !== "normal") await chrome.windows.update(windowId, { focused: true });
}

// A click opens the page, and the list stays, as for a tab.
function visitMore(entry, index) {
  if (own?.type !== "normal") return jump(entry);
  select(index);
  return openPage(entry);
}

async function openWaiting(tab, onWindow) {
  if (!own || !isWaiting(tab.windowId)) return false;
  return bringOut(tab, own.id, onWindow).catch((error) => {
    console.log("The window did not open:", error);
    return false;
  });
}

// Opens the list in another window. Chrome allows this only soon after a click.
function showTabsIn(windowId) {
  chrome.runtime.sendMessage({ showTabsIn: windowId });
  chrome.sidePanel.open({ windowId }).catch((error) => console.log("The list did not open there:", error));
}

// A click goes to the tab, and the list stays for the next one. It also opens in the window
// of the tab. A search with a window of its own closes, because it would stay behind the tab.
async function visit(tab, index) {
  if (own?.type !== "normal") return jump(tab);
  if (index !== undefined) select(index);
  if (await openWaiting(tab, showTabsIn)) return;
  if (tab.windowId !== own.id) {
    showTabsIn(tab.windowId);
    refreshSoon();
  }
  goTo(tab);
}

// The next row takes its place, so the pointer can close one after the other.
async function closeTab({ id }, index) {
  await chrome.tabs.remove(id).catch(() => {}); // It is closed already.
  open = readTabs();
  await open;
  await pressEnd(); // The user can press the next one already.
  render(undefined, index);
}

// While the user types, the list is not in the order of the browser.
const drag = setUpDrag(list, {
  getRows: () => items,
  canDrag: () => !isTyped(),
  drop(row, above, below) {
    const tabOf = (part) => found[items.indexOf(part)];
    const tab = tabOf(row);
    if (tabOf(below)) return moveTab(tab, tabOf(below).windowId, dropIndex(tab, tabOf(below), true));
    if (tabOf(above)) return moveTab(tab, tabOf(above).windowId, dropIndex(tab, tabOf(above), false));
    return moveTab(tab, Number(above.dataset.windowId), -1); // Below a folded window: its newest tab.
  },
  zone: newWindow,
  leave: (row) => moveToNewWindow(found[items.indexOf(row)]),
  end: refresh,
});

async function moveToNewWindow({ id, windowId, incognito }) {
  const { tabs } = await open;
  if (tabs.filter((tab) => tab.windowId === windowId).length === 1) return; // It has its own window.
  try {
    await createBehind({ tabId: id, incognito }, own.id);
  } catch (error) {
    console.log("The browser did not move the tab:", error);
  }
}

newWindow.addEventListener("click", () => {
  createBehind({ incognito: own.incognito }, own.id);
});

// The tab opens in the background. A click on its row goes there.
function addTab(windowId) {
  setFold(windowId, false);
  chrome.tabs.create({ windowId, active: false });
}

async function moveTab(tab, windowId, index) {
  const isFront = items[found.indexOf(tab)].classList.contains("front");
  try {
    await chrome.tabs.move(tab.id, { windowId, index });
    // The front tab stays in front when it goes to another window.
    if (isFront && tab.windowId !== windowId) await chrome.tabs.update(tab.id, { active: true });
  } catch (error) {
    console.log("The browser did not move the tab:", error); // Such as to a private window.
  }
}

// The side panel can stay open while the tabs change.
let refreshTimer = null;
let shownFront = null; // The tab that was in front when the list last scrolled to it.
let followUntil = 0;
const FOLLOW_MS = 700; // The browser tells a few things after a change, and each draws the list again.

// Keeps the place of the list, but follows the tab in front when that changes.
async function refresh() {
  open = readTabs();
  const { frontId } = await open;
  await pressEnd();
  if (frontId !== shownFront) followUntil = Date.now() + FOLLOW_MS;
  shownFront = frontId;
  const isFollowing = Date.now() < followUntil && !isTyped();
  const wasSeen = isFrontSeen();
  await redraw(isFollowing ? frontId : undefined);
  if (isFollowing) showFront(SLIDE.duration > 0 ? "smooth" : "instant");
  else if (wasSeen && !isFrontSeen()) showFront("instant"); // New tabs above it pushed it away.
}

function isFrontSeen() {
  const front = list.querySelector(".front")?.getBoundingClientRect();
  const { top, bottom } = list.getBoundingClientRect();
  return Boolean(front) && front.bottom > top && front.bottom <= bottom + 1;
}

function showFront(behavior) {
  const item = list.querySelector(".front");
  if (item && item === items[0]) list.scrollTo({ top: 0, behavior }); // Also shows the heading.
  else item?.scrollIntoView({ block: "nearest", behavior });
}
const REFRESH_MS = 150;
let isPressed = false; // A row must not change between the press and the end of a click.
let isLate = false; // A change came during a press.
let waiters = []; // What goes on after the press.
const pressEnd = () => (isPressed ? new Promise((resolve) => waiters.push(resolve)) : undefined);
function refreshSoon() {
  // The first change starts the time, so that a page that changes all the time can't stop it.
  refreshTimer ??= setTimeout(() => {
    refreshTimer = null;
    if (isPressed) isLate = true;
    else if (!drag.isBusy() && !isNaming) refresh(); // The end of a drag or of a new name does it too.
  }, REFRESH_MS);
}
function endPress() {
  isPressed = false;
  if (isLate) refreshSoon();
  isLate = false;
  // The click comes right after this, and it must still find its row.
  setTimeout(() => waiters.splice(0).forEach((resolve) => resolve()));
}
list.addEventListener("pointerdown", () => (isPressed = true));
addEventListener("pointerup", endPress);
addEventListener("pointercancel", endPress);
addEventListener("pointermove", ({ buttons }) => isPressed && buttons === 0 && endPress()); // It went up outside.

for (const event of ["onActivated", "onCreated", "onRemoved", "onMoved", "onAttached", "onDetached"]) {
  chrome.tabs[event].addListener(refreshSoon);
}
// The page that gave its keys must have them again when the user comes back to it.
chrome.tabs.onActivated.addListener(() => pageKeys?.disconnect());
for (const event of ["onCreated", "onUpdated", "onRemoved"]) chrome.tabGroups[event].addListener(refreshSoon);
setUpClosed({ redraw: () => drawClosed(query.value), getWindowId: async () => (await open).windowId });
chrome.tabs.onUpdated.addListener((id, { title, url, favIconUrl, pinned, groupId, audible, mutedInfo }, tab) => {
  if (favIconUrl) renewIcon(tab.url);
  if (pinned !== undefined || groupId !== undefined) refreshSoon();
  const index = found.findIndex((other) => other.id === id);
  if (favIconUrl && index >= 0) items[index].querySelector("img").src = iconOf(tab.url);
  if ((audible !== undefined || mutedInfo) && index >= 0) {
    Object.assign(found[index], { audible: tab.audible, mutedInfo: tab.mutedInfo });
    drawSound(items[index].querySelector(".sound"), tab);
  }
  // Some pages change their title all the time. Then only the text of the row changes.
  if (url || index < 0 || isTyped()) {
    // A folded window shows only the title of its front tab.
    if (url || (title && (tab.active || isTyped()))) refreshSoon();
    return;
  }
  if (!title) return;
  found[index].title = title;
  fill(items[index].querySelector(".title"), nameOf(found[index]));
});

query.addEventListener("input", () => render());
document.getElementById("clear").addEventListener("click", () => {
  query.value = "";
  query.focus();
  render();
});
// Does the work of the keys that are not text. Says if it knew the key.
function useKey(key) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[key];
  if (step) {
    if (found.length > 0) select((selected + step + found.length) % found.length);
  } else if (key === "Enter") drawing.then(() => jump(found[selected]));
  else if (key === "Escape") drag.isBusy() ? drag.cancel() : leave();
  else return false;
  return true;
}
query.addEventListener("keydown", (event) => {
  if (event.isComposing) return; // Enter ends the word in some languages.
  if (useKey(event.key)) event.preventDefault();
});

let pageKeys = null;
// The keys of the web page, if it still has the keyboard. See search-keys.js.
async function takeKeys() {
  const { id: windowId } = await chrome.windows.getCurrent();
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  const target = { tabId: tab.id, allFrames: true };
  await chrome.scripting.executeScript({ target, files: ["search-keys.js"], injectImmediately: true });
  pageKeys = chrome.tabs.connect(tab.id, { name: "search-keys" });
  pageKeys.onMessage.addListener((key) => {
    if (useKey(key)) return;
    query.value = key === "Backspace" ? query.value.slice(0, -1) : query.value + key;
    render();
  });
}

render().then(async () => {
  shownFront = (await open).frontId;
  showFront("instant");
});
// After a click on a tab of another window, the keys are for that tab.
if (location.hash !== VISIT) {
  // Chrome gives the keys to the side panel only if the page asks for them.
  window.focus();
  query.focus();
  if (!document.hasFocus()) takeKeys().catch(() => {}); // Chrome blocks its own pages.
}

setUpSide("search");
