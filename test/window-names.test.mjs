import assert from "node:assert/strict";
import test from "node:test";
import { matchNames, pagesOf } from "../window-names.js";

test("keeps the pages of a window without secrets and empty tabs", () => {
  const tabs = ["https://a.com/x?token=1#y", "https://a.com/x", "chrome://newtab/", "https://b.com/", undefined].map((url) => ({ url }));
  assert.deepEqual(pagesOf(tabs), ["https://a.com/x", "https://b.com/"]);
});

test("finds a named window again after a restart", () => {
  const names = [{ id: 1, name: "Work", pages: ["a", "b", "c"] }, { id: 2, name: "Music", pages: ["m"] }];
  const show = (list) => list.map(({ id, name, pages }) => `${id} ${name} ${pages}`);
  // The window is the same, with other pages.
  assert.deepEqual(show(matchNames(names, [{ id: 1, pages: ["x"] }, { id: 2, pages: ["m"] }])), ["1 Work x", "2 Music m"]);
  // New ids.
  assert.deepEqual(show(matchNames(names, [{ id: 8, pages: ["m", "n"] }, { id: 9, pages: ["a", "c", "d"] }])), ["9 Work a,c,d", "8 Music m,n"]);
  // Too few of the pages: the name waits.
  assert.deepEqual(show(matchNames(names, [{ id: 9, pages: ["a", "d"] }])), ["1 Work a,b,c", "2 Music m"]);
  // A window without pages never takes another one, and no window gets two names.
  assert.deepEqual(show(matchNames([{ id: 1, name: "Empty", pages: [] }], [{ id: 9, pages: [] }])), ["1 Empty "]);
  assert.deepEqual(show(matchNames([names[1], { ...names[1], id: 3, name: "Songs" }], [{ id: 8, pages: ["m"] }])), ["8 Music m", "3 Songs m"]);
});
