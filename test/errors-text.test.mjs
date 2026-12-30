import assert from "node:assert/strict";
import test from "node:test";
import { cleanText, formatErrors, shortPlace, writeErrors } from "../errors-text.js";
import { addErrors } from "../page-errors.js";

test("hides private values in an error", () => {
  assert.equal(cleanText("Failed for me@example.com"), "Failed for …");
  assert.equal(cleanText('GET "https://a.com/x?token=abc" 500'), 'GET "https://a.com/x?token=…" 500');
  assert.equal(cleanText("bad eyJhbGciOi.eyJzdWIi.abc_1 end"), "bad … end");
  assert.equal(cleanText("TypeError: a is not a function"), "TypeError: a is not a function");
});

test("shortens the place of an error", () => {
  assert.equal(shortPlace("https://a.com/js/app.js?v=1:10:5", "a.com"), "app.js:10:5");
  assert.equal(shortPlace("https://cdn.b.com/lib.js:3:0", "a.com"), "cdn.b.com, lib.js:3");
  assert.equal(shortPlace("https://a.com/:7:1", "a.com"), "the page:7:1");
  assert.equal(shortPlace(null, "a.com"), null);
});

test("counts the same error once, with the newest first", () => {
  const error = (text) => ({ kind: "Error", text, where: "https://a.com/app.js:1:2", time: 1 });
  const log = addErrors({ start: 0, count: 0, list: [] }, [error("one"), error("two"), error("one")]);
  assert.equal(log.count, 3);
  const errors = formatErrors(log, "a.com");
  assert.deepEqual(errors, [{ text: "one", place: "app.js:1:2, 2 times" }, { text: "two", place: "app.js:1:2" }]);
  assert.equal(writeErrors(errors), "one (app.js:1:2, 2 times)\ntwo (app.js:1:2)");
  assert.deepEqual(formatErrors(null, "a.com"), []);
});
