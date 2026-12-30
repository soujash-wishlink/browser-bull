import assert from "node:assert/strict";
import test from "node:test";
import { timeAgo } from "../time-ago.js";

test("says how long ago something was", () => {
  const minute = 60000;
  assert.deepEqual([-5, 59000, minute, 59 * minute, 60 * minute, 1439 * minute, 1440 * minute].map(timeAgo), ["now", "now", "1 min", "59 min", "1 h", "23 h", "1 d"]);
});
