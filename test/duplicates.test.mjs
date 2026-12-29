import assert from "node:assert/strict";
import test from "node:test";
import { countTabs, findDuplicates } from "../duplicates.js";

const A = "https://a.com/";
let next = 1;
const tab = (url, more = {}) => ({ id: next++, windowId: 1, url, lastAccessed: next, ...more });
const other = () => tab("https://other.com/" + next, { active: true });
const ids = (tabs) => findDuplicates(tabs).map(({ id }) => id);

test("keeps the tab that was used last", () => {
  const tabs = [tab(A, { lastAccessed: 5 }), tab(A, { lastAccessed: 9 }), tab(A, { lastAccessed: 1 }), other()];
  assert.deepEqual(ids(tabs), [tabs[0].id, tabs[2].id]);
});

test("needs exactly the same address", () => {
  assert.deepEqual(ids([tab(A), tab(A + "#x"), tab(A + "?x"), tab("https://a.com/b"), other()]), []);
});

test("leaves tabs in front, pinned tabs and tabs with sound alone", () => {
  const plain = tab(A, { lastAccessed: 999 });
  const kept = [tab(A, { active: true }), tab(A, { pinned: true }), tab(A, { audible: true })];
  assert.deepEqual(ids([...kept, plain]), [plain.id]);
  assert.deepEqual(ids(kept), []);
});

test("ignores Chrome's own pages and tabs that go to another page", () => {
  assert.deepEqual(ids([tab(undefined), tab(undefined), tab("chrome://newtab/"), tab("chrome://newtab/"), other()]), []);
  assert.deepEqual(ids([tab(A), tab(A, { pendingUrl: "https://b.com/" }), other()]), []);
});

test("looks in all windows, but never closes a whole window", () => {
  const far = [tab(A, { windowId: 2, lastAccessed: 1 }), tab(A, { windowId: 2, lastAccessed: 2 })];
  assert.deepEqual(ids([tab(A, { active: true }), ...far]), [far[1].id]);
});

test("writes one tab and more tabs", () => {
  assert.equal(countTabs(1), "1 tab");
  assert.equal(countTabs(2), "2 tabs");
});
