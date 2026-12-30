// Runs in the page: shows the part of the video that the user sets with the slider in
// the panel. When the panel closes, the video goes back to where it was.
(() => {
  const HOLD_MS = 250;
  const TICK_MS = 50;
  const END_SECONDS = 0.3; // At its end, a site can start the next video.
  const MAX_DIFFERENCE = 3; // Of the length, in seconds. An advertisement is shorter.

  function findVideo(seconds) {
    const area = ({ clientWidth, clientHeight }) => clientWidth * clientHeight;
    const [video] = [...document.querySelectorAll("video")]
      .filter((item) => area(item) > 0 && Math.abs(item.duration - seconds) < MAX_DIFFERENCE)
      .sort((a, b) => area(b) - area(a));
    return video && { video, area: area(video) };
  }

  function isLoaded({ buffered }, time) {
    for (let i = 0; i < buffered.length; i++) {
      if (buffered.start(i) <= time && time < buffered.end(i)) return true;
    }
    return false;
  }

  function peek(video, port) {
    let before = null; // Where the video was.
    let hold = null;
    let watch = null;
    const start = () => {
      stop();
      before ??= { source: video.currentSrc, time: video.currentTime, paused: video.paused };
    };
    const stop = () => {
      clearTimeout(hold);
      clearInterval(watch);
    };
    const play = () => video.play().catch(() => {}); // Chrome can want a click first.

    const actions = {
      // The user moves a handle. A place that is not loaded waits until the handle rests,
      // to save internet.
      move(time) {
        start();
        video.pause();
        const go = () => (video.currentTime = time);
        if (isLoaded(video, time)) go();
        else hold = setTimeout(go, HOLD_MS);
      },
      play({ from, to }) {
        start();
        const end = Math.min(to, video.duration - END_SECONDS);
        video.currentTime = Math.min(from, end);
        play();
        watch = setInterval(() => {
          if (video.currentTime < end) return;
          stop();
          video.pause();
        }, TICK_MS);
      },
      back() {
        stop();
        if (!before) return;
        const { source } = before;
        if (source !== video.currentSrc) return void (before = null); // The next video.
        video.currentTime = before.time;
        if (before.paused) video.pause();
        else play();
        before = null;
      },
    };
    port.onMessage.addListener(({ action, value }) => {
      actions[action](value);
      if (action === "back") port.postMessage({ back: true });
    });
    port.onDisconnect.addListener(actions.back);
  }

  globalThis.browserBullPeek = {
    look: (seconds) => findVideo(seconds)?.area ?? 0,
    // The panel connects after this.
    listen(seconds) {
      chrome.runtime.onConnect.addListener(function onConnect(port) {
        if (port.name !== "peek") return;
        chrome.runtime.onConnect.removeListener(onConnect);
        const found = findVideo(seconds);
        if (found) peek(found.video, port);
      });
    },
  };
})();
