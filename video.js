// Video downloads. The helper program on the computer runs yt-dlp.
import { shortError } from "./errors.js";
import { createTask } from "./tasks.js";

const HELPER = "com.browserbull.helper";
let helper = null; // The port of the helper while it downloads.

const task = createTask("video", { start, cancel, show });

function start({ url }) {
  if (helper) return;
  const port = chrome.runtime.connectNative(HELPER);
  helper = port;
  let result = {};
  task.set({ running: true, url, text: "Looking for the video…" });
  port.onMessage.addListener(({ percent, part, file, id, error }) => {
    if (helper !== port) return;
    if (error) {
      console.log("Video download failed:", error);
      result.text = shortError(error);
    } else if (file) result = { file, id, text: "Saved to Downloads" };
    else task.set({ running: true, url, percent, text: `Saving ${part}: ${Math.floor(percent)}%` });
  });
  port.onDisconnect.addListener(() => {
    const message = chrome.runtime.lastError?.message ?? "";
    if (helper !== port) return; // The user cancelled it.
    helper = null;
    if (/not found|forbidden/i.test(message)) result.text = "Install the helper first";
    task.set({ running: false, url, text: "Download failed", ...result });
  });
  port.postMessage({ url });
}

function cancel() {
  const port = helper;
  helper = null;
  port?.disconnect(); // The helper stops yt-dlp when this closes.
  task.set({ running: false, text: "Cancelled" });
}

// Shows the saved video in Finder.
function show() {
  if (!task.state?.id) return;
  const port = chrome.runtime.connectNative(HELPER);
  port.onMessage.addListener(({ error }) => task.set({ running: false, text: shortError(error) }));
  port.onDisconnect.addListener(() => void chrome.runtime.lastError);
  port.postMessage({ show: task.state.id });
}
