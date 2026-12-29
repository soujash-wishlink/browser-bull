import assert from "node:assert/strict";
import test from "node:test";
import { formatKind, formatSize } from "../size.js";

test("formats sizes", () => {
  assert.equal(formatSize({ size: 1_575_000 }), "1.6 MB");
  assert.equal(formatSize({ size: 84_300_000 }), "84 MB");
  assert.equal(formatSize({ size: 999_600_000 }), "1.0 GB");
  assert.equal(formatSize({ size: null }), "Size unknown");
  assert.equal(formatKind({ side: 1080 }), "1080p");
  assert.equal(formatKind({ side: 4320 }), "8K");
  assert.equal(formatKind({ side: 2160 }), "4K");
  assert.equal(formatKind({ side: 1440 }), "1440p");
  assert.equal(formatKind({ side: 0 }), "Video");
  assert.equal(formatKind({ side: 0, sound: true }), "Sound");
});
