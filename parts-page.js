// Runs in the page: jumps through the video, so that the player loads all of it, and
// sends the parts from parts-hook.js to parts.js in the background worker.
(() => {
  if (globalThis.browserBullParts) return;

  const NAME = "browser-bull-parts";
  const TICK_MS = 50;
  const STUCK_MS = 15_000;
  const SETTLE_MS = 500;
  const END_SECONDS = 0.5; // The last part often ends a little before the video.
  const PIECE_BYTES = 6_000_000; // For one message to the helper.

  class Refused extends Error {} // Its message is for the user.

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let isEncrypted = false;
  let wasMuted = null; // Before look() started the video.
  document.addEventListener("encrypted", () => (isEncrypted = true), true);

  function findVideo() {
    const area = ({ clientWidth, clientHeight }) => clientWidth * clientHeight;
    const [video] = [...document.querySelectorAll("video")]
      .filter((item) => area(item) > 0)
      .sort((a, b) => area(b) - area(a));
    return video && { video, area: area(video) };
  }

  function toBase64(bytes) {
    let text = "";
    for (let i = 0; i < bytes.length; i += 32_768) {
      text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
    }
    return btoa(text);
  }

  // The end of the loaded part of the video at this time.
  function loadedEnd({ buffered }, time) {
    for (let i = 0; i < buffered.length; i++) {
      if (buffered.start(i) <= time + END_SECONDS && buffered.end(i) > time) return buffered.end(i);
    }
    return time;
  }

  async function collect(send, signal) {
    const { video } = findVideo() ?? {};
    if (!video) throw new Refused("No video on this page");
    let lastPart = Date.now();
    let problem = null;
    let emptied = null;
    const check = () => {
      if (signal.aborted) throw new Refused("Cancelled");
      if (video.mediaKeys || isEncrypted) throw new Refused("This video is protected");
      if (problem) throw problem;
    };
    const { port1: hook, port2 } = new MessageChannel();
    hook.onmessage = ({ data: { track, type, reset, offset, address, bytes, ...rest } }) => {
      if (rest.emptied) return emptied?.();
      if (type && !/^(video|audio)\/mp4/i.test(type)) problem ??= new Error(`Format: ${type}`);
      // An advertisement can have its own player on the same page.
      if (address && video.currentSrc.startsWith("blob:") && address !== video.currentSrc) return;
      if (reset) send({ reset: track });
      if (!bytes) return;
      lastPart = Date.now();
      const data = new Uint8Array(bytes);
      for (let i = 0; i < data.length; i += PIECE_BYTES) {
        send({ part: { track, offset, data: toBase64(data.subarray(i, i + PIECE_BYTES)) } });
      }
    };
    window.postMessage(NAME, "*", [port2]);

    const { duration } = video;
    const { loop, currentTime } = video;
    const muted = wasMuted ?? video.muted;
    video.muted = true;
    video.loop = false;
    try {
      // Players start with a low quality. Go to the middle until the quality is good,
      // and then load the start again.
      const width = video.videoWidth;
      video.currentTime = duration / 2;
      for (let i = 0; i < 40 && loadedEnd(video, duration / 2) < duration / 2 + 5; i++) {
        await sleep(100);
        check();
      }
      await sleep(SETTLE_MS);
      if (video.videoWidth > width) {
        const isEmpty = new Promise((resolve) => (emptied = resolve));
        hook.postMessage("empty");
        await Promise.race([isEmpty, sleep(5000)]);
      }
      video.currentTime = 0;

      let end = 0; // The video is loaded up to here.
      let moved = Date.now();
      while (end < duration - END_SECONDS) {
        check();
        const now = loadedEnd(video, end);
        if (now > end) {
          end = now;
          moved = Date.now();
          send({ percent: Math.min(99, (end / duration) * 100) });
        }
        // The player loads more when the time comes near the end of what it has.
        if (end - video.currentTime > 1 || video.currentTime > end) {
          video.currentTime = Math.max(0, end - END_SECONDS);
        }
        if (video.paused && !video.ended) video.play().catch(() => {});
        if (Date.now() - moved > STUCK_MS) throw new Error("The player stopped loading");
        await sleep(TICK_MS);
      }
      while (Date.now() - lastPart < SETTLE_MS) await sleep(TICK_MS);
      check();
      send({ finish: { seconds: duration } });
    } finally {
      hook.close();
      video.pause();
      Object.assign(video, { muted, loop, currentTime });
    }
  }

  globalThis.browserBullParts = {
    // Says if the video is ready, and tries to start it.
    look() {
      const { video, area } = findVideo() ?? {};
      if (!video) return null;
      if (video.mediaKeys || isEncrypted) return { area, state: "protected" };
      if (/^https?:/.test(video.currentSrc)) return { area, state: "other" };
      if (video.readyState > 0) {
        return { area, state: Number.isFinite(video.duration) ? "ready" : "other" };
      }
      if (video.paused && video.currentSrc) {
        wasMuted ??= video.muted;
        video.muted = true; // Chrome lets only a muted video start by itself.
        video.play().catch(() => {});
      }
      return { area, state: "waiting" };
    },

    // The worker connects after this.
    listen() {
      chrome.runtime.onConnect.addListener(function onConnect(port) {
        chrome.runtime.onConnect.removeListener(onConnect);
        const cancel = new AbortController();
        port.onDisconnect.addListener(() => cancel.abort());
        const send = (message) => {
          if (!cancel.signal.aborted) port.postMessage(message);
        };
        collect(send, cancel.signal).catch((error) => {
          console.log("Enhanced Browser could not get the parts:", error);
          send(error instanceof Refused ? { error: error.message } : { failed: true });
        });
      });
    },
  };
})();
