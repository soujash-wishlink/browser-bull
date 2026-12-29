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

async function showVideoState({ running, url, id, file, text, percent }) {
  const current = await page;
  // yt-dlp knows too many sites to guess which pages have a video, but Chrome's
  // own pages never have one.
  const web = /^https?:/.test(current);
  // The result of a download belongs to its own page. Other pages start fresh.
  const here = url === undefined || url === current;
  action = running ? "cancel" : id && here ? "show" : "download";
  video.disabled = action === "download" && !web;
  video.textContent = { cancel: "Cancel", show: "Show", download: "Save" }[action];
  video.title = action === "show" ? "Show in Finder" : "";
  if (running || (here && web)) videoStatus.textContent = text;
  else videoStatus.textContent = web ? "Saves to Downloads" : "No video on this page";
  videoStatus.title = (action === "show" && file) || "";
  progress.hidden = !running;
  progress.value = percent ?? 0;
}

showVideoState({ url: null }); // Nothing was downloaded yet.
port.onMessage.addListener(showVideoState);

video.addEventListener("click", async () => {
  if (action !== "download") return port.postMessage({ [action]: true });
  port.postMessage({ download: await page });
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
