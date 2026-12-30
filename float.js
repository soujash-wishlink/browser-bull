// Runs in every page: Option+P puts the video in a small window that stays on top of
// other tabs and apps, or puts it back. It is not a Chrome shortcut, because Chrome
// allows an extension only four of them.
(() => {
  globalThis.browserBullFloat?.stop(); // Left by an older version.

  const controller = new AbortController();
  const { signal } = controller;
  const stop = () => controller.abort();
  const tell = (floatVideo) => chrome.runtime.sendMessage({ floatVideo });

  // The part of the video that is on the screen, in square pixels.
  function visibleArea(video) {
    const { left, right, top, bottom } = video.getBoundingClientRect();
    const width = Math.min(right, innerWidth) - Math.max(left, 0);
    const height = Math.min(bottom, innerHeight) - Math.max(top, 0);
    return width > 0 && height > 0 ? width * height : 0;
  }

  // A video that plays comes first, then the largest one.
  function findVideo() {
    const [best] = globalThis.browserBullVideos()
      .map((video) => ({ video, area: visibleArea(video) }))
      .filter(({ video, area }) => area > 0 && video.readyState > 0 && video.videoWidth > 0)
      .sort((a, b) => a.video.paused - b.video.paused || b.area - a.area);
    return best?.video;
  }

  const tellOn = () => tell("on");
  const tellOff = () => tell("off");
  function watch(root) {
    root.addEventListener("enterpictureinpicture", tellOn, { capture: true, signal });
    root.addEventListener("leavepictureinpicture", tellOff, { capture: true, signal });
  }

  async function float(video) {
    watch(video.getRootNode()); // The events of a web component stay inside of it.
    try {
      video.disablePictureInPicture = false; // Some sites turn it off.
      await video.requestPictureInPicture();
    } catch (error) {
      // Chrome wants the key or a click in the same frame as the video.
      tell(error.name === "NotAllowedError" ? "needsClick" : "failed");
    }
  }

  function isTyping(event) {
    const target = event.composedPath()[0];
    return target.isContentEditable || target.matches?.("input, textarea, select");
  }

  function onKey(event) {
    if (!chrome.runtime?.id) return stop(); // The extension was updated or removed.
    if (event.code !== "KeyP" || !event.altKey) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
    if (!event.isTrusted || isTyping(event)) return;
    const video = findVideo();
    if (document.pictureInPictureElement) document.exitPictureInPicture();
    else if (video) float(video);
    else return tell("elsewhere"); // In another frame, or it floats from another tab.
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  addEventListener("keydown", onKey, { capture: true, signal });
  watch(document);
  chrome.runtime.onMessage.addListener(({ floatVideo }) => {
    if (signal.aborted) return;
    if (floatVideo === "close" && document.pictureInPictureElement) document.exitPictureInPicture();
    if (floatVideo === "open") {
      const video = findVideo();
      if (video) float(video);
    }
  });
  globalThis.browserBullFloat = { stop };
})();
