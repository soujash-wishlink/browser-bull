import assert from "node:assert/strict";
import test from "node:test";
import { formatSide, formatSize, isSmall } from "../size.js";

test("formats sizes", () => {
  assert.equal(formatSize({ size: 1_575_000, exact: true }), "1.6 MB");
  assert.equal(formatSize({ size: 84_300_000, exact: false }), "~84 MB");
  assert.equal(formatSize({ size: 999_600_000, exact: true }), "1.0 GB");
  assert.equal(formatSize({ size: null, exact: false }), "Size unknown");
  assert.equal(formatSide({ side: 1080 }), "1080p");
  assert.equal(formatSide({ side: 0 }), "Video");
});

test("asks about a large video and about an unknown size", () => {
  assert.equal(isSmall({ size: 25_000_000 }), true);
  assert.equal(isSmall({ size: 25_000_001 }), false);
  assert.equal(isSmall({ size: null }), false);
});
