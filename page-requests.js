// Counts the requests of each page for the Internet row, and remembers the ones that
// failed. Only the browser knows why a request failed. It stays in the memory of Chrome.
const PAGES = { urls: ["http://*/*", "https://*/*"] };
const MOST = 20; // Failed requests that stay in the list.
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
function open(tabId, start, isWhole) {
  const log = { start, isWhole, main: null, bytes: 0, unsized: 0, failed: 0, failures: [] };
  logs.set(tabId, log);
  return log;
}
const logOf = (tabId) => logs.get(tabId) ?? open(tabId, 0, false);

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

const isShown = ({ documentLifecycle }) => documentLifecycle !== "prerender";
const on = (event, handle, ...options) =>
  event.addListener((details) => void ready.then(() => isShown(details) && handle(details)), ...options);

on(
  chrome.webRequest.onBeforeRequest,
  ({ tabId, timeStamp }) => tabId >= 0 && open(tabId, timeStamp, true),
  { ...PAGES, types: ["main_frame"] },
);

on(
  chrome.webRequest.onCompleted,
  (details) => {
    const { tabId, type, ip, statusCode, fromCache, method } = details;
    if (statusCode >= 400) fail(details, String(statusCode));
    if (tabId < 0) return;
    const log = logOf(tabId);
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
    if (details.error === "net::ERR_ABORTED") return;
    fail(details, details.error);
    if (details.tabId >= 0) save(details.tabId);
  },
  PAGES,
);

// A service worker or the memory of the browser can give the page without a request.
chrome.runtime.onMessage.addListener(({ pageStart, pageRequests, origin }, { tab, frameId }, answer) => {
  if (pageStart !== undefined && tab && frameId === 0) {
    ready.then(() => {
      const log = logs.get(tab.id);
      if (!log || log.start < pageStart - NEW_MS) open(tab.id, pageStart, true);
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
