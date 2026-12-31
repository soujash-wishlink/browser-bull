import assert from "node:assert/strict";
import test from "node:test";
import { dropIndex, findLast, groupByWindow, keyNumber, markMatches, neighborOf, searchClose, searchTabs, shortAddress, siteName } from "../match.js";

const tab = (title, url, index = 0, windowId = 1) => ({ title, url, index, windowId });
const titles = (tabs, query) => searchTabs(tabs, query).map(({ title }) => title);
const TABS = [
  tab("Inbox (934) - Gmail", "https://mail.google.com/mail/u/0/", 5),
  tab("Fix login by a · Pull Request #12", "https://github.com/org/app/pull/12", 9),
  tab("Café menu", "https://www.example.com/food", 7),
  tab("New Tab", "chrome://newtab/", 1),
];

test("starts with the newest tab when nothing is typed", () => {
  assert.deepEqual(titles(TABS, " ").map((title) => title.slice(0, 3)), ["Fix", "Caf", "Inb", "New"]);
  const two = [tab("b", "", 1, 2), tab("d", "", 0, 3), tab("a", "", 0, 2)];
  assert.deepEqual(titles(two, ""), ["b", "a", "d"]);
});

test("finds a tab by its title or its address", () => {
  assert.deepEqual(titles(TABS, "gma"), ["Inbox (934) - Gmail"]);
  assert.deepEqual(titles(TABS, "GITHUB"), ["Fix login by a · Pull Request #12"]);
  assert.deepEqual(titles(TABS, "cafe"), ["Café menu"]);
  assert.deepEqual(titles(TABS, "pull 12 git"), ["Fix login by a · Pull Request #12"]);
  assert.deepEqual(titles(TABS, "gmail github"), []);
});

test("puts the best fit first", () => {
  const list = [tab("Some docs", "https://a.com/", 9), tab("Undocked", "https://b.com/", 8), tab("Docs", "https://c.com/", 1)];
  assert.deepEqual(titles(list, "doc"), ["Docs", "Some docs", "Undocked"]);
});

test("puts the tab of this window first if two fit equally well", () => {
  const list = [tab("Docs", "https://a.com/", 0, 1), tab("Docs", "https://b.com/", 0, 2), tab("My docs", "https://c.com/", 0, 2)];
  const show = (here) => searchTabs(list, "docs", here).map(({ url }) => url[8]).join("");
  assert.equal(show(1), "abc");
  assert.equal(show(2), "bac");
});

test("makes short addresses", () => {
  assert.equal(shortAddress("https://www.a.com/"), "a.com");
  assert.equal(shortAddress("https://a.com/b?c#d"), "a.com/b");
  assert.equal(shortAddress("chrome://newtab/"), "chrome://newtab");
  assert.equal(shortAddress(""), "");
  assert.equal(siteName("https://www.a.com/b/c"), "a.com");
  assert.equal(siteName("chrome://settings/help"), "chrome://settings/help");
});

test("marks the letters that were found", () => {
  const show = (text, query) => markMatches(text, query).map(({ text, match }) => (match ? `[${text}]` : text)).join("");
  assert.equal(show("Café menu", "cafe"), "[Café] menu");
  assert.equal(show("Fix login", "log fi"), "[Fi]x [log]in");
  assert.equal(show("😀 Docs", "do"), "😀 [Do]cs");
  assert.equal(show("Docs", "x"), "Docs");
  assert.equal(show("Docs", ""), "Docs");
});

test("numbers the windows in a fixed order", () => {
  const all = [{ id: 1, windowId: 7 }, { id: 2, windowId: 5 }, { id: 3, windowId: 7 }, { id: 4, windowId: 12 }];
  const show = (found, here) =>
    groupByWindow(found, all, here).map(({ name, isHere, count, tabs }) => `${name}${isHere ? "*" : ""} ${count}: ${tabs.map(({ id }) => id)}`);
  assert.deepEqual(show(all, 7), ["Window 1 1: 2", "Window 2* 2: 1,3", "Window 3 1: 4"]);
  assert.deepEqual(show([all[3], all[2]], 5), ["Window 2 2: 3", "Window 3 1: 4"]);
  assert.deepEqual(groupByWindow([], [], 5), []);
  // Window 12 took the place of window 6, which is gone.
  const placeOf = (id) => (id === 12 ? 6 : id);
  assert.deepEqual(groupByWindow(all, all, 5, placeOf).map(({ id, name }) => `${id} ${name}`), ["5 Window 1", "12 Window 2", "7 Window 3"]);
});

test("finds the place in the browser for a dropped tab", () => {
  const strip = ["a", "b", "c", "d"];
  const at = (name, windowId = 1) => ({ name, windowId, index: strip.indexOf(name) });
  const move = (name, target, isAbove) => {
    const left = strip.filter((other) => other !== name);
    left.splice(dropIndex(at(name), at(target), isAbove), 0, name);
    return left.reverse().join(""); // As in the list.
  };
  assert.equal(move("a", "d", true), "adcb");
  assert.equal(move("a", "c", false), "dcab");
  assert.equal(move("d", "a", false), "cbad");
  assert.equal(move("d", "b", true), "cdba");
  assert.equal(move("b", "c", false), "dcba");
  assert.equal(dropIndex(at("a", 2), at("c"), true), 3);
  assert.equal(dropIndex(at("a", 2), at("c"), false), 2);
});

test("knows the number key of a tab", () => {
  const show = (count) => Array.from({ length: count }, (_, index) => keyNumber(index, count - 1) ?? "-").join("");
  assert.equal(show(3), "123");
  assert.equal(show(9), "123456789");
  assert.equal(show(11), "12345678--9");
});

test("knows the next and the previous tab", () => {
  const show = (front, count) => Array.from({ length: count }, (_, index) => neighborOf(index, front, count - 1)?.[0] ?? "-").join("");
  assert.equal(show(1, 4), "p-n-");
  assert.equal(show(3, 4), "n-p-");
  assert.equal(show(0, 4), "-n-p");
  assert.equal(show(0, 2), "-n");
  assert.equal(show(1, 2), "n-");
  assert.equal(show(0, 1), "-");
});

test("finds the tab that was in front before", () => {
  const list = [
    { id: 1, windowId: 5, lastAccessed: 9 }, { id: 2, windowId: 5, lastAccessed: 3 },
    { id: 3, windowId: 5, lastAccessed: 6 }, { id: 4, windowId: 7, lastAccessed: 8 },
  ];
  assert.equal(findLast(list, 5, 1).id, 3);
  assert.equal(findLast([list[0], list[3]], 5, 1), undefined);
  assert.equal(findLast([list[0]], 5, 1), undefined);
});

test("finds a tab with a small typo", () => {
  const list = [tab("Clipboard - Web APIs", "https://developer.mozilla.org/"), tab("Pull requests", "https://github.com/"), tab("Node.js", "https://nodejs.org/")];
  const show = (query) => searchClose(list, query).map(({ title }) => title);
  assert.deepEqual(show("clipbord"), ["Clipboard - Web APIs"]);
  assert.deepEqual(show("pull reqeust"), ["Pull requests"]);
  assert.deepEqual(show("gihtub"), ["Pull requests"]);
  assert.deepEqual(show("code"), []); // Too short: it could be many words.
  assert.deepEqual(show("wikipedia"), []);
});
