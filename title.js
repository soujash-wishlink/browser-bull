// Copies the title of the page as a link when the user presses the shortcut.
import { withHiddenPage } from "./hidden.js";
import { cleanLink, titledLink } from "./link.js";
import { showNotice } from "./notice.js";

let last = Promise.resolve(); // One copy at a time, also when the key repeats.

function copyTitle(tab) {
  last = last.then(() => copyNow(tab));
}

async function copyNow(tab) {
  if (!/^https?:/.test(tab?.url ?? "")) return;
  const { name, html, text } = titledLink(tab.title ?? "", cleanLink(tab.url));
  let notice = `Copied: ${name}`;
  try {
    await withHiddenPage((ask) => ask("copy", { html, text }));
  } catch (error) {
    console.log("Copy failed:", error);
    notice = "Copy failed";
  }
  await showNotice(tab.id, notice);
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "copy-title") copyTitle(tab);
});
