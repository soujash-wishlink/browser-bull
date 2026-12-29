// Copies the title of the page as a link when the user presses the shortcut.
import { cleanLink, titledLink } from "./link.js";

async function toClipboard(copy) {
  if (!(await chrome.offscreen.hasDocument())) {
    await chrome.offscreen.createDocument({
      url: "copy.html",
      reasons: ["CLIPBOARD"],
      justification: "Copy the page title as a link.",
    });
  }
  const done = await chrome.runtime.sendMessage({ copy });
  await chrome.offscreen.closeDocument();
  if (!done) throw new Error("The clipboard refused the text");
}

// Runs in the page: a small message that goes away by itself.
function showNotice(text) {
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
      background: #1b1a1c;
      box-shadow: 0 0 0 1px rgb(255 255 255 / 0.12), 0 6px 24px rgb(0 0 0 / 0.3);
      color: #f3f1f2;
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
  document.documentElement.append(host);
  setTimeout(() => host.remove(), 1600);
}

let last = Promise.resolve(); // One copy at a time, also when the key repeats.

function copyTitle(tab) {
  last = last.then(() => copyNow(tab));
}

async function copyNow(tab) {
  if (!/^https?:/.test(tab?.url ?? "")) return;
  const copy = titledLink(tab.title ?? "", cleanLink(tab.url));
  let notice = `Copied: ${copy.name}`;
  try {
    await toClipboard({ html: copy.html, text: copy.text });
  } catch (error) {
    console.log("Copy failed:", error);
    notice = "Copy failed";
  }
  await chrome.scripting
    .executeScript({ target: { tabId: tab.id }, func: showNotice, args: [notice] })
    .catch(() => {}); // Chrome blocks some pages, such as the Web Store.
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "copy-title") copyTitle(tab);
});
