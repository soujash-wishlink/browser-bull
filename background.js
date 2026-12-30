import { createLiveMeter, formatBadge, formatRate } from "./meter.js";
import "./close-duplicates.js";
import "./copy-for-ai.js";
import "./float-relay.js";
import "./marker-relay.js";
import "./page-errors.js";
import "./page-requests.js";
import "./player-relay.js";
import "./record-video.js";
import "./screenshot.js";
import "./self-update.js";
import "./sidebar.js";
import "./slow.js";
import "./closed-tabs.js";
import "./speed-relay.js";
import "./tab-search.js";
import "./title.js";
import "./video.js";

const PAGES = { urls: ["http://*/*", "https://*/*"] };
const TICK_MS = 1000;

const meter = createLiveMeter();
const started = new Map(); // Request id to the time when its data started.
const downloads = new Map(); // Download id to { bytes, time } at the last tick.
const downloadUrls = new Set();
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
  const all = await chrome.downloads.search({ state: "in_progress" });
  const active = all.filter(({ url }) => /^https?:/.test(url)); // Not a screenshot.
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
  chrome.action.setTitle({ title: `Enhanced Browser: ${formatRate(mbps)}` });
  // At zero, stop until the next request, so that an idle Chrome does no work.
  if (mbps === 0 && !downloading && started.size === 0) {
    clearInterval(timer);
    timer = null;
  }
}

function startTicking() {
  timer ??= setInterval(tick, TICK_MS);
}

function setUp() {
  chrome.action.setBadgeBackgroundColor({ color: "#5c5c60" });
  chrome.action.setBadgeTextColor({ color: "#ffffff" });
  tick();
}
chrome.runtime.onInstalled.addListener(setUp);
chrome.runtime.onStartup.addListener(setUp);

// Chrome adds content scripts only to pages that load after the install, so this
// adds them to the pages that are already open.
const CONTENT = chrome.runtime.getManifest().content_scripts[0].js;
chrome.runtime.onInstalled.addListener(async () => {
  for (const { id } of await chrome.tabs.query({ url: "<all_urls>", discarded: false })) {
    chrome.scripting
      .executeScript({ target: { tabId: id, allFrames: true }, files: CONTENT })
      .catch(() => {}); // Chrome blocks some pages, such as the Web Store.
    chrome.scripting
      .executeScript({ target: { tabId: id, allFrames: true }, files: ["media-hook.js"], world: "MAIN" })
      .catch(() => {});
  }
});
