// Full page screenshots: takes one picture for each screen of the page and joins
// them. Nothing leaves the computer.
import { withHiddenPage } from "./hidden.js";
import { showNotice } from "./notice.js";
import { fileName } from "./picture.js";
import { createTask } from "./tasks.js";

const MAX_HEIGHT = 30_000; // CSS pixels, about 30 screens.
const CAPTURE_MS = 550; // Chrome allows two pictures each second.
const STYLE = `
  * { scrollbar-width: none !important; scroll-behavior: auto !important; scroll-snap-type: none !important; }
  ::-webkit-scrollbar { display: none !important; }
  [data-browser-bull="fixed"] { opacity: 0 !important; transition: none !important; }
  [data-browser-bull="sticky"] { position: relative !important; inset: auto !important; }
`;

class Stopped extends Error {} // The message is for the user.

let run = null; // { cancelled } while a screenshot runs.
const task = createTask("screenshot", { start, cancel, show });

function cancel() {
  if (run) run.cancelled = true;
}

async function show() {
  const { downloadId } = task.state ?? {};
  if (!downloadId) return;
  // The first search makes Chrome check if the file is still there.
  await chrome.downloads.search({ id: downloadId });
  await new Promise((resolve) => setTimeout(resolve, 200));
  const [file] = await chrome.downloads.search({ id: downloadId });
  if (file?.exists) chrome.downloads.show(downloadId);
  else task.set({ running: false, text: "Picture moved or deleted" });
}

async function start(tab) {
  if (run || !/^https?:/.test(tab?.url ?? "")) return;
  const current = (run = { cancelled: false });
  const { url } = tab;
  let end;
  try {
    const { downloadId, cut } = await withHiddenPage((ask) => take(tab, current, ask));
    end = { downloadId, text: cut ? "Saved the first part" : "Saved to Downloads" };
  } catch (error) {
    console.log("Screenshot failed:", error);
    end = { text: error instanceof Stopped ? error.message : "Screenshot failed" };
  }
  run = null;
  task.set({ running: false, url, ...end });
  await showNotice(tab.id, end.downloadId ? `Screenshot: ${end.text.toLowerCase()}` : end.text);
}

async function take(tab, current, ask) {
  const target = { tabId: tab.id };
  const progress = (percent, text) => task.set({ running: true, url: tab.url, percent, text });
  const inPage = async (func, ...args) => {
    const [{ result }] = await chrome.scripting.executeScript({ target, func, args });
    return result;
  };
  // Chrome takes a picture of the tab in front, so it must stay this tab.
  const check = async () => {
    if (current.cancelled) throw new Stopped("Cancelled");
    const { active, url } = await chrome.tabs.get(tab.id);
    if (!active) throw new Stopped("Stopped: tab changed");
    if (url.split("#")[0] !== tab.url.split("#")[0]) throw new Stopped("Stopped: page changed");
  };

  progress(0, "Loading the page…");
  await chrome.scripting.insertCSS({ target, css: STYLE, origin: "USER" });
  let cut;
  try {
    await chrome.scripting.executeScript({ target, files: ["screenshot-page.js"] });
    const page = await inPage((max) => globalThis.browserBullScreenshot.load(max), MAX_HEIGHT);
    cut = page.height > MAX_HEIGHT;
    const height = Math.min(page.height, MAX_HEIGHT);
    let lastCapture = 0;
    for (let y = 0; y < height; y += page.area.height) {
      await check();
      const top = await inPage((...a) => globalThis.browserBullScreenshot.scroll(...a), y, y === 0);
      const wait = lastCapture + CAPTURE_MS - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      await check();
      lastCapture = Date.now();
      const image = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
      await check();
      await ask("part", { ...page, height, image, top, first: y === 0 });
      const percent = Math.min(99, Math.floor(((y + page.area.height) / height) * 100));
      progress(percent, `Taking picture: ${percent}%`);
    }
  } finally {
    await inPage(() => globalThis.browserBullScreenshot?.finish()).catch(() => {});
    await chrome.scripting.removeCSS({ target, css: STYLE, origin: "USER" }).catch(() => {});
  }

  const url = await ask("finish");
  const downloadId = await chrome.downloads.download({
    url,
    filename: fileName(tab.title ?? "", new Date()),
  });
  await downloaded(downloadId); // The hidden page holds the picture until then.
  return { downloadId, cut };
}

function downloaded(id) {
  return new Promise((resolve, reject) => {
    const check = (state) => {
      if (!state || state === "in_progress") return;
      chrome.downloads.onChanged.removeListener(changed);
      if (state === "complete") resolve();
      else reject(new Stopped("Not saved"));
    };
    const changed = (delta) => delta.id === id && check(delta.state?.current);
    chrome.downloads.onChanged.addListener(changed);
    chrome.downloads.search({ id }).then(([item]) => check(item?.state));
  });
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "screenshot") start(tab);
});
