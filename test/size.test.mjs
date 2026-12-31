import assert from "node:assert/strict";
import test from "node:test";
import { findBest, findForKey, formatKind, formatSize } from "../size.js";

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

test("formats the speeds of a recording", () => {
  assert.equal(formatKind({ speed: 16 }), "16x");
  assert.equal(formatSize({ seconds: 37.5 }), "38 sec");
  assert.equal(formatSize({ seconds: 61 }), "2 min");
  assert.equal(formatSize({ seconds: 5400 }), "1 h 30 min");
});

test("finds the best choice", () => {
  assert.equal(findBest([{ side: 4320 }, { side: 2160 }, { side: 1080 }, { side: 720 }]), 2);
  assert.equal(findBest([{ side: 480 }, { sound: true, side: 0 }]), 0);
  assert.equal(findBest([{ speed: 2 }, { speed: 4 }]), 0);
  assert.equal(findBest([]), -1);
});

test("the download key takes the best picture up to 1080p", () => {
  const sound = { sound: true, side: 0 };
  assert.equal(findForKey([{ side: 720 }, { side: 4320 }, { side: 1080 }, sound]), 2);
  assert.equal(findForKey([{ side: 4320 }, { side: 2160 }, sound]), 1);
  assert.equal(findForKey([sound, { side: 0 }]), 1);
  assert.equal(findForKey([sound]), 0);
});
