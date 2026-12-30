import assert from "node:assert/strict";
import test from "node:test";
import { groupByWindow, markMatches, searchTabs, shortAddress, siteName } from "../match.js";

const tab = (title, url, lastAccessed = 0) => ({ title, url, lastAccessed });
const titles = (tabs, query) => searchTabs(tabs, query).map(({ title }) => title);
const TABS = [
  tab("Inbox (934) - Gmail", "https://mail.google.com/mail/u/0/", 5),
  tab("Fix login by a · Pull Request #12", "https://github.com/org/app/pull/12", 9),
  tab("Café menu", "https://www.example.com/food", 7),
  tab("New Tab", "chrome://newtab/", 1),
];

test("shows all tabs in the order of last use when nothing is typed", () => {
  assert.deepEqual(titles(TABS, " ").map((title) => title.slice(0, 3)), ["Fix", "Caf", "Inb", "New"]);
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

test("puts the tabs of this window first", () => {
  const list = [{ id: 1, windowId: 7 }, { id: 2, windowId: 5 }, { id: 3, windowId: 7 }, { id: 4, windowId: 5 }];
  const show = (groups) => groups.map(({ name, tabs }) => `${name}: ${tabs.map(({ id }) => id)}`);
  assert.deepEqual(show(groupByWindow(list, 5)), ["This window: 2,4", "Other windows: 1,3"]);
  assert.deepEqual(show(groupByWindow(list, 9)), ["Other windows: 1,2,3,4"]);
  assert.deepEqual(groupByWindow([], 5), []);
});
