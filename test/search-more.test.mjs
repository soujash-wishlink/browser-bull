import assert from "node:assert/strict";
import test from "node:test";

// The icons of the rows need a browser, but this part does not.
globalThis.matchMedia = () => ({ matches: false });
globalThis.OffscreenCanvas = class { getContext() {} };
const { mergePages } = await import("../search-more.js");

const page = (title, url, visitCount = 1) => ({ title, url, visitCount, typedCount: 0 });

test("puts the best fit first, then the page with more visits", () => {
  const visited = [page("My docs", "https://a.com/"), page("Docs", "https://b.com/", 2), page("Docs", "https://c.com/", 9)];
  assert.deepEqual(mergePages(visited, [], "docs").map(({ url }) => url[8]), ["c", "b", "a"]);
});

test("shows a bookmark once, with its own name", () => {
  const url = "https://a.com/x";
  const [first, ...rest] = mergePages([page("Page", url)], [{ title: "My page", url }, { title: "My folder" }], "page");
  assert.deepEqual([first.title, first.isBookmark, rest.length], ["My page", true, 0]);
});

test("leaves out copies and pages that are not websites", () => {
  const visited = [page("Docs", "https://a.com/?p=1"), page("Docs", "https://a.com/?p=2"), page("Docs", "chrome://docs/")];
  assert.equal(mergePages(visited, [], "docs").length, 1);
});
