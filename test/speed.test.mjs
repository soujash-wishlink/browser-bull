import assert from "node:assert/strict";
import test from "node:test";
import { createMeter, formatBadge, formatMbps, median, toMbps } from "../extension/speed.js";

test("converts bytes and milliseconds to Mbps", () => {
  assert.equal(toMbps(12_500_000, 1000), 100);
  assert.equal(toMbps(100, 0), 0);
});

test("takes the median", () => {
  assert.equal(median([9, 1, 5]), 5);
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

test("formats speeds", () => {
  assert.equal(formatMbps(4.26), "4.3");
  assert.equal(formatMbps(94.4), "94");
  assert.equal(formatBadge(999), "999");
  assert.equal(formatBadge(999.7), "1.0G");
  assert.equal(formatBadge(1240), "1.2G");
});

test("leaves the warm-up out of a long run", () => {
  const meter = createMeter(0);
  meter.add(1000, 1000);
  meter.add(12_500_000, 2000);
  assert.equal(meter.mbps(), 100);
});

test("uses the whole of a short run", () => {
  const meter = createMeter(0);
  meter.add(6_250_000, 500);
  assert.equal(meter.mbps(), 100);
});
