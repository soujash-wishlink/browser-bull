import assert from "node:assert/strict";
import test from "node:test";
import { createCounter, median } from "../speedtest.js";

test("takes the median", () => {
  assert.equal(median([9, 1, 5]), 5);
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

test("leaves the warm-up out of a long run", () => {
  const counter = createCounter(0);
  counter.add(1000, 500);
  counter.add(12_500_000, 1500);
  assert.equal(counter.mbps(), 100);
});

test("uses the whole of a short run", () => {
  const counter = createCounter(0);
  counter.add(2_500_000, 200);
  assert.equal(counter.mbps(), 100);
});
