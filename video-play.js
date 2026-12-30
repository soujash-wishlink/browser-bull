// Runs in every page: tells the tab list if the page has a video and if it plays, and plays,
// pauses or changes it for the buttons in the list. See search-videos.js.
(() => {
  globalThis.browserBullVideoPlay?.stop(); // Left by an older version.

  const WAIT_MS = 200; // Sites change a few things at once when a video starts or ends.
  const EVENTS = ["playing", "pause", "ended", "loadedmetadata", "emptied", "volumechange"];
  const controller = new AbortController();
  const { signal } = controller;
  // The page says what it can do for "next" and "previous". See media-hook.js.
  const MEDIA = "enhanced-browser-media";
  // The buttons of YouTube and its Shorts, for a page that is older than the hook.
  const BUTTONS = {
    nexttrack: ".ytp-next-button, #navigation-button-down button",
    previoustrack: ".ytp-prev-button, #navigation-button-up button",
  };
  let told = "none"; // What the list knows: "playing", "paused" or "none", and " next".
  let steps = 0; // How often the list went to the next video in this page.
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

  function askPage() {
    let answer = "";
    const listen = ({ detail }) => (answer = String(detail));
    document.addEventListener(`${MEDIA}-answer`, listen);
    document.dispatchEvent(new CustomEvent(`${MEDIA}-ask`));
    document.removeEventListener(`${MEDIA}-answer`, listen);
    return answer.split(" ");
  }

  const findButton = (action) =>
    /(^|\.)youtube\.com$/.test(location.hostname) &&
    [...document.querySelectorAll(BUTTONS[action])].find(
      (button) => button.getClientRects().length > 0 && !button.disabled && button.ariaDisabled !== "true",
    );
  const canDo = (action) => askPage().includes(action) || Boolean(findButton(action));

  function go(action) {
    if (askPage().includes(action)) document.dispatchEvent(new CustomEvent(`${MEDIA}-do`, { detail: action }));
    else findButton(action)?.click();
  }

  function tell(isAsked) {
    const video = findVideo();
    if (video) watch(video.getRootNode()); // The events of a web component stay inside of it.
    const state = video ? (video.paused ? "paused" : "playing") : "none";
    const hasNext = Boolean(video) && canDo("nexttrack");
    const now = hasNext ? `${state} next` : state;
    if (now === told && !(isAsked && video)) return;
    told = now;
    chrome.runtime.sendMessage({ videoState: state, hasNext }).catch(() => {});
  }

  function tellSoon() {
    if (!chrome.runtime?.id) return stop(); // The extension was updated or removed.
    clearTimeout(timer);
    timer = setTimeout(tell, WAIT_MS);
  }
  const onEvent = ({ target }) => target instanceof HTMLVideoElement && tellSoon();

  function watch(root) {
    for (const type of EVENTS) root.addEventListener(type, onEvent, { capture: true, signal });
  }

  // Without a video before this one, it goes back to where "next" came from, or to the start.
  function goBack(video) {
    if (canDo("previoustrack")) go("previoustrack");
    else if (steps > 0) {
      steps--;
      history.back();
    } else video.currentTime = 0;
  }

  async function obey(order) {
    const video = findVideo();
    if (!video) return;
    if (order === "next") {
      if (!canDo("previoustrack")) steps++;
      go("nexttrack");
    } else if (order === "previous") goBack(video);
    // Chrome can refuse to play a page with sound that the user did not click yet.
    else if (order === "play") await video.play().catch(() => {});
    else video.pause();
    tell(true);
  }

  watch(document);
  document.addEventListener(`${MEDIA}-changed`, tellSoon, { signal });
  chrome.runtime.onMessage.addListener(({ askVideo, videoOrder }) => {
    if (signal.aborted) return;
    if (askVideo) tell(true);
    if (videoOrder) obey(videoOrder);
  });
  globalThis.browserBullVideoPlay = { stop };
})();
