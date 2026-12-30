// What the tab list knows about windows: which are folded, their places in the list, and which
// wait in the background. All side panels share this until the browser closes, so that nothing
// changes by itself when the user goes to another window.
import { matchNames, pagesOf } from "./window-names.js";

const FOLD = "fold-";
const PLACE = "place-";
const WAITS = "waits-";
const CLOSED = "closed-shown";
const kept = new Map();

export const readKept = chrome.storage.session.get().then((all) => {
  for (const [key, value] of Object.entries(all)) kept.set(key, value);
});
function keep(key, value) {
  kept.set(key, value);
  return chrome.storage.session.set({ [key]: value });
}
export function watchKept(onChange) {
  chrome.storage.session.onChanged.addListener((changes) => {
    for (const [key, { newValue }] of Object.entries(changes)) {
      const isOurs = [FOLD, PLACE, WAITS, CLOSED].some((start) => key.startsWith(start));
      if (!isOurs || kept.get(key) === newValue) continue;
      kept.set(key, newValue);
      onChange();
    }
  });
}

export const isKeptFolded = (windowId) => kept.get(FOLD + windowId) ?? false;
export const setFold = (windowId, isFold) => keep(FOLD + windowId, isFold);
// The part with the closed tabs is open until the user folds it.
export const isClosedShown = () => kept.get(CLOSED) ?? true;
export const showClosed = (isShown) => keep(CLOSED, isShown);
// A window that takes the place of another one keeps its number.
export const placeOf = (windowId) => kept.get(PLACE + windowId) ?? windowId;
export const isWaiting = (windowId) => kept.get(WAITS + windowId) ?? false;

// The names stay on this computer, also after a restart. See window-names.js.
const NAMES = "windowNames";
const readNames = async () => (await chrome.storage.local.get(NAMES))[NAMES] ?? [];
const saveNames = (names) => chrome.storage.local.set({ [NAMES]: names });
export function watchNames(onChange) {
  chrome.storage.local.onChanged.addListener((changes) => changes[NAMES] && onChange());
}

// Returns the names of the open windows: window id to name.
export async function findNames(tabs) {
  const names = await readNames();
  if (names.length === 0) return new Map();
  const ids = [...new Set(tabs.map(({ windowId }) => windowId))];
  // Nothing of a private window goes to the disk.
  const pages = (id) => pagesOf(tabs.filter((tab) => tab.windowId === id && !tab.incognito));
  const found = matchNames(names, ids.map((id) => ({ id, pages: pages(id) })));
  if (JSON.stringify(found) !== JSON.stringify(names)) saveNames(found);
  return new Map(found.filter(({ id }) => ids.includes(id)).map(({ id, name }) => [id, name]));
}

// An empty name gives the window its number back.
export async function setName(windowId, name) {
  const names = (await readNames()).filter(({ id }) => id !== windowId);
  if (name) names.push({ id: windowId, name, pages: [] }); // findNames adds the pages.
  await saveNames(names);
}

const isFullScreen = async (windowId) => (await chrome.windows.get(windowId)).state === "fullscreen";

// Makes a window in the background. From a window in full screen on a Mac, Chrome would show
// the new one at once, in full screen too. So there it waits minimized. See bringOut.
export async function createBehind(options, ownId) {
  const { os } = await chrome.runtime.getPlatformInfo();
  if (os !== "mac" || !(await isFullScreen(ownId))) return chrome.windows.create({ ...options, focused: false });
  const { id } = await chrome.windows.create({ ...options, state: "minimized" });
  await keep(WAITS + id, true);
}

// Goes to a tab of a window that waits. An extension can't ask for the full screen of the Mac
// that has the toolbar. But a new window gets it from the window in front, so the tabs move to
// a new one. Returns false if the user is not in full screen now.
export async function bringOut(tab, ownId, onWindow) {
  await keep(WAITS + tab.windowId, false);
  if (!(await isFullScreen(ownId))) return false;
  const tabs = await chrome.tabs.query({ windowId: tab.windowId });
  const idsOf = (part) => part.map(({ id }) => id);
  const before = idsOf(tabs.filter(({ index }) => index < tab.index));
  const after = idsOf(tabs.filter(({ index }) => index > tab.index));
  const { id: windowId } = await chrome.windows.create({ tabId: tab.id, incognito: tab.incognito });
  onWindow(windowId);
  await keep(PLACE + windowId, placeOf(tab.windowId));
  const names = await readNames();
  await saveNames(names.map((entry) => (entry.id === tab.windowId ? { ...entry, id: windowId } : entry)));
  if (before.length > 0) await chrome.tabs.move(before, { windowId, index: 0 });
  if (after.length > 0) await chrome.tabs.move(after, { windowId, index: -1 });
  return true;
}
