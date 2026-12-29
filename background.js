import { createLiveMeter, formatBadge, formatRate } from "./meter.js";

const PAGES = { urls: ["http://*/*", "https://*/*"] };
const TICK_MS = 1000;

const meter = createLiveMeter();
const started = new Map(); // Request id to the time when its data started.
const downloads = new Map(); // Download id to { bytes, time } at the last tick.
const downloadUrls = new Set();
let popup = null; // The port of the open popup.
let timer = null; // Runs only while data arrives or the popup is open.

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
  const text = formatRate(mbps);
  popup?.postMessage(text);
  chrome.action.setBadgeText({ text: formatBadge(mbps) });
  chrome.action.setTitle({ title: `Browser Bull: ${text}` });
  // At zero, stop until the next request, so that an idle Chrome does no work.
  if (mbps === 0 && !downloading && !popup && started.size === 0) {
    clearInterval(timer);
    timer = null;
  }
}

function startTicking() {
  timer ??= setInterval(tick, TICK_MS);
}

chrome.runtime.onConnect.addListener((port) => {
  popup = port;
  port.onDisconnect.addListener(() => {
    if (popup === port) popup = null;
  });
  startTicking();
  tick();
});

function setUp() {
  chrome.action.setBadgeBackgroundColor({ color: "#b3261e" });
  chrome.action.setBadgeTextColor({ color: "#ffffff" });
  tick();
}
chrome.runtime.onInstalled.addListener(setUp);
chrome.runtime.onStartup.addListener(setUp);
