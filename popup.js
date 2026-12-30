import { aiKey } from "./keys.js";
import { hasVideo, videoTitle } from "./page-video.js";
import { createPeek } from "./peek.js";
import { createRange } from "./range.js";
import { findBest, formatKind, formatSize } from "./size.js";
import { setUpAiRow } from "./popup-ai.js";
import { setUpSlowRow } from "./popup-slow.js";
import { runSpeedTest } from "./speedtest.js";
import { formatLeft } from "./time-left.js";

const byId = (id) => document.getElementById(id);
const start = byId("start");
const status = byId("status");
const NOTE = "Uses up to 60 MB";

const page = chrome.tabs
  .query({ active: true, lastFocusedWindow: true })
  .then(([{ id, windowId, url = "", title = "" } = {}]) => ({ id, windowId, url, title }));

// The panel shows only the downloads of its own tab.
const port = chrome.runtime.connect({ name: String((await page).id) });

// The video on the page shows the part while the user moves the slider, but not during
// a save or a recording, because these can use the same video.
const peek = createPeek(page);
const working = new Set(); // The names of the rows that save now.
const canPeek = () => working.size === 0;

setUpAiRow(page);
setUpSlowRow(page);

// A row for a task that the background worker runs. Its one button starts the
// task, cancels it, or shows the saved file.
function createRow(name, startLabel, goLabel, notHere, hintFor) {
  const button = byId(name);
  const line = byId(`${name}-status`);
  const progress = byId(`${name}-progress`);
  const bar = progress.querySelector("progress");
  const [done, rest] = progress.querySelectorAll("span");
  let action = "start";

  button.addEventListener("click", async () => {
    await peek.back();
    port.postMessage({ name, action, tab: await page });
  });

  let shown = { choices: [] };
  let selected = 0; // The place of the choice in the list.
  // The part of the video to save. The sizes follow it.
  const range = createRange(byId(`${name}-range`), {
    onChange: showButtons,
    onMove: (time, seconds) => canPeek() && peek.move(time, seconds),
    onDrop: (part, isEnd) => canPeek() && peek.play(part, isEnd),
    onReset: () => peek.back(),
  });
  const go = byId(`${name}-go`); // Starts with the choice and the part.
  const box = byId(`${name}-choices`);

  async function startChoice() {
    const message = { name, action: "choose", tab: await page, choice: selected, part: range.read() };
    go.disabled = true; // Only one click counts.
    await peek.back();
    port.postMessage(message);
  }
  go.addEventListener("click", startChoice);
  byId(`${name}-range`).addEventListener("keydown", ({ key, target }) => {
    if (key === "Enter" && target.matches(".time") && !go.disabled) startChoice();
  });

  function showChoices(choices, seconds) {
    if (JSON.stringify(shown) === JSON.stringify({ choices, seconds })) return;
    shown = { choices, seconds };
    selected = Math.max(0, findBest(choices));
    range.show(choices.length === 0 ? undefined : seconds);
    showButtons();
  }

  // One button for each size of the video, and the button that starts.
  function showButtons() {
    const { choices, seconds } = shown;
    box.hidden = go.hidden = choices.length === 0;
    if (box.hidden) return;
    const part = range.read();
    const share = part && seconds ? ((part.end ?? seconds) - part.start) / seconds : 1;
    const sizes = choices.map((item) => {
      const bytes = seconds || !part ? item.size * share : null;
      const wait = item.seconds && item.seconds * share; // Of a recording.
      return formatSize({ ...item, size: bytes, seconds: wait });
    });
    const hadFocus = box.contains(document.activeElement);
    box.replaceChildren(
      ...choices.map((item, choice) => {
        const pick = document.createElement("button");
        pick.type = "button";
        const size = document.createElement("span");
        size.textContent = sizes[choice];
        pick.setAttribute("aria-pressed", choice === selected);
        pick.append(formatKind(item), size);
        pick.addEventListener("click", () => {
          selected = choice;
          showButtons();
        });
        return pick;
      }),
    );
    if (hadFocus) box.children[selected].focus();
    go.disabled = part === undefined;
    const isKnown = choices[selected].size || choices[selected].seconds;
    const details = isKnown && !go.disabled ? ` · ${sizes[selected]}` : "";
    go.textContent = `${goLabel} ${formatKind(choices[selected])}${details}`;
  }

  return async ({ running, url, id, file, text, percent, left, choices, seconds, other }) => {
    if (running && !choices) working.add(name);
    else working.delete(name);
    const current = await page;
    // Chrome does not let extensions work on its own pages.
    const web = /^https?:/.test(current.url);
    // A result belongs to its own page. Other pages start fresh.
    const here = url === undefined || url === current.url;
    if (running) action = "cancel";
    else if (id && here) action = "show";
    else action = (here && other) || "start";
    button.disabled = action === "start" && !web;
    const labels = { start: startLabel, collect: "Get", update: "Update", cancel: "Cancel", show: "Open" };
    button.textContent = labels[action];
    button.title = action === "show" ? "Show in Finder" : "";
    const hint = web ? await hintFor(current) : { text: notHere, likely: false };
    const own = running || (here && web);
    line.textContent = own ? text : hint.text;
    line.title = action === "show" ? (file ?? "") : line.textContent;
    byId(`${name}-row`).classList.toggle("unlikely", !own && !hint.likely);
    byId(`${name}-row`).classList.toggle("done", action === "show");
    showChoices(running ? (choices ?? []) : [], seconds);
    progress.hidden = !running || choices !== undefined;
    const isKnown = typeof percent === "number";
    if (isKnown) bar.value = percent;
    else bar.removeAttribute("value"); // Then the line moves.
    done.textContent = isKnown ? `${Math.floor(percent)}%` : "";
    rest.textContent = formatLeft(left);
  };
}

