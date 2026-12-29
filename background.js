import { createLiveMeter, formatBadge, formatRate } from "./meter.js";

const PAGES = { urls: ["http://*/*", "https://*/*"] };
const TICK_MS = 1000;

const meter = createLiveMeter();
const started = new Map(); // Request id to the time when its data started.
const downloads = new Map(); // Download id to { bytes, time } at the last tick.
const downloadUrls = new Set();
const ports = new Set(); // Visible pages, and the popup.
let timer = null;

// Page traffic. Chrome gives the size of a response, but not its progress.
chrome.webRequest.onResponseStarted.addListener((details) => {
  if (!details.fromCache) started.set(details.requestId, details.timeStamp);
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
}

chrome.downloads.onCreated.addListener(({ url, finalUrl }) => {
  downloadUrls.add(url).add(finalUrl);
});

async function tick() {
  await addDownloads();
  const mbps = meter.mbps(Date.now());
  for (const port of ports) port.postMessage(formatRate(mbps));
  chrome.action.setBadgeText({ text: ports.size ? formatBadge(mbps) : "" });
}

chrome.runtime.onConnect.addListener((port) => {
  ports.add(port);
  port.onDisconnect.addListener(() => {
    ports.delete(port);
    if (ports.size) return;
    clearInterval(timer);
    timer = null;
    chrome.action.setBadgeText({ text: "" });
  });
  timer ??= setInterval(tick, TICK_MS);
  tick();
});

chrome.runtime.onInstalled.addListener(async () => {
  chrome.action.setBadgeBackgroundColor({ color: "#b3261e" });
  chrome.action.setBadgeTextColor({ color: "#ffffff" });
  // Chrome adds content scripts only to pages that load after the install, so
  // this adds the label to the pages that are already open.
  const tabs = await chrome.tabs.query({ url: PAGES.urls });
  for (const tab of tabs) {
    chrome.scripting
      .executeScript({ target: { tabId: tab.id }, files: ["overlay.js"] })
      .catch(() => {}); // Chrome blocks some pages, such as the Web Store.
  }
});
