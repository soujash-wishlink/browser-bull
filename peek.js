// The panel side of the preview: tells the video on the page what to show while the
// user moves the slider. See peek-page.js.
const END_PREVIEW_SECONDS = 3;
const BACK_MS = 500;

async function connect(tabId, seconds) {
  const target = { tabId, allFrames: true };
  await chrome.scripting.executeScript({ target, files: ["videos.js", "peek-page.js"] });
  const frames = await chrome.scripting.executeScript({
    target,
    func: (length) => globalThis.browserBullPeek?.look(length) ?? 0,
    args: [seconds],
  });
  const [best] = frames.sort((a, b) => b.result - a.result);
  if (!best?.result) return null;
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [best.frameId] },
    func: (length) => globalThis.browserBullPeek.listen(length),
    args: [seconds],
  });
  return chrome.tabs.connect(tabId, { frameId: best.frameId, name: "peek" });
}

export function createPeek(tabId) {
  let opening = null; // The promise of the port to the page, after the first move.
  let last = 0;

  async function send(action, value) {
    const turn = ++last;
    const port = await opening;
    // While it connects, only the newest place counts.
    if (port && turn === last) port.postMessage({ action, value });
  }

  return {
    move(time, seconds) {
      opening ??= connect(tabId, seconds)
        .then((port) => {
          port?.onDisconnect.addListener(() => (opening = null)); // The page is gone.
          return port;
        })
        .catch(() => null);
      send("move", time);
    },
    // The part from its start, or only its last seconds.
    play({ start, end }, isEnd) {
      send("play", { from: isEnd ? Math.max(start, end - END_PREVIEW_SECONDS) : start, to: end });
    },
    // The video goes back to where it was. Waits for it, because a recording can follow.
    async back() {
      if (!opening) return;
      last++;
      const port = await opening;
      opening = null;
      if (!port) return;
      const isBack = new Promise((resolve) => port.onMessage.addListener(resolve));
      port.postMessage({ action: "back" });
      await Promise.race([isBack, new Promise((resolve) => setTimeout(resolve, BACK_MS))]);
      port.disconnect();
    },
  };
}
