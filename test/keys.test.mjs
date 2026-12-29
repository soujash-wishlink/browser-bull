import assert from "node:assert/strict";
import test from "node:test";
import { splitKeys } from "../keys.js";

test("splits Mac and other shortcuts", () => {
  assert.deepEqual(splitKeys("⌥C"), ["⌥", "C"]);
  assert.deepEqual(splitKeys("⌘⇧Space"), ["⌘", "⇧", "Space"]);
  assert.deepEqual(splitKeys("Alt+Shift+C"), ["Alt", "Shift", "C"]);
  assert.deepEqual(splitKeys(""), []);
});
