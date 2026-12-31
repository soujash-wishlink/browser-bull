// Shows a small message on a page. It goes away by itself.
import { showBadge } from "./badge.js";

export async function showNotice(tabId, text, frameId = 0) {
  try {
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, func: notice, args: [text] });
  } catch {
    // The tab is closed, or Chrome blocks the page, such as its own pages and the Web Store.
    if (frameId === 0) await showElsewhere(tabId, text);
  }
}

const GOOD = /\b(copied|closed|kept|no duplicate|(?<!not )saved|saving|is now version)\b/i;
export const signOf = (text) => (GOOD.test(text) ? "✓" : "!");

// The side panel shows the message if it is open in this window. If not, the icon shows a sign,
// with the message as its title.
async function showElsewhere(tabId, text) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab?.active) return;
  const panelNotice = { windowId: tab.windowId, text };
  const isShown = await chrome.runtime.sendMessage({ panelNotice }).catch(() => false);
  if (!isShown) await showBadge(tabId, signOf(text), text);
}

// This runs in the page.
function notice(text) {
  const ID = "browser-bull-notice";
  document.getElementById(ID)?.remove();
  const host = document.createElement("div");
  host.id = ID;
  host.style.cssText =
    "all:initial!important;position:fixed!important;left:50%!important;bottom:32px!important;" +
    "transform:translateX(-50%)!important;z-index:2147483647!important;pointer-events:none!important";
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    div {
      max-width: 60vw;
      padding: 9px 16px;
      overflow: hidden;
      border-radius: 999px;
      background: #1b1b1c;
      box-shadow: 0 0 0 1px rgb(255 255 255 / 0.12), 0 6px 24px rgb(0 0 0 / 0.3);
      color: #f0f0f1;
      font: 13px/1.4 system-ui, sans-serif;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `);
  const root = host.attachShadow({ mode: "closed" });
  root.adoptedStyleSheets = [sheet];
  const label = document.createElement("div");
  label.setAttribute("role", "status");
  label.textContent = text;
  root.append(label);
  // In full screen, only the element in full screen is visible.
  const full = document.fullscreenElement;
  const parent = full && !full.matches("video, iframe") ? full : document.documentElement;
  parent.append(host);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const away = { opacity: 0, transform: still ? "none" : "translateY(8px)" };
  const fade = { duration: 200, easing: "ease-out" };
  label.animate([away, { opacity: 1, transform: "none" }], fade);
  setTimeout(() => {
    label.animate([{ opacity: 1, transform: "none" }, away], { ...fade, fill: "forwards" }).onfinish =
      () => host.remove();
  }, Math.min(3000, Math.max(1600, text.length * 55))); // A longer message stays longer.
}
