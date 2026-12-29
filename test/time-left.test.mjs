import assert from "node:assert/strict";
import test from "node:test";
import { createTimer, formatLeft } from "../time-left.js";

test("guesses the time from the speed so far", () => {
  const left = createTimer();
  assert.equal(left(0, 0), undefined);
  assert.equal(left(10, 1000), undefined); // Too early.
  assert.equal(left(20, 2000), 8);
  assert.equal(left(50, 10_000), 10);
});

test("starts again for a new step", () => {
  const left = createTimer();
  left(0, 0);
  left(100, 5000);
  assert.equal(left(2, 6000), undefined);
  assert.equal(left(52, 8000), 1.92);
  assert.equal(left(null, 9000), undefined);
  assert.equal(left(10, 9500), undefined);
});

test("writes the time as short text", () => {
  assert.equal(formatLeft(undefined), "");
  assert.equal(formatLeft(3), "Almost done");
  assert.equal(formatLeft(31), "35 sec left");
  assert.equal(formatLeft(61), "2 min left");
  assert.equal(formatLeft(5400), "1 h 30 min left");
});
