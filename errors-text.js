// The errors of a page as short lines, without private values.
import { cleanAddress } from "./address.js";

const HIDDEN = "…";

export const cleanText = (text) =>
  text
    .replace(/https?:\/\/[^\s"'<>)\]]+/g, (address) => cleanAddress(address))
    .replace(/\beyJ[\w-]+\.[\w-]+(\.[\w-]+)?/g, HIDDEN) // A login token.
    .replace(/[^\s@"'<>:,;(]+@[^\s@"'<>,;)]+\.[a-z]{2,}/gi, HIDDEN); // An email address.

// From "https://a.com/js/app.js?v=1:10:5" to "app.js:10:5". A file of another site keeps its host.
export function shortPlace(where, host) {
  const [, address, line, column] = /^(.*?):(\d+):(\d+)$/.exec(where ?? "") ?? [];
  if (!address) return null;
  try {
    const { hostname, pathname } = new URL(address);
    const file = pathname.split("/").filter(Boolean).at(-1) ?? "the page";
    const place = `${file}:${line}${column === "0" ? "" : `:${column}`}`;
    return hostname === host ? place : `${hostname}, ${place}`;
  } catch {
    return null;
  }
}

// The newest first.
export const formatErrors = (log, host) =>
  (log?.list ?? []).toReversed().map(({ text, where, count }) => ({
    text: cleanText(text),
    place: [shortPlace(where, host), count > 1 ? `${count} times` : null].filter(Boolean).join(", "),
  }));

export const writeErrors = (errors) =>
  errors.map(({ text, place }) => (place ? `${text} (${place})` : text)).join("\n");
