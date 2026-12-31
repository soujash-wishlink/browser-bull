// Full page screenshots: takes one picture for each screen of the page and joins
// them. The picture goes to the clipboard, or to Downloads if Chrome does not allow that. Nothing
// leaves the computer.
import { copyPicture } from "./copy-picture.js";
import { withHiddenPage } from "./hidden.js";
import { showNotice } from "./notice.js";
import { fileName } from "./picture.js";

const MAX_HEIGHT = 30_000; // CSS pixels, about 30 screens.
const CAPTURE_MS = 550; // Chrome allows two pictures each second.
const STYLE = `
  * { scrollbar-width: none !important; scroll-behavior: auto !important; scroll-snap-type: none !important; }
  ::-webkit-scrollbar { display: none !important; }
  [data-browser-bull="fixed"] { opacity: 0 !important; transition: none !important; }
  [data-browser-bull="sticky"] { position: relative !important; inset: auto !important; }
`;

const SHORT = {
  "Screenshot copied": "Copied",
  "Screenshot copied, only the first part of this long page": "Copied the first part only",
  "Can't copy here, screenshot saved to Downloads": "Saved to Downloads",
  "Screenshot stopped, because the tab changed": "Stopped, the tab changed",
  "Screenshot stopped, because the page changed": "Stopped, the page changed",
};

class Stopped extends Error {} // The message is for the user.

let run = null; // { cancelled } while a screenshot runs.
let state = null; // What the panel shows while it runs. See tools-screenshot.js.

function tell(windowId, running, text) {
  const screenshotState = { windowId, running, text };
  state = running ? screenshotState : null;
  chrome.runtime.sendMessage({ screenshotState }).catch(() => {}); // The panel can be closed.
}

async function start(tab) {
  if (!tab) return;
  if (!/^https?:/.test(tab.url ?? "")) return showNotice(tab.id, "Can't take a screenshot of this page");
  if (run) {
    // The key again stops it. A key that is held down repeats, so wait a second.
    if (Date.now() - run.time > 1000) run.cancelled = true;
    return;
  }
  run = { cancelled: false, time: Date.now() };
  let notice;
  tell(tab.windowId, true, "Starting");
  try {
    const { cut, isCopied } = await withHiddenPage((ask) => take(tab, run, ask));
    if (!isCopied) notice = "Can't copy here, screenshot saved to Downloads";
    else notice = cut ? "Screenshot copied, only the first part of this long page" : "Screenshot copied";
  } catch (error) {
    console.log("Screenshot failed:", error);
    notice = error instanceof Stopped ? error.message : "Screenshot failed";
  }
  run = null;
  tell(tab.windowId, false, SHORT[notice] ?? notice);
  // The user can be on another tab now, so show it on the tab in front.
  const [front] = await chrome.tabs
    .query({ active: true, windowId: tab.windowId })
    .catch(() => []); // The window is closed.
  await showNotice(front?.id ?? tab.id, notice);
}

async function take(tab, current, ask) {
  const target = { tabId: tab.id };
  const inPage = async (func, ...args) => {
    const [{ result }] = await chrome.scripting.executeScript({ target, func, args });
    return result;
  };
  // Chrome takes a picture of the tab in front, so it must stay this tab.
  const check = async () => {
    if (current.cancelled) throw new Stopped("Screenshot stopped");
    const { active } = await chrome.tabs.get(tab.id);
    if (!active) throw new Stopped("Screenshot stopped, because the tab changed");
    // Not the address: some long pages change it while they scroll.
    const isSame = await inPage(() => Boolean(globalThis.browserBullScreenshot)).catch(() => false);
    if (!isSame) throw new Stopped("Screenshot stopped, because the page changed");
  };

  await chrome.scripting.insertCSS({ target, css: STYLE, origin: "USER" });
  let cut;
  try {
    await chrome.scripting.executeScript({ target, files: ["screenshot-page.js"] });
    const page = await inPage((max) => globalThis.browserBullScreenshot.load(max), MAX_HEIGHT);
    cut = page.height > MAX_HEIGHT;
    const height = Math.min(page.height, MAX_HEIGHT);
    let lastCapture = 0;
    for (let y = 0; y < height; y += page.area.height) {
      tell(tab.windowId, true, `${Math.round((y / height) * 100)}%`);
      await check();
      const top = await inPage((...a) => globalThis.browserBullScreenshot.scroll(...a), y, y === 0);
      const wait = lastCapture + CAPTURE_MS - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      await check();
      lastCapture = Date.now();
      const image = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
      await check();
      await ask("part", { ...page, height, image, top, first: y === 0 });
    }
  } finally {
    await inPage(() => globalThis.browserBullScreenshot?.finish()).catch(() => {});
    await chrome.scripting.removeCSS({ target, css: STYLE, origin: "USER" }).catch(() => {});
  }

  const picture = await ask("finish");
  tell(tab.windowId, true, "Copying");
  if (await copyPicture(tab, picture, ask)) return { cut, isCopied: true };
  const { url } = picture;
  const downloadId = await chrome.downloads.download({
    url,
    filename: fileName(tab.title ?? "", new Date()),
  });
  await downloaded(downloadId); // The hidden page holds the picture until then.
  return { cut, isCopied: false };
}

function downloaded(id) {
  return new Promise((resolve, reject) => {
    const check = (state) => {
      if (!state || state === "in_progress") return;
      chrome.downloads.onChanged.removeListener(changed);
      if (state === "complete") resolve();
      else reject(new Stopped("Screenshot not saved"));
    };
    const changed = (delta) => delta.id === id && check(delta.state?.current);
    chrome.downloads.onChanged.addListener(changed);
    chrome.downloads.search({ id }).then(([item]) => check(item?.state));
  });
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "screenshot") start(tab);
});

// The button in the panel. See tools-screenshot.js.
chrome.runtime.onMessage.addListener(({ screenshot }, sender, answer) => {
  if (screenshot === undefined) return;
  if (screenshot === "state") answer(state);
  else if (screenshot === "stop") {
    if (run) run.cancelled = true;
  } else chrome.tabs.get(screenshot).then(start, () => {});
});
