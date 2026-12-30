// Counts the requests of each page for the Internet and the Shared data rows, and remembers
// the ones that failed. Only the browser knows why a request failed. It stays in the memory of Chrome.
import { siteOf, trackerName } from "./sites.js";

const PAGES = { urls: ["http://*/*", "https://*/*"] };
const MOST = 20; // Failed requests that stay in the list.
const MOST_SITES = 200;
const SAVE_MS = 400;
const NEW_MS = 500; // A page that starts this much later is another page.
const keyOf = (tabId) => `pageRequests:${tabId}`;

const logs = new Map(); // Tab id to the log of its page.
const workerFailures = []; // Of service workers. They belong to a site, not to a tab.
const timers = new Map();

// Chrome stops the worker when it is idle, so the logs are also in session storage.
const ready = chrome.storage.session.get(null).then((items) => {
  for (const [key, log] of Object.entries(items)) {
    if (key.startsWith("pageRequests:")) logs.set(Number(key.slice(13)), log);
  }
});

// Without the start of the page, the numbers are not complete.
function open(tabId, start, url) {
  const isWhole = Boolean(url);
  const site = isWhole ? siteOf(new URL(url).hostname) : null;
  // Not ready means that the old page is still there, until the server answers.
  const log = { start, isWhole, site, isReady: false, main: null, bytes: 0, unsized: 0, failed: 0, failures: [], sites: {} };
  logs.set(tabId, log);
  return log;
}
const logOf = (tabId) => logs.get(tabId) ?? open(tabId, 0, null);

function save(tabId) {
  if (timers.has(tabId)) return;
  const write = async () => {
    timers.delete(tabId);
    if (!logs.has(tabId)) return;
    await chrome.storage.session.set({ [keyOf(tabId)]: logs.get(tabId) });
    chrome.runtime.sendMessage({ pageChanged: tabId }).catch(() => {}); // The panel can be closed.
  };
  timers.set(tabId, setTimeout(write, SAVE_MS));
}

// The part after "?" can be secret, so it is not kept.
function fail({ tabId, url, method, timeStamp, initiator }, reason) {
  const failure = { reason, method, url: url.split(/[?#]/)[0], time: timeStamp, initiator };
  const list = tabId >= 0 ? logOf(tabId).failures : workerFailures;
  if (tabId >= 0) logOf(tabId).failed++;
  list.push(failure);
  if (list.length > MOST) list.shift();
}

// The site that gets a request.
function countSite(log, url) {
  const site = siteOf(new URL(url).hostname);
  if (!log.sites[site] && Object.keys(log.sites).length >= MOST_SITES) return;
  const entry = (log.sites[site] ??= { count: 0, tracker: null });
  entry.count++;
  entry.tracker ??= trackerName(url);
}

function readHeaders(headers = []) {
  const found = Object.fromEntries(headers.map(({ name, value }) => [name.toLowerCase(), value]));
  const first = (...names) => names.map((name) => found[name]).find(Boolean) ?? null;
  return {
    server: first("server"),
    cache: first("cf-cache-status", "x-vercel-cache", "x-cache"),
    requestId: first("x-request-id", "x-amzn-requestid", "x-amz-cf-id", "x-vercel-id", "cf-ray"),
    size: Number(found["content-length"] ?? NaN),
  };
}

const isShown = ({ documentLifecycle }) => !["prerender", "pending_deletion"].includes(documentLifecycle);

// The page that the user leaves can still send requests. They are not of the new page.
function isOfPage({ tabId, type, frameId, initiator }) {
  const log = logs.get(tabId);
  if (!log?.isWhole || type === "main_frame") return true;
  if (!log.isReady) return false;
  if (frameId !== 0 || !/^https?:/.test(initiator ?? "")) return true;
  return siteOf(new URL(initiator).hostname) === log.site;
}

const on = (event, handle, ...options) =>
  event.addListener((details) => void ready.then(() => isShown(details) && handle(details)), ...options);

on(
  chrome.webRequest.onBeforeRequest,
  ({ tabId, timeStamp, url }) => tabId >= 0 && open(tabId, timeStamp, url),
  { ...PAGES, types: ["main_frame"] },
);
on(
  chrome.webRequest.onResponseStarted,
  ({ tabId }) => tabId >= 0 && (logOf(tabId).isReady = true),
  { ...PAGES, types: ["main_frame"] },
);

on(
  chrome.webRequest.onCompleted,
  (details) => {
    const { tabId, type, ip, statusCode, fromCache, method } = details;
    if (!isOfPage(details)) return;
    if (statusCode >= 400) fail(details, String(statusCode));
    if (tabId < 0) return;
    const log = logOf(tabId);
    countSite(log, details.url);
    const { size, ...headers } = readHeaders(details.responseHeaders);
    if (type === "main_frame") log.main = { ip, status: statusCode, ...headers };
    if (!fromCache && method !== "HEAD" && ![204, 304].includes(statusCode)) {
      if (Number.isNaN(size)) log.unsized++;
      else log.bytes += size;
    }
    save(tabId);
  },
  PAGES,
  ["responseHeaders"],
);

on(
  chrome.webRequest.onErrorOccurred,
  (details) => {
    // The page or the user stopped it, for example by going to another page.
    if (details.error === "net::ERR_ABORTED" || !isOfPage(details)) return;
    fail(details, details.error);
    if (details.tabId >= 0) save(details.tabId);
  },
  PAGES,
);

// A service worker or the memory of the browser can give the page without a request.
chrome.runtime.onMessage.addListener(({ pageStart, pageRequests, origin }, { tab, frameId, url }, answer) => {
  if (pageStart !== undefined && tab && frameId === 0) {
    ready.then(() => {
      const log = logs.get(tab.id);
      if (!log || log.start < pageStart - NEW_MS) open(tab.id, pageStart, url).isReady = true;
      save(tab.id);
    });
  }
  if (pageRequests === undefined) return;
  ready.then(() => {
    const log = logs.get(pageRequests);
    if (!log) return answer(null);
    const others = workerFailures.filter(({ initiator, time }) => initiator === origin && time >= log.start);
    const failures = [...log.failures, ...others].sort((a, b) => b.time - a.time);
    answer({ ...log, failed: log.failed + others.length, failures });
  });
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  logs.delete(tabId);
  chrome.storage.session.remove(keyOf(tabId));
});
