import { fixedKeys } from "./keys.js";
import { hasVideo, videoTitle } from "./page-video.js";
import { createPeek } from "./peek.js";
import { createRange } from "./range.js";
import { setUpSide } from "./side-page.js";
import { findBest, formatKind, formatSize } from "./size.js";
import { setUpAiRow } from "./tools-ai.js";
import { setUpSlowRow } from "./tools-slow.js";
import { runSpeedTest } from "./speedtest.js";
import { formatLeft } from "./time-left.js";

const byId = (id) => document.getElementById(id);
const start = byId("start");
const status = byId("status");
const NOTE = "Uses up to 60 MB";
const FOLLOW_MS = 100;

const isWeb = ({ url }) => /^https?:/.test(url); // Extensions can't work on Chrome's own pages.

// The tab in front of the window that the panel is in. It changes while the panel is open.
const { id: windowId } = await chrome.windows.getCurrent();
async function readPage() {
  const [{ id, url = "", title = "" } = {}] = await chrome.tabs.query({ active: true, windowId });
  return { id, windowId, url, title };
}
let page = await readPage();

// The panel shows only the downloads of the tab in front. Chrome stops the background
// worker when it is idle, and that closes the port. The next click opens it again.
let port = null;
let states = {}; // The last state of each row, for the tab in front.
function connect() {
  const own = chrome.runtime.connect({ name: String(page.id) });
  port = own;
  own.onMessage.addListener(({ name, state }) => {
    if (port !== own) return;
    states[name] = state;
    rows[name](state);
    showVideoNote();
    dropOldChoices();
  });
  own.onDisconnect.addListener(() => {
    if (port === own) port = null;
  });
}
function send(message) {
  if (!port) connect();
  port.postMessage(message);
}

// The list of sizes belongs to one video. On the next page of the tab it is wrong.
function dropOldChoices() {
  for (const [name, { running, choices, url }] of Object.entries(states)) {
    if (running && choices && url !== page.url) send({ name, action: "cancel", tab: page });
  }
}

// The video on the page shows the part while the user moves the slider, but not during
// a save or a recording, because these can use the same video.
let peek = createPeek(page.id);
const working = new Set(); // The names of the rows that save now.
const canPeek = () => working.size === 0;

setUpAiRow(() => page);
const showSlow = setUpSlowRow();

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
    const message = { name, action, tab: page };
    await peek.back();
    send(message);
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
    const message = { name, action: "choose", tab: page, choice: selected, part: range.read() };
    go.disabled = true; // Only one click counts.
    await peek.back();
    send(message);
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
    const current = page;
    const web = isWeb(current);
    const hint = web ? await hintFor(current) : { text: notHere, likely: false };
    if (current !== page) return; // The user is in another tab now.
    // A result belongs to its own page. Other pages start fresh.
    const here = url === undefined || url === current.url;
    if (running) action = "cancel";
    else if (id && here) action = "show";
    else action = (here && other) || "start";
    button.disabled = action === "start" && !web;
    const labels = { start: startLabel, collect: "Get", update: "Update", cancel: "Cancel", show: "Open" };
    button.textContent = labels[action];
    button.title = action === "show" ? "Show in Finder" : "";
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

let likely = null; // The page is asked once, until it changes.
const seesVideo = (id) => (likely ??= hasVideo(id));

async function getVideoHint({ id }) {
  const isSeen = await seesVideo(id);
  return { likely: isSeen, text: isSeen ? "Shows quality and size" : "No video seen here" };
}

// The title of the video at the top of its section.
async function showTitle() {
  const current = page;
  const { id, url, title } = current;
  const isSeen = isWeb(current) && (await seesVideo(id));
  if (current !== page) return;
  const box = byId("title");
  box.hidden = !isSeen;
  if (!isSeen) return;
  const site = new URL(url).hostname.replace(/^www\./, "");
  box.querySelector("h2").textContent = videoTitle(title) || site;
  box.querySelector("h2").title = title; // The full text, if it is cut off.
  box.querySelector("p").textContent = site;
}

