// Remembers the video lists (HLS and DASH) and video files that a page loads. If
// yt-dlp can't find the video on a page, it can often use the list directly. Then it
// loads many parts at the same time.
import { pageOf } from "./page-video.js";

const KEY = "streams";
const PAGE_KEY = "streamPages";
const NEW_MS = 1000; // A site can load the next video just before it changes the address.
const PAGES = { urls: ["http://*/*", "https://*/*"] };
const LIST_ADDRESS = /\.(m3u8|mpd)($|[?#])/i;
const LIST_TYPE = /mpegurl|dash\+xml/i;
const HEADERS = ["referer", "origin", "user-agent", "cookie"];
const MAX_STREAMS = 4; // For one page: the main list comes first.
const MAX_BYTES = 6000; // For all headers of one stream.

const requests = new Map(); // Request id to { url, headers }.
// In the memory of Chrome only, because Chrome stops an idle worker.
let streams = null; // Tab id to a list of { url, headers, time }.
let pages = null; // Tab id to the page that it shows. See pageOf.
const restored = chrome.storage.session.get([KEY, PAGE_KEY]).then((saved) => {
  streams = saved[KEY] ?? {};
  pages = saved[PAGE_KEY] ?? {};
});

const save = () => chrome.storage.session.set({ [KEY]: streams, [PAGE_KEY]: pages });

async function forget(tabId) {
  await restored;
  if (!streams[tabId]) return;
  delete streams[tabId];
  save();
}

async function add(tabId, stream) {
  await restored;
  const list = (streams[tabId] ??= []);
  if (list.length >= MAX_STREAMS || list.some(({ url }) => url === stream.url)) return;
  list.push({ ...stream, time: Date.now() });
  save();
}

chrome.webRequest.onSendHeaders.addListener(
  ({ requestId, tabId, type, method, url, requestHeaders }) => {
    if (tabId < 0) return;
    if (type === "main_frame") return void forget(tabId);
    if (method !== "GET" || !/^(xmlhttprequest|media|other)$/.test(type)) return;
    const headers = {};
    for (const { name, value } of requestHeaders) {
      if (HEADERS.includes(name.toLowerCase())) headers[name.toLowerCase()] = value;
    }
    requests.set(requestId, { url, headers });
  },
  PAGES,
  ["requestHeaders", "extraHeaders"],
);

chrome.webRequest.onResponseStarted.addListener(
  ({ requestId, tabId, type, statusCode, responseHeaders }) => {
    const stream = requests.get(requestId);
    requests.delete(requestId);
    if (!stream || statusCode >= 300) return;
    const kind = responseHeaders.find(({ name }) => name.toLowerCase() === "content-type");
    const isList = LIST_ADDRESS.test(stream.url) || LIST_TYPE.test(kind?.value ?? "");
    if (!isList && type !== "media") return;
    if (JSON.stringify(stream).length > MAX_BYTES) return;
    add(tabId, stream);
  },
  PAGES,
  ["responseHeaders"],
);
chrome.webRequest.onErrorOccurred.addListener(({ requestId }) => requests.delete(requestId), PAGES);
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await restored;
  delete pages[tabId];
  delete streams[tabId];
  save();
});

// Some sites open the next video without loading a new page. Then the lists of the last
// video are wrong.
chrome.tabs.onUpdated.addListener(async (tabId, { url }) => {
  if (!url) return;
  const now = Date.now();
  await restored;
  const page = pageOf(url);
  if (pages[tabId] === page) return;
  pages[tabId] = page;
  if (streams[tabId]) streams[tabId] = streams[tabId].filter(({ time }) => now - time < NEW_MS);
  save();
});

export async function getStreams(tabId) {
  await restored;
  return (streams[tabId] ?? []).map(({ url, headers }) => ({ url, headers }));
}
