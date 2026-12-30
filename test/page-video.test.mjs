import assert from "node:assert/strict";
import test from "node:test";
import { pageOf, videoTitle } from "../page-video.js";

test("makes a clean title", () => {
  assert.equal(videoTitle("(3) Bull run - live - YouTube"), "Bull run - live");
  assert.equal(videoTitle("A clip • Instagram"), "A clip");
  assert.equal(videoTitle("Instagram"), "Instagram");
});

test("the page of an address stays the same for a time or a place in it", () => {
  const page = pageOf("https://site.com/watch?v=1");
  assert.equal(pageOf("https://site.com/watch?v=1&t=90#comments"), page);
  assert.notEqual(pageOf("https://site.com/watch?v=2"), page);
  assert.notEqual(pageOf("https://site.com/next?v=1"), page);
  assert.notEqual(pageOf("https://site.com/#/video/1"), pageOf("https://site.com/#/video/2"));
  assert.ok(pageOf("chrome://newtab/"));
});
