import assert from "node:assert/strict";
import test from "node:test";
import { cleanAddress } from "../address.js";

const clean = (address, expected) => assert.equal(cleanAddress(address), expected);

test("hides values that look secret", () => {
  clean("https://a.com/p?token=abc&id=5", "https://a.com/p?token=…&id=5");
  clean("https://a.com/p?access_token=x&apiKey=y&authCode=z&page=2", "https://a.com/p?access_token=…&apiKey=…&authCode=…&page=2");
  clean("https://a.com/cb?code=1&state=2&session_id=3&X-Amz-Signature=4", "https://a.com/cb?code=…&state=…&session_id=…&X-Amz-Signature=…");
  clean("https://a.com/?q=me%40b.com&Email=x&password=y", "https://a.com/?q=…&Email=…&password=…");
  clean(`https://a.com/?x=${"a b ".repeat(30)}&y=1`, "https://a.com/?x=…&y=1");
  clean("https://a.com/?next=https%3A%2F%2Fb.com%2F%3Ftoken%3Dabc", "https://a.com/?next=…");
});

test("hides secrets in the path, after # and before the site", () => {
  clean("https://a.com/reset/9f86d081884c7d659a2feaa0c55ad015/x", "https://a.com/reset/…/x");
  clean("https://a.com/i/3f2504e0-4f89-11d3-9a0c-0305e82c3301", "https://a.com/i/…");
  clean("https://a.com/cb#access_token=abc&type=bearer", "https://a.com/cb#access_token=…&type=bearer");
  clean("https://a.com/#/reset?token=abc&step=2", "https://a.com/#/reset?token=…&step=2");
  clean("https://me:pw@a.com/x", "https://a.com/x");
  clean("https://a.com/u/me@b.com/edit", "https://a.com/u/…/edit");
  clean("data:text/html,secret", "data:…");
});

test("hides the code of a meeting", () => {
  clean("https://meet.google.com/abc-defg-hij", "https://meet.google.com/…");
  clean("https://meet.google.com/landing", "https://meet.google.com/landing");
});

test("hides a place on a map", () => {
  clean("https://www.google.com/maps/@12.3456789,65.4321098,15z", "https://www.google.com/maps/@…,15z");
  clean("https://a.com/maps/place/Cafe/@-12.34,65.43,17z/data=!3d-12.345!4d65.432", "https://a.com/maps/place/Cafe/@…,17z/…");
  clean("https://a.com/x!3d12.3456", "https://a.com/x!3d…");
  clean("https://a.com/?ll=12.345%2C65.432&z=5", "https://a.com/?ll=…&z=5");
  clean("https://a.com/v1.25,2/p", "https://a.com/v1.25,2/p");
});

test("keeps normal addresses, and removes tracking codes", () => {
  for (const address of [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
    "https://github.com/a/b/pull/123/files#diff",
    "https://a.com/blog/how-to-build-a-2026-chrome-extension-in-10-steps",
    "https://www.google.com/search?q=monkey+keyboard&keyword=a",
    "https://x.com/a/status/1874500000000000000",
  ]) clean(address, address);
  clean("https://a.com/p?utm_source=x&id=5", "https://a.com/p?id=5");
});
