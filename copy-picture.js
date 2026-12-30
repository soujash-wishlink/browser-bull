// Puts a picture of the hidden page on the clipboard. Chrome allows that only to a page that has
// the keyboard: the web page in front, or the side panel.
import { showNotice } from "./notice.js";

const PIECE = 3 * 1024 * 1024; // A message to a page has a limit. Base64 needs steps of three bytes.
const WAIT_MS = 15000;

// This runs in the page. It says if the page can copy at all.
function takePiece(piece, isFirst) {
  if (!navigator.clipboard?.write) return "never"; // A page without https.
  if (isFirst) globalThis.browserBullPicture = [];
  globalThis.browserBullPicture.push(Uint8Array.from(atob(piece), (letter) => letter.charCodeAt(0)));
  return "ok";
}

// This runs in the page. Without the keyboard, it waits until the user clicks the page.
async function writePicture(waitMs) {
  const pieces = globalThis.browserBullPicture;
  if (!document.hasFocus()) {
    const hasFocus = await new Promise((resolve) => {
      const timer = setTimeout(resolve, waitMs, false);
      addEventListener("focus", () => resolve(clearTimeout(timer) ?? true), { once: true });
    });
    if (!hasFocus) return delete globalThis.browserBullPicture && false;
  }
  delete globalThis.browserBullPicture;
  window.focus(); // The keyboard can be in a frame of the page.
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": new Blob(pieces, { type: "image/png" }) })]);
    return true;
  } catch (error) {
    console.log("Enhanced Browser could not copy the picture:", error);
    return false;
  }
}

// Returns true if the picture is on the clipboard. The url and the size are from the hidden page,
// and ask("piece") reads it. See hidden-page.js and side-page.js.
export async function copyPicture(tab, { url, size }, ask) {
  const inPage = async (func, ...args) => {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });
    return result;
  };
  try {
    // The panel can read the picture itself. It answers only if it has the keyboard.
    const isCopied = await chrome.runtime.sendMessage({ copyPicture: url }).catch(() => false);
    if (isCopied) return true;
    for (let from = 0; from < size; from += PIECE) {
      const answer = await inPage(takePiece, await ask("piece", { from, to: from + PIECE }), from === 0);
      if (answer !== "ok") return false;
    }
    if (!(await inPage(() => document.hasFocus()))) showNotice(tab.id, "Click the page to copy the screenshot");
    return await inPage(writePicture, WAIT_MS);
  } catch (error) {
    console.log("Copying the picture failed:", error);
    return false;
  }
}
