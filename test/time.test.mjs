import assert from "node:assert/strict";
import test from "node:test";
import { formatTime, parseTime, rangeName, readRange } from "../time.js";

test("reads times", () => {
  assert.equal(parseTime("1:20"), 80);
  assert.equal(parseTime(" 1:02:03 "), 3723);
  assert.equal(parseTime("90"), 90);
  for (const text of ["", "a", "1:60", "1:", "-1", "1.5", "1:2:3:4"]) {
    assert.equal(parseTime(text), null, text);
  }
});

test("writes times", () => {
  assert.equal(formatTime(19.6), "0:19");
  assert.equal(formatTime(80), "1:20");
  assert.equal(formatTime(3723), "1:02:03");
});

test("reads the start and the end", () => {
  assert.equal(readRange("", "", 100), null);
  assert.equal(readRange("0", "2:00", 100), null);
  assert.deepEqual(readRange("0:10", "0:20", 100), { start: 10, end: 20 });
  assert.deepEqual(readRange("0:10", "", 100), { start: 10, end: null });
  assert.deepEqual(readRange("0:10", "", undefined), { start: 10, end: null });
  for (const [from, to] of [["20", "10"], ["10", "10"], ["200", ""], ["x", ""], ["", "x"]]) {
    assert.equal(readRange(from, to, 100), undefined, `${from} ${to}`);
  }
});

test("writes the times in a file name", () => {
  assert.equal(rangeName(null), "");
  assert.equal(rangeName({ start: 80, end: 3723 }), " 1.20-1.02.03");
  assert.equal(rangeName({ start: 5, end: null }), " 0.05-end");
});
