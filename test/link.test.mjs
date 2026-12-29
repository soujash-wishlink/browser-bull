import assert from "node:assert/strict";
import test from "node:test";
import { cleanLink, titledLink } from "../link.js";

const clean = (link, expected) => assert.equal(cleanLink(link), expected);

test("removes tracking codes and keeps the rest", () => {
  clean("https://a.com/p?utm_source=x&id=5&fbclid=y#part", "https://a.com/p?id=5#part");
  clean("https://a.com/p?utm_source=x&UTM_Medium=y", "https://a.com/p");
  clean("https://a.com/p?gclid=1#top", "https://a.com/p#top");
});

test("does not change a link without tracking codes", () => {
  for (const link of [
    "https://a.com/",
    "https://a.com/p?",
    "https://a.com/s?q=a+b%20c&empty=&flag&q=2",
    "https://a.com/#/route?utm_source=x",
    "https://a.com/p?s=1&t=2&si=3&feature=4&ref=5",
    "https://a.com/p?x=%E0%A4%A",
    "https://a.com/p?next=https%3A%2F%2Fb.com%2F%3Futm_source%3Dx",
  ]) clean(link, link);
});

test("knows the codes of some sites", () => {
  clean("https://www.youtube.com/watch?v=abc&si=x&t=42s", "https://www.youtube.com/watch?v=abc&t=42s");
  clean("https://youtu.be/abc?si=x&t=42", "https://youtu.be/abc?t=42");
  clean("https://x.com/a/status/1?s=20&t=abc", "https://x.com/a/status/1");
  clean("https://www.instagram.com/reel/abc/?igsh=x", "https://www.instagram.com/reel/abc/");
  clean("https://www.google.co.in/search?q=bull&ved=x&ei=y", "https://www.google.co.in/search?q=bull");
  clean("https://notyoutube.com/?si=1", "https://notyoutube.com/?si=1");
});

test("keeps affiliate codes", () => {
  clean("https://www.amazon.in/dp/B0?tag=me-21&pd_rd_w=x&th=1", "https://www.amazon.in/dp/B0?tag=me-21&th=1");
});

test("makes a titled link that is safe HTML", () => {
  assert.deepEqual(titledLink("(3) A <b> & \"c\"", "https://a.com/?a=1&b=2"), {
    name: 'A <b> & "c"',
    html: '<a href="https://a.com/?a=1&#38;b=2">A &#60;b&#62; &#38; &#34;c&#34;</a>',
    text: 'A <b> & "c" https://a.com/?a=1&b=2',
  });
  assert.equal(titledLink("", "https://a.com/").text, "https://a.com/");
});
