// Video downloads. The helper program on the computer runs yt-dlp.
import { shortError } from "./errors.js";
import { formatSize, isSmall } from "./size.js";
import { createTask } from "./tasks.js";

const HELPER = "com.browserbull.helper";
let helper = null; // The port of the helper while it downloads.
let pick = null; // Answers the helper with a size, while it waits for one.

const task = createTask("video", { start, choose, cancel, show });

function start({ url }, { sound = false }) {
  if (helper) return;
  const port = chrome.runtime.connectNative(HELPER);
  helper = port;
  let result = {};
  let onlySound = sound;
  let size = ""; // For example " 84 MB".
  task.set({ running: true, url, text: sound ? "Looking for the sound…" : "Looking for the video…" });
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
      if (isSmall(choices[0])) pick(0);
      else task.set({ running: true, url, choices, text: "Choose a size" });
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
    task.set({ running: false, url, text: "Download failed", ...result });
  });
  port.postMessage({ url, choose: true, sound });
}

// The user picked one of the sizes.
function choose(tab, { choice }) {
  if (task.state?.choices?.[choice]) pick?.(choice);
}

function cancel() {
  const port = helper;
  helper = pick = null;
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
