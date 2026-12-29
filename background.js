import { shortError } from "./errors.js";
import { createLiveMeter, formatBadge, formatRate } from "./meter.js";
import "./title.js";

const PAGES = { urls: ["http://*/*", "https://*/*"] };
const TICK_MS = 1000;

const meter = createLiveMeter();
const started = new Map(); // Request id to the time when its data started.
const downloads = new Map(); // Download id to { bytes, time } at the last tick.
const downloadUrls = new Set();
let popup = null; // The port of the open popup.
let video = null; // The state of the last video download.
// Chrome stops this worker when it is idle, so a finished download is also kept
// in session storage.
const restored = chrome.storage.session.get("video").then((saved) => {
  video ??= saved.video ?? null;
});
let helper = null; // The port of the helper while it downloads.
let timer = null; // Runs only while data arrives.

// Page traffic. Chrome gives the size of a response, but not its progress.
chrome.webRequest.onResponseStarted.addListener((details) => {
  if (details.fromCache) return;
  started.set(details.requestId, details.timeStamp);
  startTicking();
}, PAGES);

chrome.webRequest.onCompleted.addListener(
  (details) => {
    const start = started.get(details.requestId);
    started.delete(details.requestId);
    if (start === undefined || details.fromCache || details.method === "HEAD") return;
    if (details.statusCode === 304 || downloadUrls.has(details.url)) return;
    const header = details.responseHeaders?.find(
      ({ name }) => name.toLowerCase() === "content-length",
    );
    meter.add(start, details.timeStamp, Number(header?.value) || 0);
  },
  PAGES,
  ["responseHeaders"],
);

chrome.webRequest.onErrorOccurred.addListener((details) => {
  started.delete(details.requestId);
}, PAGES);

// File downloads. Chrome gives their progress, so these are live.
async function addDownloads() {
  const active = await chrome.downloads.search({ state: "in_progress" });
  const now = Date.now();
  const ids = new Set(active.map(({ id }) => id));
  for (const id of downloads.keys()) if (!ids.has(id)) downloads.delete(id);
  for (const { id, bytesReceived } of active) {
    const last = downloads.get(id);
    if (last) meter.add(last.time, now, bytesReceived - last.bytes);
    downloads.set(id, { bytes: bytesReceived, time: now });
  }
  return active.length > 0;
}

chrome.downloads.onCreated.addListener(({ url, finalUrl }) => {
  downloadUrls.add(url).add(finalUrl);
  startTicking();
});

async function tick() {
  const downloading = await addDownloads();
  const mbps = meter.mbps(Date.now());
  chrome.action.setBadgeText({ text: formatBadge(mbps) });
  chrome.action.setTitle({ title: `Browser Bull: ${formatRate(mbps)}` });
  // At zero, stop until the next request, so that an idle Chrome does no work.
  if (mbps === 0 && !downloading && started.size === 0) {
    clearInterval(timer);
    timer = null;
  }
}

function startTicking() {
  timer ??= setInterval(tick, TICK_MS);
}

// Video downloads. The helper program on the computer runs yt-dlp.
function setVideo(state) {
  video = state;
  popup?.postMessage(video);
  if (!video.running) chrome.storage.session.set({ video });
}

function startVideo(url) {
  if (helper) return;
  const port = chrome.runtime.connectNative("com.browserbull.helper");
  helper = port;
  setVideo({ running: true, url, text: "Looking for the video…" });
  port.onMessage.addListener(({ percent, part, file, id, error }) => {
    if (helper !== port) return;
    if (error) {
      console.log("Video download failed:", error);
      setVideo({ ...video, result: shortError(error) });
    } else if (file) setVideo({ ...video, id, file, result: "Saved to Downloads" });
    else setVideo({ ...video, percent, text: `Saving ${part}: ${Math.floor(percent)}%` });
  });
  port.onDisconnect.addListener(() => {
    const message = chrome.runtime.lastError?.message ?? "";
    if (helper !== port) return; // The user cancelled it.
    helper = null;
    const missing = /not found|forbidden/i.test(message);
    setVideo({
      running: false,
      url,
      id: video.id,
      file: video.file,
      text: missing
        ? "Install the helper first"
        : (video.result ?? "Download failed"),
    });
  });
  port.postMessage({ url });
}

function cancelVideo() {
  const port = helper;
  helper = null;
  port?.disconnect(); // The helper stops yt-dlp when this closes.
  setVideo({ running: false, text: "Cancelled" });
}

// Shows the saved video in Finder.
function showVideo() {
  const port = chrome.runtime.connectNative("com.browserbull.helper");
  port.onMessage.addListener(({ error }) => setVideo({ running: false, text: shortError(error) }));
  port.onDisconnect.addListener(() => void chrome.runtime.lastError);
  port.postMessage({ show: video.id });
}

chrome.runtime.onConnect.addListener((port) => {
  popup = port;
  restored.then(() => {
    if (video && popup === port) port.postMessage(video);
  });
  port.onMessage.addListener((message) => {
    if (message.download) startVideo(message.download);
    if (message.cancel) cancelVideo();
    if (message.show && video?.id) showVideo();
  });
  port.onDisconnect.addListener(() => {
    if (popup === port) popup = null;
  });
});

function setUp() {
  chrome.action.setBadgeBackgroundColor({ color: "#7a1e24" });
  chrome.action.setBadgeTextColor({ color: "#ffffff" });
  tick();
}
chrome.runtime.onInstalled.addListener(setUp);
chrome.runtime.onStartup.addListener(setUp);
