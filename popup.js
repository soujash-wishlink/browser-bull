import { runSpeedTest } from "./speedtest.js";

const byId = (id) => document.getElementById(id);
const start = byId("start");
const status = byId("status");
const NOTE = "Uses up to 60 MB";

const port = chrome.runtime.connect();
const video = byId("video");
let downloading = false;

port.onMessage.addListener((message) => {
  if (message.now) {
    const [value, unit] = message.now.split(" ");
    byId("now-value").textContent = value;
    byId("now-unit").textContent = unit;
  }
  if (message.video) {
    downloading = message.video.running;
    video.textContent = downloading ? "Cancel" : "Save";
    byId("video-status").textContent = message.video.text;
    byId("video-progress").hidden = !downloading;
    byId("video-progress").value = message.video.percent ?? 0;
  }
});

video.addEventListener("click", async () => {
  if (downloading) return port.postMessage({ cancel: true });
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (/^https?:/.test(tab?.url ?? "")) port.postMessage({ download: tab.url });
  else byId("video-status").textContent = "Open a web page with a video first.";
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
