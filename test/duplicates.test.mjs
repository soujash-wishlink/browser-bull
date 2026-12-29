import assert from "node:assert/strict";
import test from "node:test";
import { countTabs, findDuplicates } from "../duplicates.js";

const A = "https://a.com/";
const tab = (id, url, more = {}) => ({ id, url, ...more });
const pairs = (...tabs) =>
  findDuplicates(tabs).map(({ tab, kept }) => [tab.id, kept.id]).sort((a, b) => a[0] - b[0]);

test("keeps the tab that was opened last, also when an older one is in front", () => {
  const tabs = [tab(7, A), tab(3, A, { active: true, lastAccessed: 99 }), tab(5, A)];
  assert.deepEqual(pairs(...tabs), [[3, 7], [5, 7]]);
});

test("needs exactly the same address", () => {
  assert.deepEqual(pairs(tab(1, A), tab(2, A + "#x"), tab(3, A + "?x"), tab(4, "https://a.com/b")), []);
});

test("keeps a pinned tab or a tab with sound instead", () => {
  assert.deepEqual(pairs(tab(1, A, { pinned: true }), tab(2, A), tab(3, A)), [[2, 1], [3, 1]]);
  assert.deepEqual(pairs(tab(1, A, { pinned: true }), tab(2, A, { audible: true })), []);
});

test("ignores Chrome's own pages and tabs that go to another page", () => {
  assert.deepEqual(pairs(tab(1), tab(2), tab(3, "chrome://newtab/"), tab(4, "chrome://newtab/")), []);
  assert.deepEqual(pairs(tab(1, A), tab(2, A, { pendingUrl: "https://b.com/" })), []);
});

test("writes one tab and more tabs", () => {
  assert.equal(countTabs(1), "1 tab");
  assert.equal(countTabs(2), "2 tabs");
});
