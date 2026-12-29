import assert from "node:assert/strict";
import test from "node:test";
import { countTabs, findOlder } from "../duplicates.js";

const A = "https://a.com/";
const tab = (id, url, more = {}) => ({ id, url, ...more });
const stale = (...tabs) => findOlder(tabs).map(({ id }) => id).sort();

test("closes the older copies and keeps the one that was opened last", () => {
  assert.deepEqual(stale(tab(7, A), tab(3, A, { lastAccessed: 99 }), tab(5, A)), [3, 5]);
});

test("needs exactly the same address", () => {
  assert.deepEqual(stale(tab(1, A), tab(2, A + "#x"), tab(3, A + "?x"), tab(4, "https://a.com/b")), []);
});

test("keeps the tab in front, a pinned tab and a tab with sound", () => {
  const last = tab(9, A);
  for (const use of [{ active: true }, { pinned: true }, { audible: true }]) {
    assert.deepEqual(stale(tab(1, A, use), tab(2, A), last), [2]);
  }
});

test("keeps one new tab: the one in front, or else the last one", () => {
  const url = "chrome://newtab/";
  assert.deepEqual(stale(tab(1, url), tab(2, url), tab(3, url)), [1, 2]);
  assert.deepEqual(stale(tab(1, url), tab(2, url, { active: true }), tab(3, url)), [1, 3]);
});

test("counts Chrome's own pages, but not pages of other extensions", () => {
  assert.deepEqual(stale(tab(1, "chrome://extensions/"), tab(2, "chrome://extensions/")), [1]);
  assert.deepEqual(stale(tab(1, "chrome-extension://a/b"), tab(2, "chrome-extension://a/b")), []);
  assert.deepEqual(stale(tab(1), tab(2)), []);
});

test("ignores tabs that go to another page", () => {
  assert.deepEqual(stale(tab(1, A), tab(2, A, { pendingUrl: "https://b.com/" })), []);
});

test("writes one tab and more tabs", () => {
  assert.equal(countTabs(1), "1 tab");
  assert.equal(countTabs(2), "2 tabs");
});
