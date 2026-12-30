// Records a video that yt-dlp can't download. record-page.js plays it fast in the
// tab, and the helper program joins the picture and the sound to one file.
import { videoTitle } from "./page-video.js";
import { rangeName } from "./time.js";

const FILES = ["videos.js", "mkv.js", "record-page.js"];
// Chrome does not play faster than 16x.
export const SPEEDS = [2, 4, 8, 16];

// Finds the frame of the tab with the largest video.
export async function findRecordable(tabId) {
  const target = { tabId, allFrames: true };
  try {
    await chrome.scripting.executeScript({ target, files: FILES });
    const func = () => globalThis.browserBullRecord.look();
    const frames = await chrome.scripting.executeScript({ target, func });
    const [best] = frames
      .filter(({ result }) => result)
      .sort((a, b) => b.result.area - a.result.area);
    return best ? { frameId: best.frameId, ...best.result } : null;
  } catch {
    return null; // Chrome's own page, or the tab is closed.
  }
}

// Sends the video of the tab to the port of the helper. Returns the function that
// stops it.
export async function record({ id: tabId, title }, { frameId, speed, part }, helper, report) {
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    func: (value) => globalThis.browserBullRecord.listen(value),
    args: [{ speed, range: part ?? { start: 0, end: null } }],
  });
  const page = chrome.tabs.connect(tabId, { frameId });
  helper.postMessage({ record: videoTitle(title).slice(0, 100) + rangeName(part) });
  page.onMessage.addListener((message) => {
    if (message.percent !== undefined || message.waiting !== undefined) return report(message);
    if (message.error) return report(message);
    helper.postMessage(message);
    if (message.finish) report({ finishing: true });
  });
  page.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    report({ error: "The page was closed" });
  });
  return () => page.disconnect();
}
