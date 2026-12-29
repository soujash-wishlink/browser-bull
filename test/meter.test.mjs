import assert from "node:assert/strict";
import test from "node:test";
import { createLiveMeter, formatBadge, formatRate } from "../meter.js";

test("goes up with traffic and back to zero", () => {
  const meter = createLiveMeter();
  assert.equal(meter.mbps(0), 0);
  meter.add(1000, 2000, 3_750_000);
  assert.equal(meter.mbps(2000), 10);
  assert.equal(meter.mbps(10_000), 0);
});

test("counts only the recent part of a long transfer", () => {
  const meter = createLiveMeter();
  meter.add(0, 10_000, 12_500_000); // 10 Mbps for 10 seconds.
  assert.equal(meter.mbps(10_000), 10);
});

test("formats the label", () => {
  assert.equal(formatRate(0), "0 Mbps");
  assert.equal(formatRate(0.04), "40 Kbps");
  assert.equal(formatRate(3.21), "3.2 Mbps");
  assert.equal(formatRate(94.4), "94 Mbps");
});

test("formats the toolbar badge", () => {
  assert.equal(formatBadge(0.01), "0");
  assert.equal(formatBadge(3.21), "3.2");
  assert.equal(formatBadge(999), "999");
  assert.equal(formatBadge(1240), "1.2G");
});
