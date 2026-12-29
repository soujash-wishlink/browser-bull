// Video downloads. The helper program on the computer runs yt-dlp.
import { shortError } from "./errors.js";
import { showNotice } from "./notice.js";
import { videoTitle } from "./page-video.js";
import { collect, openPlayer } from "./parts.js";
import { SPEEDS, findRecordable, record } from "./record.js";
import { formatSize } from "./size.js";
import { getStreams } from "./streams.js";
import { createTask } from "./tasks.js";

const HELPER = "com.browserbull.helper";
const PROTECTED = "This video is protected";
const CAN_RECORD = { text: "Can record it instead", other: "record" };
const NO_HELPER = "Install the helper first";
// Recording does not help with these, or it is not allowed.
const NO_RECORDING = [
  NO_HELPER,
  "Install the helper again",
  "Nothing saved",
  "Your disk is full",
  PROTECTED,
  "This video has no sound",
];
let helper = null; // The port of the helper while it downloads.
let pick = null; // Answers the helper with a size, while it waits for one.

let stopPage = null; // Stops the recording in the page.

const task = createTask("video", {
  start,
  choose,
  cancel,
  show,
  collect: collectParts,
  record: startRecording,
});

function start(tab) {
  if (!helper) download(tab, { url: tab.url, choose: true }, true);
}

// Saves the video with yt-dlp. If it can't use the page, it uses the video lists that
// the page loaded.
function download(tab, message, isPage) {
  const { url } = tab;
  const port = chrome.runtime.connectNative(HELPER);
  helper = port;
  let result = {};
  let onlySound = false;
  let size = ""; // For example " 84 MB".
  task.set({ running: true, url, text: "Looking for the video…" });
  port.onMessage.addListener(({ choices, seconds, percent, part, file, id, error }) => {
    if (helper !== port) return;
    if (error) {
      console.log("Video download failed:", error);
      result.text = shortError(error);
    } else if (choices) {
      pick = (choice, range) => {
        onlySound = choices[choice].sound;
        pick = null;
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
    } else if (file) result = { file, id, text: "Saved to Downloads" };
    else {
      const text = part === "sound" && !onlySound ? "Saving sound" : `Saving${size}`;
      task.set({ running: true, url, percent, text: `${text}: ${Math.floor(percent)}%` });
    }
  });
  port.onDisconnect.addListener(async () => {
    const problem = chrome.runtime.lastError?.message ?? "";
    if (helper !== port) return; // The user cancelled it.
    if (/not found|forbidden/i.test(problem)) result.text = NO_HELPER;
    const streams = isPage && !result.file && !NO_RECORDING.includes(result.text);
    const list = streams ? await getStreams(tab.id) : [];
    const found = list.length > 0 ? await findRecordable(tab.id) : null;
    if (helper !== port) return;
    helper = pick = null;
    if (list.length > 0 && !found?.isProtected) {
      const title = videoTitle(tab.title).slice(0, 300);
      return download(tab, { streams: list, title, choose: true }, false);
    }
    task.set({ running: false, url, text: "Download failed", ...result });
    if (!result.file) offerRecording(tab, result.text);
  });
  port.postMessage(message);
}

// If the page plays the video, the button can get it in another way.
async function offerRecording({ id, url }, reason) {
  if (NO_RECORDING.includes(reason)) return;
  const found = await findRecordable(id);
  if (!found || helper || task.state?.url !== url) return;
  if (found.isProtected) return task.set({ running: false, url, text: PROTECTED });
  if (found.hasParts) task.set({ running: false, url, text: "Can get it from the player", other: "collect" });
  else task.set({ running: false, url, ...CAN_RECORD });
}

// Opens the helper for a video that comes from the page.
function openHelper(tab) {
  const { url } = tab;
  const port = chrome.runtime.connectNative(HELPER);
  helper = port;
  const isMine = () => helper === port;
  const say = (state) => {
    if (isMine()) task.set({ running: true, url, ...state });
  };
  const end = (state) => {
    if (!isMine()) return;
    helper = pick = null;
    stopPage?.();
    stopPage = null;
    port.disconnect();
    task.set({ running: false, url, ...state });
    showNotice(tab.id, state.text); // The popup is often closed by now.
  };
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    end({ text: "Update the helper" }); // An old helper does not know the message.
  });
  return { port, isMine, say, end };
}

