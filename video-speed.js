// Runs in every page: Option with > < or 0 changes the speed of the video. These
// are not Chrome shortcuts, because Chrome allows an extension only four of them.
(() => {
  globalThis.browserBullVideoSpeed?.stop(); // Left by an older version.

  const STEP = 0.25;
  const MIN = 0.25;
  const MAX = 3;
  const KEYS = { Period: STEP, Comma: -STEP, Digit0: 0 }; // 0 is the normal speed.
  const LOAD_MS = 1000;

  const controller = new AbortController();
  const { signal } = controller;
  const stop = () => controller.abort();
  let chosen = null; // The speed for all videos of this page, after the first key.
  let loadedAt = 0;
  let isActive = true; // Off while record-page.js sets the speed.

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
      .filter(({ area }) => area > 0)
      .sort((a, b) => a.video.paused - b.video.paused || b.area - a.area);
    return best?.video;
  }

  function change(step) {
    const video = findVideo();
    if (!video || !isActive) return false;
    watch(video.getRootNode()); // The events of a web component stay inside of it.
    chosen = step === 0 ? 1 : Math.min(MAX, Math.max(MIN, video.playbackRate + step));
    video.playbackRate = chosen;
    chrome.runtime.sendMessage({ videoSpeed: chosen });
    return true;
  }

  function isTyping(event) {
    const target = event.composedPath()[0];
    return target.isContentEditable || target.matches?.("input, textarea, select");
  }

  function onKey(event) {
    if (!chrome.runtime?.id) return stop(); // The extension was updated or removed.
    const step = KEYS[event.code];
    if (step === undefined || !event.altKey || event.ctrlKey || event.metaKey) return;
    if (!event.isTrusted || isTyping(event)) return;
    if (change(step)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    } else {
      // The video can be in another frame of the page.
      chrome.runtime.sendMessage({ videoStep: step });
    }
  }

  // Sites set the speed back when the next video starts.
  function keepSpeed({ target }) {
    if (!isActive || chosen === null || !(target instanceof HTMLVideoElement)) return;
    loadedAt = Date.now();
    if (target.playbackRate !== chosen) target.playbackRate = chosen;
  }

  // A speed that the user picks in the player of the site wins.
  function onRate({ target }) {
    if (!isActive || chosen === null || !(target instanceof HTMLVideoElement)) return;
    if (target.playbackRate === chosen) return;
    // The browser and the site set it back while the next video loads.
    const isLoading = target.readyState === 0 || Date.now() - loadedAt < LOAD_MS;
    if (isLoading) target.playbackRate = chosen;
    else chosen = target.playbackRate;
  }

  function watch(root) {
    for (const type of ["emptied", "loadeddata", "playing"]) {
      root.addEventListener(type, keepSpeed, { capture: true, signal });
    }
    root.addEventListener("ratechange", onRate, { capture: true, signal });
  }

  addEventListener("keydown", onKey, { capture: true, signal });
  watch(document);
  chrome.runtime.onMessage.addListener(({ videoStep }) => {
    if (videoStep !== undefined && !signal.aborted) change(videoStep);
  });
  globalThis.browserBullVideoSpeed = { stop, read: () => findVideo()?.playbackRate ?? null, setActive: (value) => (isActive = value) };
})();
