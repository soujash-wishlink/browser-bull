// Video downloads. The helper program on the computer runs yt-dlp.
import { shortError } from "./errors.js";
import { formatSize } from "./size.js";
import { createTask, isPopupOpen } from "./tasks.js";

const HELPER = "com.browserbull.helper";
const NOTICE = "video"; // One notification, so a new one replaces the old one.
const LONG_MS = 15_000; // A shorter download needs no notification.
let helper = null; // The port of the helper while it downloads.
let pick = null; // Answers the helper with a size, while it waits for one.

const task = createTask("video", { start, choose, cancel, show });

function start({ url }) {
  if (helper) return;
  const port = chrome.runtime.connectNative(HELPER);
  helper = port;
  let result = {};
  let savingSince = null;
  let onlySound = false;
  let size = ""; // For example " 84 MB".
  chrome.notifications.clear(NOTICE);
  task.set({ running: true, url, text: "Looking for the video…" });
  port.onMessage.addListener(({ choices, percent, part, file, id, error }) => {
    if (helper !== port) return;
    if (error) {
      console.log("Video download failed:", error);
      result.text = shortError(error);
    } else if (choices) {
      pick = (choice) => {
        onlySound = choices[choice].sound;
        savingSince = Date.now();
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
    if (/not found|forbidden/i.test(message)) result.text = "Install the helper first";
    const end = { running: false, url, text: "Download failed", ...result };
    task.set(end);
    const isLong = savingSince !== null && Date.now() - savingSince >= LONG_MS;
    if (isLong && !isPopupOpen()) notify(end);
  });
  port.postMessage({ url, choose: true });
}

// A download can take minutes, and the popup is closed then.
function notify({ file, text }) {
  chrome.notifications.create(NOTICE, {
    type: "basic",
    iconUrl: "icons/icon-128.png",
    title: file ? "Saved to Downloads" : "The video was not saved",
    message: file ?? text,
  });
}

chrome.notifications.onClicked.addListener(async (id) => {
  if (id !== NOTICE) return;
  chrome.notifications.clear(NOTICE);
  await task.restored;
  show();
});

// The user picked one of the sizes.
function choose(tab, { choice }) {
  if (task.state?.choices?.[choice]) pick?.(choice);
}

function cancel() {
  const port = helper;
  helper = pick = null;
  port?.disconnect(); // The helper stops yt-dlp when this closes.
  task.set({ running: false, url: null }); // The popup starts fresh.
}

// Shows the saved video in Finder.
function show() {
  if (!task.state?.id) return;
  chrome.notifications.clear(NOTICE);
  const port = chrome.runtime.connectNative(HELPER);
  port.onMessage.addListener(({ error }) => task.set({ running: false, text: shortError(error) }));
  port.onDisconnect.addListener(() => void chrome.runtime.lastError);
  port.postMessage({ show: task.state.id });
  // Then the button is Save again, for example to save the sound too.
  task.set({ running: false, url: null });
}
