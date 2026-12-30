// Copy for AI: describes what is on the screen as text, to paste into an AI chat. The
// panel and the shortcut share this. See page-text.js for the part in the page.
import { cleanAddress } from "./address.js";

export const COPY_FAILED = "Couldn't copy";
export const NOT_READABLE = "Can't read this page";
export const NOTICE_MS = 2500;

export const clickKey = (tabId) => `lastClick:${tabId}`;
export const countTokens = (text) => Math.ceil(text.length / 3); // An estimate.
export const formatCopied = (tokens) =>
  `Copied, about ${tokens.toLocaleString("en")} ${tokens === 1 ? "token" : "tokens"}`;

export class NotReadable extends Error {}

export function formatPage({ title, url, scrolled, selected, screen, click, marks = [] }) {
  const address = cleanAddress(url);
  const where = click?.address && click.address !== address ? ` (on ${click.address})` : "";
  const lines = [
    "This is what I'm looking at in my web browser, described as text. Links are in [brackets].",
    "",
    `Page: ${title.replace(/\s+/g, " ").trim() || "Untitled"}`,
    `Address: ${address}`,
  ];
  if (scrolled !== null) lines.push(`Scrolled: ${scrolled}% of the way down`);
  if (click) lines.push(`Last click: ${click.text}${where}`);
  if (selected) lines.push(`Selected text: "${selected}"`);
  if (marks.length > 0) {
    lines.push("", "I marked these parts with numbers:");
    marks.forEach(({ what, where, note }, index) => {
      lines.push(`${index + 1}. ${what} (${where})${note ? `. My note: ${note}` : ""}`);
    });
  }
  lines.push("", "On screen:", screen || "(no text)");
  return lines.join("\n");
}

export async function describePage({ id, url = "", title = "" }) {
  // Chrome blocks its own pages. It also blocks the Web Store, with an error below.
  if (!/^(https?|file):/.test(url)) throw new NotReadable(NOT_READABLE);
  const target = { tabId: id };
  const { [clickKey(id)]: click } = await chrome.storage.session.get(clickKey(id));
  let isReady;
  try {
    [{ result: isReady }] = await chrome.scripting.executeScript({
      target,
      func: () => Boolean(globalThis.browserBullPageText),
    });
    // A tab that was open before the extension. The script stops an older copy of itself.
    if (!isReady) await chrome.scripting.executeScript({ target, files: ["page-text.js"] });
  } catch {
    throw new NotReadable(NOT_READABLE);
  }
  const [{ result }] = await chrome.scripting.executeScript({
    target,
    func: (clickId) => globalThis.browserBullPageText.describe(clickId),
    args: [click?.id ?? null],
  });
  if (!result) throw new Error(COPY_FAILED);
  return formatPage({ title, url, click, ...result });
}
