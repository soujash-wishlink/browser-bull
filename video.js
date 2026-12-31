// Video downloads. The helper program on the computer runs yt-dlp.
import { OUTDATED, shortError } from "./errors.js";
import { videoTitle } from "./page-video.js";
import { collect, openPlayer } from "./parts.js";
import { findRecordable } from "./record.js";
import { DOWNLOAD, PLAYER, PROTECTED, UPDATE, createSaver, findConflict } from "./saver.js";
import { showNotice } from "./notice.js";
import { findForKey, formatKind, formatSize } from "./size.js";
import { getStreams } from "./streams.js";
import { canUpdate, update } from "./update.js";

const FAILED = { text: "Try Record video below" };
const NO_HELPER = "Install the helper first";
// Another way does not help with these, or it is not allowed.
const FINAL = [
  NO_HELPER,
  "Install the helper again",
  "Nothing saved",
  "Your disk is full",
  PROTECTED,
  "This video has no sound",
];
const saverOf = createSaver("video", { start, collect: collectParts, update: updateDownloader });

function start(tab) {
  const saver = saverOf(tab.id);
  if (saver.port) return;
  const text = findConflict(DOWNLOAD, saver);
  if (text) return saver.task.set({ running: false, url: tab.url, text });
  download(tab, { url: tab.url, choose: true });
}

// Option+D: saves the video in up to 1080p, without a question. The messages are on the
// page, because the panel can be closed. While it saves, the key only tells how far it is.
async function startFromKey(tab) {
  if (!/^https?:/.test(tab.url)) return showNotice(tab.id, "No video on this page");
  const saver = saverOf(tab.id);
  const { state } = saver.task;
  if (saver.pick && state.url === tab.url) return pickForKey(saver, tab, state.choices); // The panel asked already.
  if (saver.pick) saver.cancel(); // These are the sizes of another page.
  else if (saver.port) {
    const percent = typeof state.percent === "number" ? ` · ${Math.floor(state.percent)}%` : "";
    return showNotice(tab.id, `${state.text}${percent}`);
  }
  const text = findConflict(DOWNLOAD, saver);
  if (text) return showNotice(tab.id, text);
  showNotice(tab.id, "Looking for the video…");
  download(tab, { url: tab.url, choose: true }, null, true);
}

function pickForKey(saver, tab, choices) {
  const choice = findForKey(choices);
  const { size, side } = choices[choice];
  const more = choices.some((other) => other.side > side) ? ". Larger sizes are in the tools" : "";
  showNotice(tab.id, `Saving ${formatKind(choices[choice])}${size ? `, ${formatSize(choices[choice])}` : ""}${more}`);
  saver.isTold = true;
  saver.pick(choice);
}

// Tells the end on the page of the video, and on the page in front if that is another one.
async function tellEnd(tab, { text, other }) {
  const more = { collect: "open the tools and click Get", update: "open the tools and click Update" }[other];
  const line = more ? `${text}: ${more}` : text === FAILED.text ? "Can't download it. Try Record video in the tools" : text;
  showNotice(tab.id, line);
  const [front] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (front && front.id !== tab.id) showNotice(front.id, `${videoTitle(tab.title)}: ${line}`);
}

