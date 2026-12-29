// Updates yt-dlp, the program that downloads the videos. Sites change often, and an old
// yt-dlp then can't find their videos. This uses the internet only after a click.
import { shortError } from "./errors.js";

const NEW_DAYS = 3; // An update does not help with a version that is this new.
const CHECKED = "updateChecked"; // When it was the newest version.
const DAY_MS = 24 * 60 * 60 * 1000;

// Says if an update can help. This uses no internet.
export async function canUpdate(helper) {
  const { [CHECKED]: checked = 0 } = await chrome.storage.session.get(CHECKED);
  if (Date.now() - checked < DAY_MS) return false;
  const days = await new Promise((resolve) => {
    helper.onMessage.addListener((message) => resolve(message.days ?? null));
    helper.onDisconnect.addListener(() => resolve(void chrome.runtime.lastError));
    helper.postMessage({ age: true });
  });
  return typeof days === "number" && days > NEW_DAYS;
}

export function update({ port, say, end }) {
  say({ percent: null, text: "Updating the downloader…" });
  port.onMessage.addListener(({ updated, error }) => {
    if (error) {
      console.log("Update failed:", error);
      return end({ text: shortError(error) });
    }
    chrome.storage.session.set({ [CHECKED]: Date.now() });
    end({ text: updated ? "Updated, press Save again" : "Already the newest version" });
  });
  port.postMessage({ update: true });
}
