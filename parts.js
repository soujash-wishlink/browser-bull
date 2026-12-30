// Gets a video that yt-dlp can't download from the player of its page. The player
// loads the video in parts. parts-hook.js copies them, parts-page.js jumps through the
// video so that all of it loads, and the helper program joins the parts to one file.
const ID = "browser-bull-parts";
const WAIT_MS = 1000;
const WAIT_COUNT = 90; // In this time, the user can press play.

const removeHook = () => chrome.scripting.unregisterContentScripts({ ids: [ID] }).catch(() => {});
removeHook(); // Left if Chrome stopped the worker.

async function look(tabId) {
  const target = { tabId, allFrames: true };
  try {
    await chrome.scripting.executeScript({ target, files: ["videos.js", "parts-page.js"] });
    const func = () => globalThis.browserBullParts?.look();
    const frames = await chrome.scripting.executeScript({ target, func });
    return frames
      .filter(({ result }) => result)
      .sort((a, b) => b.result.area - a.result.area)
      .map(({ frameId, result }) => ({ frameId, ...result }))[0];
  } catch {
    return undefined; // The page is still loading.
  }
}

// Loads the page again with the hook, and waits for the video. Returns { frameId,
// state }, or undefined if no video started.
export async function openPlayer(tabId, isWanted, report) {
  await removeHook();
  await chrome.scripting.registerContentScripts([
    {
      id: ID,
      js: ["parts-hook.js"],
      matches: ["<all_urls>"],
      allFrames: true,
      runAt: "document_start",
      world: "MAIN",
      persistAcrossSessions: false,
    },
  ]);
  try {
    await chrome.tabs.reload(tabId);
    for (let i = 0; i < WAIT_COUNT && isWanted(); i++) {
      await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
      const found = await look(tabId);
      if (found && found.state !== "waiting") return found;
      if (i === 5) report({ pressPlay: true });
    }
  } finally {
    await removeHook();
  }
}

// Sends the parts to the port of the helper. Returns the function that stops it.
export async function collect({ id: tabId }, frameId, name, helper, report) {
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    func: () => globalThis.browserBullParts.listen(),
  });
  const page = chrome.tabs.connect(tabId, { frameId });
  helper.postMessage({ collect: name });
  page.onMessage.addListener((message) => {
    if (message.percent !== undefined || message.error || message.failed) return report(message);
    helper.postMessage(message);
    if (message.finish) report({ finishing: true });
  });
  page.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    report({ error: "The page was closed" });
  });
  return () => page.disconnect();
}
