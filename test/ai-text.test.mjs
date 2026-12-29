import assert from "node:assert/strict";
import test from "node:test";
import { countTokens, formatCopied, formatPage } from "../ai-text.js";

const page = { title: "Home", url: "https://a.com/", scrolled: null, selected: "", screen: "# Hi", click: undefined };

test("leaves out the lines that do not apply", () => {
  assert.equal(
    formatPage(page),
    "This is what I'm looking at in my web browser, described as text. Links are in [brackets].\n\n" +
      "Page: Home\nAddress: https://a.com/\n\nOn screen:\n# Hi",
  );
});

test("shows the scroll, the click and the selected text", () => {
  const click = { text: 'button "Save"', address: "https://a.com/" };
  const text = formatPage({ ...page, scrolled: 0, selected: "abc", click });
  assert.match(text, /\nScrolled: 0% of the way down\nLast click: button "Save"\nSelected text: "abc"\n\nOn screen:/);
  const other = formatPage({ ...page, click: { ...click, address: "https://a.com/old" } });
  assert.match(other, /\nLast click: button "Save" \(on https:\/\/a\.com\/old\)\n/);
});

test("estimates the tokens", () => {
  assert.equal(countTokens("abcd"), 2);
  assert.equal(formatCopied(1), "Copied, about 1 token");
  assert.equal(formatCopied(1234), "Copied, about 1,234 tokens");
});
