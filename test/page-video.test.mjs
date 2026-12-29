import assert from "node:assert/strict";
import test from "node:test";
import { videoTitle } from "../page-video.js";

test("makes a clean title", () => {
  assert.equal(videoTitle("(3) Bull run - live - YouTube"), "Bull run - live");
  assert.equal(videoTitle("A clip • Instagram"), "A clip");
  assert.equal(videoTitle("Instagram"), "Instagram");
});
