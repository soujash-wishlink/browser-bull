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

test("ignores Chrome's own pages and tabs that go to another page", () => {
  assert.deepEqual(stale(tab(1), tab(2), tab(3, "chrome://newtab/"), tab(4, "chrome://newtab/")), []);
  assert.deepEqual(stale(tab(1, A), tab(2, A, { pendingUrl: "https://b.com/" })), []);
});

test("writes one tab and more tabs", () => {
  assert.equal(countTabs(1), "1 tab");
  assert.equal(countTabs(2), "2 tabs");
});