async function getRecordHint({ id }) {
  return { likely: await seesVideo(id), text: "If the download fails" };
}

const NO_PAGE = "No video on this page";
// The section with both video rows. It opens by itself if one of them works or has a
// result, until the user opens or closes a section. Closed, it says what happens inside.
const videos = byId("videos");
let isTouched = false;
for (const summary of document.querySelectorAll("summary")) {
  summary.addEventListener("click", () => (isTouched = true));
}

async function showVideoNote() {
  const current = page;
  const isSeen = isWeb(current) && (await seesVideo(current.id));
  if (current !== page) return;
  const all = Object.values(states);
  const working = all.find(({ running }) => running);
  const saved = all.find((state) => state.id && state.url === current.url);
  let note = isSeen ? "Video found" : "";
  if (saved) note = "Saved";
  if (working) {
    const { percent, text } = working;
    note = typeof percent === "number" ? `${Math.floor(percent)}% done` : text;
  }
  byId("video-note").textContent = note;
  if (!isTouched && (working || saved)) videos.open = true;
}

const rows = {
  video: createRow("video", "Check", "Save", NO_PAGE, getVideoHint),
  record: createRow("record", "Record", "Record at", NO_PAGE, getRecordHint),
};

function showPage() {
  for (const [name, show] of Object.entries(rows)) show(states[name] ?? { url: null });
  showTitle();
  showVideoNote();
  showSlow(page);
}
showPage();
connect();

// The user goes to another tab, or the tab goes to another page.
async function follow() {
  const last = page;
  const next = await readPage();
  if (next.id === undefined) return; // The window closes.
  page = next;
  likely = null;
  if (page.id !== last.id || page.url !== last.url) {
    peek.back();
    peek = createPeek(page.id);
  }
  if (page.id !== last.id) {
    working.clear();
    states = {};
    isTouched = false;
    port?.disconnect();
    connect();
  }
  showPage();
  dropOldChoices();
}
let following = null;
function followSoon() {
  clearTimeout(following);
  following = setTimeout(follow, FOLLOW_MS);
}
chrome.tabs.onActivated.addListener((tab) => {
  if (tab.windowId === windowId) followSoon();
});
chrome.tabs.onUpdated.addListener((id, { url, title, status }) => {
  if (id === page.id && (url || title || status === "complete")) followSoon();
});
setUpSide("tools");

byId("version").textContent = `Version ${chrome.runtime.getManifest().version}`;

// The keys that are set in Chrome now, with short names.
const KEYS = {
  _execute_action: "Open tools",
  "copy-title": "Copy title",
  screenshot: "Screenshot",
  "search-tabs": "Search tabs",
  "close-duplicates": "Close duplicates",
  "copy-for-ai": "Copy for AI",
};
Promise.all([chrome.commands.getAll(), fixedKeys()]).then(([commands, fixed]) => {
  for (const [name, label] of Object.entries(KEYS)) {
    const { shortcut } = commands.find((command) => command.name === name) ?? {};
    const key = document.createElement("kbd");
    key.textContent = shortcut || fixed[name] || "–";
    const item = document.createElement("span");
    item.className = "key";
    item.append(key, label);
    byId("shortcuts").append(item);
  }
});

byId("shortcuts").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("shortcuts.html") });
});

const formatMbps = (mbps) => (mbps < 10 ? mbps.toFixed(1) : String(Math.round(mbps)));

function show({ status: text, ping, download, upload }) {
  if (text) status.textContent = text;
  if (ping !== undefined) byId("ping").textContent = Math.round(ping);
  if (download !== undefined) byId("download").textContent = formatMbps(download);
  if (upload !== undefined) byId("upload").textContent = formatMbps(upload);
}

// Closing the panel stops the test, because the test runs in this page.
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