let likely = null; // The page is asked once.
const seesVideo = (id) => (likely ??= hasVideo(id));

async function getVideoHint({ id }) {
  const isSeen = await seesVideo(id);
  return { likely: isSeen, text: isSeen ? "Shows quality and size" : "No video seen here" };
}

// The title of the video at the top of its section.
page.then(async ({ id, url, title }) => {
  if (!/^https?:/.test(url) || !(await seesVideo(id))) return;
  const site = new URL(url).hostname.replace(/^www\./, "");
  const box = byId("title");
  box.querySelector("h2").textContent = videoTitle(title) || site;
  box.querySelector("h2").title = title; // The full text, if it is cut off.
  box.querySelector("p").textContent = site;
  box.hidden = false;
});

async function getRecordHint({ id }) {
  return { likely: await seesVideo(id), text: "If the download fails" };
}

const NO_PAGE = "No video on this page";
// The section with both video rows. It opens by itself if one of them works or has a
// result, until the user opens or closes a section. Closed, it says what happens inside.
const videos = byId("videos");
const videoStates = {};
let isTouched = false;
for (const summary of document.querySelectorAll("summary")) {
  summary.addEventListener("click", () => (isTouched = true));
}

async function showVideoNote() {
  const { id, url } = await page;
  const states = Object.values(videoStates);
  const working = states.find(({ running }) => running);
  const saved = states.find((state) => state.id && state.url === url);
  const isSeen = /^https?:/.test(url) && (await seesVideo(id));
  let note = isSeen ? "Video found" : "";
  if (saved) note = "Saved";
  if (working) {
    const { percent, text } = working;
    note = typeof percent === "number" ? `${Math.floor(percent)}% done` : text;
  }
  byId("video-note").textContent = note;
  if (!isTouched && (working || saved)) videos.open = true;
}
showVideoNote();

const rows = {
  video: createRow("video", "Check", "Save", NO_PAGE, getVideoHint),
  record: createRow("record", "Record", "Record at", NO_PAGE, getRecordHint),
};
for (const show of Object.values(rows)) show({ url: null }); // Nothing is saved yet.
port.onMessage.addListener(({ name, state }) => {
  rows[name](state);
  videoStates[name] = state;
  showVideoNote();
});

byId("version").textContent = `Version ${chrome.runtime.getManifest().version}`;

// The keys that are set in Chrome now, with short names.
const KEYS = {
  "copy-title": "Copy title",
  screenshot: "Screenshot",
  "search-tabs": "Search tabs",
  "close-duplicates": "Close duplicates",
  "copy-for-ai": "Copy for AI",
};
Promise.all([chrome.commands.getAll(), aiKey()]).then(([commands, fixedKey]) => {
  for (const [name, label] of Object.entries(KEYS)) {
    const { shortcut } = commands.find((command) => command.name === name) ?? {};
    const key = document.createElement("kbd");
    key.textContent = shortcut || (name === "copy-for-ai" ? fixedKey : "–");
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
