import assert from "node:assert/strict";
import test from "node:test";
import { readMs } from "../slow-time.js";

test("takes only whole milliseconds up to one minute", () => {
  assert.equal(readMs("250"), "250");
  assert.equal(readMs(" 0800 "), "800");
  assert.equal(readMs("60000"), "60000");
  for (const text of ["", "0", "60001", "-5", "1.5", "1e3", "fail"]) assert.equal(readMs(text), null, text);
});
