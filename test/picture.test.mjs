import assert from "node:assert/strict";
import test from "node:test";
import { fileName, fitScale } from "../picture.js";

test("makes only pictures smaller that are over the limits", () => {
  assert.equal(fitScale(2880, 20_000), 1);
  assert.equal(fitScale(1000, 64_000), 0.5);
  const scale = fitScale(6000, 30_000);
  assert.ok(6000 * 30_000 * scale * scale <= 120_000_001);
});

test("makes a safe file name", () => {
  const date = new Date(2026, 0, 5, 9, 7, 3);
  assert.equal(fileName("(3) Bull / Bear: a?", date), "Bull Bear a 2026-01-05 09.07.03.png");
  assert.equal(fileName("../../etc/passwd", date), "etc passwd 2026-01-05 09.07.03.png");
  assert.equal(fileName("", date), "Page 2026-01-05 09.07.03.png");
  assert.equal([...fileName("😀".repeat(200), date)].length, 80 + 24);
});
