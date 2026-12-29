import { findDuplicates } from "./duplicates.js";
import { runSpeedTest } from "./speedtest.js";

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
function createRow(name, startLabel, notHere) {
  const button = byId(name);
  const line = byId(`${name}-status`);
  const progress = byId(`${name}-progress`);
  let action = "start";

  button.addEventListener("click", async () => {
    port.postMessage({ name, action, tab: await page });
  });

  return async ({ running, url, id, downloadId, file, text, percent }) => {
    const current = await page;
    // Chrome does not let extensions work on its own pages.
    const web = /^https?:/.test(current.url);
    // A result belongs to its own page. Other pages start fresh.
    const here = url === undefined || url === current.url;
    const saved = id ?? downloadId;
    action = running ? "cancel" : saved && here ? "show" : "start";
    button.disabled = action === "start" && !web;
    button.textContent = { start: startLabel, cancel: "Cancel", show: "Show" }[action];
    button.title = action === "show" ? "Show in Finder" : "";
    if (running || (here && web)) line.textContent = text;
    else line.textContent = web ? "Saves to Downloads" : notHere;
    line.title = (action === "show" && file) || "";
    progress.hidden = !running;
    progress.value = percent ?? 0;
  };
}

// The row for duplicate tabs. It counts them in this window now, so it works on
// every page.
function createDuplicatesRow() {
  const button = byId("duplicates");
  const line = byId("duplicates-status");
  let action = "start";

  button.addEventListener("click", async () => {
    button.disabled = true;
    port.postMessage({ name: "duplicates", action, tab: await page });
  });

  let state = {};
  async function render() {
    let { text, closed, windowId } = state;
    const current = await page;
    const { extra, withWork } = await findDuplicates(current.windowId);
    const count = extra.length;
    if (windowId !== undefined && windowId !== current.windowId) text = closed = undefined;
    action = count === 0 && closed?.length ? "undo" : "start";
    button.textContent = action === "undo" ? "Undo" : "Close";
    button.disabled = action === "start" && count === 0;
    if (count > 0) line.textContent = `${count} extra ${count === 1 ? "tab" : "tabs"}`;
    else line.textContent = text ?? (withWork ? `Kept ${withWork} with your work` : "None open");
  }

  // Tabs can open, load or close while the panel is open.
  chrome.tabs.onUpdated.addListener((id, { status }) => status === "complete" && render());
  chrome.tabs.onRemoved.addListener(render);

  return (next) => {
    state = next;
    render();
  };
}

const rows = {
  duplicates: createDuplicatesRow(),
  video: createRow("video", "Save", "No video on this page"),
  screenshot: createRow("screenshot", "Take", "Not on this page"),
};
for (const show of Object.values(rows)) show({ url: null }); // Nothing is saved yet.
port.onMessage.addListener(({ name, state }) => rows[name](state));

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
