import assert from "node:assert/strict";
import test from "node:test";
import { formatKind, formatSize, isSmall } from "../size.js";

test("formats sizes", () => {
  assert.equal(formatSize({ size: 1_575_000 }), "1.6 MB");
  assert.equal(formatSize({ size: 84_300_000 }), "84 MB");
  assert.equal(formatSize({ size: 999_600_000 }), "1.0 GB");
  assert.equal(formatSize({ size: null }), "Size unknown");
  assert.equal(formatKind({ side: 1080 }), "1080p");
  assert.equal(formatKind({ side: 0 }), "Video");
  assert.equal(formatKind({ side: 0, sound: true }), "Sound");
});

test("asks about a large video and about an unknown size", () => {
  assert.equal(isSmall({ size: 25_000_000 }), true);
  assert.equal(isSmall({ size: 25_000_001 }), false);
  assert.equal(isSmall({ size: null }), false);
});
