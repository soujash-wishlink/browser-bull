import { hasVideo, videoTitle } from "./page-video.js";
import { formatKind, formatSize } from "./size.js";
import { runSpeedTest } from "./speedtest.js";
import { formatTime, readRange } from "./time.js";

const byId = (id) => document.getElementById(id);
const start = byId("start");
const status = byId("status");
const NOTE = "Uses up to 60 MB";

const port = chrome.runtime.connect();
const page = chrome.tabs
  .query({ active: true, lastFocusedWindow: true })
  .then(([{ id, windowId, url = "", title = "" } = {}]) => ({ id, windowId, url, title }));

// A row for a task that the background worker runs. Its one button starts the
// task, cancels it, or shows the saved file.
function createRow(name, startLabel, notHere, hintFor) {
  const button = byId(name);
  const line = byId(`${name}-status`);
  const progress = byId(`${name}-progress`);
  let action = "start";

  button.addEventListener("click", async () => {
    port.postMessage({ name, action, tab: await page });
  });

  // The times for a part of the video. The sizes follow them.
  const range = byId(`${name}-range`);
  const from = byId(`${name}-from`);
  const to = byId(`${name}-to`);
  let shown = { choices: [] };
  const getRange = () => (range.hidden ? null : readRange(from.value, to.value, shown.seconds));
  range.addEventListener("input", () => {
    range.classList.toggle("wrong", getRange() === undefined);
    showButtons();
  });

  function showChoices(choices, seconds) {
    if (JSON.stringify(shown) === JSON.stringify({ choices, seconds })) return;
    shown = { choices, seconds };
    range.hidden = choices.length === 0 || seconds === undefined;
    range.classList.remove("wrong");
    from.value = to.value = "";
    to.placeholder = seconds ? formatTime(seconds) : "end";
    showButtons();
  }

  // One button for each size of the video.
  function showButtons() {
    const { choices, seconds } = shown;
    const part = getRange();
    const share = part && seconds ? ((part.end ?? seconds) - part.start) / seconds : 1;
    const box = byId(`${name}-choices`);
    box.hidden = choices.length === 0;
    box.replaceChildren(
      ...choices.map((item, choice) => {
        const pick = document.createElement("button");
        pick.type = "button";
        const size = document.createElement("span");
        const bytes = seconds || !part ? item.size * share : null;
        const wait = item.seconds && item.seconds * share; // Of a recording.
        size.textContent = formatSize({ ...item, size: bytes, seconds: wait });
        pick.disabled = part === undefined;
        pick.append(formatKind(item), size);
        pick.addEventListener("click", () => {
          port.postMessage({ name, action: "choose", choice, part });
        });
        return pick;
      }),
    );
  }

  return async ({ running, url, id, file, text, percent, choices, seconds, other }) => {
    const current = await page;
    // Chrome does not let extensions work on its own pages.
    const web = /^https?:/.test(current.url);
    // A result belongs to its own page. Other pages start fresh.
    const here = url === undefined || url === current.url;
    if (running) action = "cancel";
    else if (id && here) action = "show";
    else action = (here && other) || "start";
    button.disabled = action === "start" && !web;
    const labels = { start: startLabel, collect: "Get", update: "Update", cancel: "Cancel", show: "Show" };
    button.textContent = labels[action];
    button.title = action === "show" ? "Show in Finder" : "";
    const hint = web ? await hintFor(current) : { text: notHere, likely: false };
    const own = running || (here && web);
    line.textContent = own ? text : hint.text;
    line.title = action === "show" ? (file ?? "") : line.textContent;
    byId(`${name}-row`).classList.toggle("unlikely", !own && !hint.likely);
    showChoices(running ? (choices ?? []) : [], seconds);
    progress.hidden = !running || choices !== undefined;
    if (percent === null) progress.removeAttribute("value"); // Chrome shows that it works.
    else progress.value = percent ?? 0;
  };
}

let likely = null; // The page is asked once.
const seesVideo = (id) => (likely ??= hasVideo(id));

async function getVideoHint({ id, title }) {
  if (!(await seesVideo(id))) return { likely: false, text: "No video seen here" };
  return { likely: true, text: videoTitle(title) || "Saves to Downloads" };
}

async function getRecordHint({ id }) {
  return { likely: await seesVideo(id), text: "For videos that Save can't get" };
}

const NO_PAGE = "No video on this page";
const rows = {
  video: createRow("video", "Save", NO_PAGE, getVideoHint),
  record: createRow("record", "Record", NO_PAGE, getRecordHint),
};
for (const show of Object.values(rows)) show({ url: null }); // Nothing is saved yet.
port.onMessage.addListener(({ name, state }) => rows[name](state));

// The keys that are set in Chrome now, with short names.
const KEYS = {
  "copy-title": "Copy title",
  screenshot: "Screenshot",
  "search-tabs": "Search tabs",
  "close-duplicates": "Close duplicates",
};
chrome.commands.getAll().then((commands) => {
  for (const [name, label] of Object.entries(KEYS)) {
    const { shortcut } = commands.find((command) => command.name === name) ?? {};
    const key = document.createElement("kbd");
    key.textContent = shortcut || "–";
    const item = document.createElement("span");
    item.className = "key";
    item.append(key, label);
    byId("shortcuts").append(item);
  }
});

byId("shortcuts").addEventListener("click", async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL("shortcuts.html") });
  window.close();
});

const formatMbps = (mbps) => (mbps < 10 ? mbps.toFixed(1) : String(Math.round(mbps)));

function show({ status: text, ping, download, upload }) {
  if (text) status.textContent = text;
  if (ping !== undefined) byId("ping").textContent = Math.round(ping);
  if (download !== undefined) byId("download").textContent = formatMbps(download);
  if (upload !== undefined) byId("upload").textContent = formatMbps(upload);
}

// Closing the popup stops the test, because the test runs in this page.
start.addEventListener("click", async () => {
  start.disabled = true;
  start.textContent = "Testing";
  byId("results").hidden = false;
  for (const id of ["ping", "download", "upload"]) byId(id).textContent = "–";
  try {
    await runSpeedTest(show);
    status.textContent = NOTE;
  } catch (error) {
    console.log("Speed test failed:", error);
    if (!navigator.onLine) status.textContent = "You are offline";
    else if (error.message === "HTTP 429") status.textContent = "Try again later";
    else status.textContent = "Test failed";
  } finally {
    start.disabled = false;
    start.textContent = "Again";
  }
});
