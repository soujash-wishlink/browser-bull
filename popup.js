import { runSpeedTest } from "./speedtest.js";

const byId = (id) => document.getElementById(id);
const start = byId("start");
const status = byId("status");
const NOTE = "Uses up to 60 MB";

const port = chrome.runtime.connect();
const video = byId("video");
const videoStatus = byId("video-status");
const progress = byId("video-progress");
const page = chrome.tabs
  .query({ active: true, lastFocusedWindow: true })
  .then(([tab]) => tab?.url ?? "");
let action = "download"; // What the video button does: download, cancel or show.

async function showVideoState({ running, url, id, text, percent }) {
  // A finished download belongs to its own page. Other pages start fresh.
  const here = url === undefined || url === (await page);
  action = running ? "cancel" : id && here ? "show" : "download";
  video.textContent = { cancel: "Cancel", show: "Show", download: "Save" }[action];
  video.title = action === "show" ? "Show in Finder" : "";
  videoStatus.textContent = running || here ? text : "Saves to Downloads";
  progress.hidden = !running;
  progress.value = percent ?? 0;
}

port.onMessage.addListener((message) => {
  if (message.now) {
    const [value, unit] = message.now.split(" ");
    byId("now-value").textContent = value;
    byId("now-unit").textContent = unit;
  }
  if (message.video) showVideoState(message.video);
});

video.addEventListener("click", async () => {
  if (action !== "download") return port.postMessage({ [action]: true });
  const url = await page;
  if (/^https?:/.test(url)) port.postMessage({ download: url });
  else videoStatus.textContent = "Open a web page with a video first.";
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
    if (!navigator.onLine) status.textContent = "You are offline.";
    else if (error.message === "HTTP 429") status.textContent = "Too many tests. Try again later.";
    else status.textContent = "The test failed. Try again.";
  } finally {
    start.disabled = false;
    start.textContent = "Again";
  }
});
