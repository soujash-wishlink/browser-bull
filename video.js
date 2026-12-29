// Video downloads. The helper program on the computer runs yt-dlp.
import { shortError } from "./errors.js";
import { showNotice } from "./notice.js";
import { SPEEDS, findRecordable, record } from "./record.js";
import { formatSize } from "./size.js";
import { createTask } from "./tasks.js";

const HELPER = "com.browserbull.helper";
const NO_HELPER = "Install the helper first";
// Recording does not help with these, or it is not allowed.
const NO_RECORDING = [
  NO_HELPER,
  "Install the helper again",
  "Nothing saved",
  "Your disk is full",
  "This video is protected",
  "This video has no sound",
];
let helper = null; // The port of the helper while it downloads.
let pick = null; // Answers the helper with a size, while it waits for one.

let stopPage = null; // Stops the recording in the page.

const task = createTask("video", { start, choose, cancel, show, record: startRecording });

function start(tab) {
  const { url } = tab;
  if (helper) return;
  const port = chrome.runtime.connectNative(HELPER);
  helper = port;
  let result = {};
  let onlySound = false;
  let size = ""; // For example " 84 MB".
  task.set({ running: true, url, text: "Looking for the video…" });
  port.onMessage.addListener(({ choices, percent, part, file, id, error }) => {
    if (helper !== port) return;
    if (error) {
      console.log("Video download failed:", error);
      result.text = shortError(error);
    } else if (choices) {
      pick = (choice) => {
        onlySound = choices[choice].sound;
        pick = null;
        size = choices[choice].size ? ` ${formatSize(choices[choice])}` : "";
        task.set({ running: true, url, text: "Starting…" });
        port.postMessage({ choice });
      };
      task.set({ running: true, url, choices, text: "Choose what to save" });
    } else if (file) result = { file, id, text: "Saved to Downloads" };
    else {
      const text = part === "sound" && !onlySound ? "Saving sound" : `Saving${size}`;
      task.set({ running: true, url, percent, text: `${text}: ${Math.floor(percent)}%` });
    }
  });
  port.onDisconnect.addListener(() => {
    const message = chrome.runtime.lastError?.message ?? "";
    if (helper !== port) return; // The user cancelled it.
    helper = pick = null;
    if (/not found|forbidden/i.test(message)) result.text = NO_HELPER;
    task.set({ running: false, url, text: "Download failed", ...result });
    if (!result.file) offerRecording(tab, result.text);
  });
  port.postMessage({ url, choose: true });
}

// If the page plays the video, the button can record it instead.
async function offerRecording({ id, url }, reason) {
  if (NO_RECORDING.includes(reason)) return;
  const recordable = await findRecordable(id);
  if (!recordable || helper || task.state?.url !== url) return;
  if (recordable.isProtected) {
    return task.set({ running: false, url, text: "This video is protected" });
  }
  const text = "Can record it instead";
  task.set({ running: false, url, text, recordable: true });
}

async function startRecording(tab) {
  if (helper) return;
  const { url } = tab;
  const port = chrome.runtime.connectNative(HELPER);
  helper = port;
  const isMine = () => helper === port;
  const end = (state) => {
    if (!isMine()) return;
    helper = pick = null;
    stopPage?.();
    stopPage = null;
    port.disconnect();
    task.set({ running: false, url, ...state });
    showNotice(tab.id, state.text); // The popup is often closed by now.
  };
  let isFinishing = false;
  task.set({ running: true, url, text: "Starting…" });
  port.onMessage.addListener(({ file, id, error }) => {
    if (error) console.log("Recording failed:", error);
    end(error ? { text: shortError(error) } : { file, id, text: "Saved to Downloads" });
  });
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    end({ text: "Recording failed" });
  });
  try {
    // The page can have changed since the offer.
    const recordable = await findRecordable(tab.id);
    if (!isMine()) return;
    if (!recordable) return end({ text: "No video on this page" });
    if (recordable.isProtected) return end({ text: "This video is protected" });
    const choices = SPEEDS.map((speed) => ({ speed, seconds: recordable.seconds / speed }));
    const choice = await new Promise((resolve) => {
      pick = resolve;
      task.set({ running: true, url, choices, text: "2x is best, faster is rougher" });
    });
    if (!isMine()) return;
    pick = null;
    const { speed } = choices[choice];
    task.set({ running: true, url, text: "Starting…" });
    const stop = await record(tab, { ...recordable, speed }, port, ({ percent, waiting, finishing, error }) => {
      if (!isMine() || isFinishing) return;
      if (error) return end({ text: error });
      isFinishing = finishing === true;
      if (finishing) task.set({ running: true, url, percent: 100, text: "Finishing…" });
      else if (waiting) task.set({ running: true, url, text: "Paused, open its tab again" });
      else if (percent !== undefined) {
        task.set({ running: true, url, percent, text: `Recording: ${Math.floor(percent)}%` });
      }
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
function choose(tab, { choice }) {
  if (task.state?.choices?.[choice]) pick?.(choice);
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
