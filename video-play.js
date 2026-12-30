// Runs in every page: tells the tab list if the page has a video and if it plays, and plays
// or pauses it for the button in the list. See search-videos.js.
(() => {
  globalThis.browserBullVideoPlay?.stop(); // Left by an older version.

  const WAIT_MS = 200; // Sites change a few things at once when a video starts or ends.
  const EVENTS = ["playing", "pause", "ended", "loadedmetadata", "emptied", "volumechange"];
  const controller = new AbortController();
  const { signal } = controller;
  let told = null; // "playing", "paused", or null without a video.
  let timer = null;

  function stop() {
    controller.abort();
    clearTimeout(timer);
  }

  // Not a small one, not one that did not load yet, and not a silent clip that decorates the page.
  function isReal(video) {
    const { width, height } = video.getBoundingClientRect();
    return width >= 200 && height >= 100 && video.readyState > 0 && !(video.muted && video.loop);
  }

  // A video that plays comes first, then the largest one. It can be scrolled out of view.
  function findVideo() {
    const size = ({ clientWidth, clientHeight }) => clientWidth * clientHeight;
    return globalThis
      .browserBullVideos()
      .filter(isReal)
      .sort((a, b) => a.paused - b.paused || size(b) - size(a))[0];
  }

  function tell(isAsked) {
    const video = findVideo();
    if (video) watch(video.getRootNode()); // The events of a web component stay inside of it.
    const now = video ? (video.paused ? "paused" : "playing") : null;
    if (now === told && !(isAsked && now)) return;
    told = now;
    chrome.runtime.sendMessage({ videoState: now ?? "none" }).catch(() => {});
  }

  function onEvent({ target }) {
    if (!chrome.runtime?.id) return stop(); // The extension was updated or removed.
    if (!(target instanceof HTMLVideoElement)) return;
    clearTimeout(timer);
    timer = setTimeout(tell, WAIT_MS);
  }

  function watch(root) {
    for (const type of EVENTS) root.addEventListener(type, onEvent, { capture: true, signal });
  }

  async function change(willPlay) {
    const video = findVideo();
    if (!video) return;
    // Chrome can refuse to play a page with sound that the user did not click yet.
    if (willPlay) await video.play().catch(() => {});
    else video.pause();
    tell(true);
  }

  watch(document);
  chrome.runtime.onMessage.addListener(({ askVideo, playVideo }) => {
    if (signal.aborted) return;
    if (askVideo) tell(true);
    if (playVideo !== undefined) change(playVideo);
  });
  globalThis.browserBullVideoPlay = { stop };
})();