// Saves the video with yt-dlp. If it can't use the page, it uses the video lists that
// the page loaded. The problem is the text of the first try, if this is the second. With isFromKey, it asks nothing.
function download(tab, message, problem = null, isFromKey = false) {
  const { url } = tab;
  const saver = saverOf(tab.id);
  const { task } = saver;
  const port = saver.connect(DOWNLOAD);
  let result = {};
  let onlySound = false;
  let size = ""; // For example " 84 MB".
  saver.isTold = isFromKey; // The end shows on the page.
  task.set({ running: true, url, text: "Looking for the video…" });
  port.onMessage.addListener(({ choices, seconds, percent, part, file, id, error }) => {
    if (saver.port !== port) return;
    if (error) {
      console.log("Video download failed:", error);
      result.text = shortError(error);
    } else if (choices) {
      saver.pick = (choice, range) => {
        onlySound = choices[choice].sound;
        saver.pick = null;
        if (range) {
          const { start, end } = range;
          task.set({ running: true, url, percent: null, text: "Saving the part…" });
          return port.postMessage({ choice, start, end });
        }
        size = choices[choice].size ? ` ${formatSize(choices[choice])}` : "";
        task.set({ running: true, url, text: "Starting…" });
        port.postMessage({ choice });
      };
      task.set({ running: true, url, choices, seconds, text: "Choose what to save" });
      if (isFromKey) pickForKey(saver, tab, choices);
    } else if (file) result = { file, id, text: "Saved to Downloads" };
    else {
      const text = part === "sound" && !onlySound ? "Saving sound" : `Saving${size}`;
      task.set({ running: true, url, percent, text });
    }
  });
  port.onDisconnect.addListener(async () => {
    const reason = chrome.runtime.lastError?.message ?? "";
    if (saver.port !== port) return; // The user cancelled it.
    if (/not found|forbidden/i.test(reason)) result.text = NO_HELPER;
    const streams = !problem && !result.file && !FINAL.includes(result.text);
    const list = streams ? await getStreams(tab.id) : [];
    const found = list.length > 0 ? await findRecordable(tab.id) : null;
    if (saver.port !== port) return;
    saver.port = saver.pick = null;
    if (list.length > 0 && !found?.isProtected) {
      const title = videoTitle(tab.title).slice(0, 300);
      return download(tab, { streams: list, title, choose: true }, result.text ?? "Failed", isFromKey);
    }
    const { isTold } = saver;
    task.set({ running: false, url, text: "Download failed", ...result });
    if (!result.file && !FINAL.includes(result.text)) {
      const isOld = [problem, result.text].includes(OUTDATED) && (await offerUpdate(tab));
      if (!isOld) await offerParts(tab);
    }
    if (isTold && !task.state.running && task.state.url === url) tellEnd(tab, task.state);
  });
  port.postMessage(message);
}

// Returns true if an update can help, and shows the button for it.
async function offerUpdate({ id, url }) {
  const saver = saverOf(id);
  const port = saver.connect(DOWNLOAD);
  const isUseful = await canUpdate(port);
  if (saver.port !== port) return true; // The user did something else.
  saver.port = null;
  port.disconnect();
  const state = isUseful ? { text: OUTDATED, other: "update" } : { text: "Can't get this video" };
  saver.task.set({ running: false, url, ...state });
  return isUseful;
}

function updateDownloader(tab) {
  const saver = saverOf(tab.id);
  if (saver.port) return;
  const text = findConflict(UPDATE, saver);
  if (text) return saver.task.set({ running: false, url: tab.url, text, other: "update" });
  update(saver.open(tab, UPDATE));
}

// If the page plays the video, the button can get it in another way.
async function offerParts({ id, url }) {
  const saver = saverOf(id);
  const { task } = saver;
  const found = await findRecordable(id);
  if (!found || saver.port || task.state?.url !== url) return;
  if (found.isProtected) return task.set({ running: false, url, text: PROTECTED });
  const text = "Can get it from the player";
  task.set({ running: false, url, ...(found.hasParts ? { text, other: "collect" } : FAILED) });
}

// Gets the parts of the video that the player of the page loads.
async function collectParts(tab) {
  const saver = saverOf(tab.id);
  if (saver.port) return;
  const text = findConflict(PLAYER, saver);
  if (text) return saver.task.set({ running: false, url: tab.url, text, other: "collect" });
  const { port, isMine, say, end } = saver.open(tab, PLAYER);
  say({ text: "Loading the page again…" });
  port.onMessage.addListener(({ file, id, error }) => {
    if (!error) return end({ file, id, text: "Saved to Downloads" });
    console.log("Joining the parts failed:", error);
    const text = shortError(error);
    end(FINAL.includes(text) ? { text } : FAILED);
  });
  try {
    const found = await openPlayer(tab.id, isMine, () => say({ text: "Press play on the video" }));
    if (!isMine()) return;
    if (!found) return end({ text: "The video did not start" });
    if (found.state === "protected") return end({ text: PROTECTED });
    if (found.state !== "ready") return end(FAILED);
    const name = videoTitle(tab.title).slice(0, 300);
    const stop = await collect(tab, found.frameId, name, port, (message) => {
      if (message.error) end({ text: message.error });
      else if (message.failed) end(FAILED);
      else if (message.finishing) say({ percent: null, text: "Finishing…" });
      else say({ percent: message.percent, text: "Saving" });
    });
    if (!isMine()) return stop(); // Cancelled in the meantime.
    saver.stopPage = stop;
  } catch (error) {
    console.log("Getting the parts failed:", error);
    end(FAILED);
  }
}

chrome.runtime.onMessage.addListener(({ pageKey }, { tab }) => {
  if (pageKey !== "download") return;
  // The key can come from the panel. Then the tab in front counts.
  if (tab) startFromKey(tab);
  else chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(([front]) => front && startFromKey(front));
});