// Gets the parts of the video that the player of the page loads.
async function collectParts(tab) {
  if (helper) return;
  const { port, isMine, say, end } = openHelper(tab);
  say({ text: "Loading the page again…" });
  port.onMessage.addListener(({ file, id, error }) => {
    if (!error) return end({ file, id, text: "Saved to Downloads" });
    console.log("Joining the parts failed:", error);
    const text = shortError(error);
    end(NO_RECORDING.includes(text) ? { text } : CAN_RECORD);
  });
  try {
    const found = await openPlayer(tab.id, isMine, () => say({ text: "Press play on the video" }));
    if (!isMine()) return;
    if (!found) return end({ text: "The video did not start" });
    if (found.state === "protected") return end({ text: PROTECTED });
    if (found.state !== "ready") return end(CAN_RECORD);
    const name = videoTitle(tab.title).slice(0, 300);
    const stop = await collect(tab, found.frameId, name, port, (message) => {
      if (message.error) end({ text: message.error });
      else if (message.failed) end(CAN_RECORD);
      else if (message.finishing) say({ percent: 100, text: "Finishing…" });
      else say({ percent: message.percent, text: `Saving: ${Math.floor(message.percent)}%` });
    });
    if (!isMine()) return stop(); // Cancelled in the meantime.
    stopPage = stop;
  } catch (error) {
    console.log("Getting the parts failed:", error);
    end(CAN_RECORD);
  }
}

async function startRecording(tab) {
  if (helper) return;
  const { port, isMine, say, end } = openHelper(tab);
  say({ text: "Starting…" });
  port.onMessage.addListener(({ file, id, error }) => {
    if (error) console.log("Recording failed:", error);
    end(error ? { text: shortError(error) } : { file, id, text: "Saved to Downloads" });
  });
  try {
    // The page can have changed since the offer.
    const found = await findRecordable(tab.id);
    if (!isMine()) return;
    if (!found) return end({ text: "No video on this page" });
    if (found.isProtected) return end({ text: PROTECTED });
    const choices = SPEEDS.map((speed) => ({ speed, seconds: found.seconds / speed }));
    const choice = await new Promise((resolve) => {
      pick = resolve;
      say({ choices, text: "2x is best, faster is rougher" });
    });
    if (!isMine()) return;
    pick = null;
    say({ text: "Starting…" });
    let isFinishing = false;
    const from = { ...found, speed: choices[choice].speed };
    const stop = await record(tab, from, port, ({ percent, waiting, finishing, error }) => {
      if (isFinishing) return;
      if (error) return end({ text: error });
      isFinishing = finishing === true;
      if (finishing) say({ percent: 100, text: "Finishing…" });
      else if (waiting) say({ text: "Paused, open its tab again" });
      else if (percent !== undefined) say({ percent, text: `Recording: ${Math.floor(percent)}%` });
    });
    if (!isMine()) return stop(); // Cancelled in the meantime.
    stopPage = stop;
    showNotice(tab.id, "Recording. Keep this tab in front.");
  } catch (error) {
    console.log("Recording failed:", error);
    end({ text: "Reload the page and retry" });
  }
}

// The user picked one of the sizes or speeds.
function choose(tab, { choice, part }) {
  if (task.state?.choices?.[choice]) pick?.(choice, part);
}

function cancel() {
  const port = helper;
  helper = pick = null;
  stopPage?.();
  stopPage = null;
  port?.disconnect(); // The helper stops its work when this closes.
  task.set({ running: false, url: null }); // The popup starts fresh.
}

// Shows the saved video in Finder.
function show() {
  if (!task.state?.id) return;
  const port = chrome.runtime.connectNative(HELPER);
  port.onMessage.addListener(({ error }) => task.set({ running: false, text: shortError(error) }));
  port.onDisconnect.addListener(() => void chrome.runtime.lastError);
  port.postMessage({ show: task.state.id });
  // Then the button is Save again, for example to save the sound too.
  task.set({ running: false, url: null });
}
