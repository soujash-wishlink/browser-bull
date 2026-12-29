// Runs in the page: plays the video fast and sends its picture and sound to
// record.js in the background worker. The times of the pictures are the times in
// the video, so the picture has the normal speed again without more work.
(() => {
  // For 2x, it goes slower if a video or a computer does not give every picture. It
  // tries 2x again, because Chrome can lose pictures while it starts. The user picks a
  // higher speed to save time, so there it accepts lost pictures.
  const SMOOTH = [2, 2, 1.5, 1];
  // Only in this time it can start again, so that a long recording is never lost.
  const TRY_MS = { from: 2500, to: 8000 };
  const MAX_LOST = 0.03;
  const MAX_QUEUE = 20; // Pictures that wait for the encoder.
  const BITS_PER_PIXEL = 4; // For one second of video.
  const KEY_SECONDS = 4;
  const FULL_HD = 1920 * 1088;

  class Refused extends Error {} // Its message is for the user.

  function visibleArea(video) {
    const { left, right, top, bottom } = video.getBoundingClientRect();
    const width = Math.min(right, innerWidth) - Math.max(left, 0);
    const height = Math.min(bottom, innerHeight) - Math.max(top, 0);
    return width > 0 && height > 0 ? width * height : 0;
  }

  function findVideo() {
    const [best] = [...document.querySelectorAll("video")]
      .map((video) => ({ video, area: visibleArea(video) }))
      .filter(({ video, area }) => area > 0 && video.videoWidth > 0)
      .sort((a, b) => b.area - a.area);
    return best;
  }

  // In pieces, because a function takes only so many arguments.
  function toBase64(bytes) {
    let text = "";
    for (let i = 0; i < bytes.length; i += 32_768) {
      text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
    }
    return btoa(text);
  }

  const even = (value) => value - (value % 2); // H.264 needs this.
  const sizeOf = (video) => ({ width: even(video.videoWidth), height: even(video.videoHeight) });

  async function createEncoder({ width, height }, speed, send, onError) {
    const { header, frame } = globalThis.browserBullMkv;
    const config = {
      codec: width * height > FULL_HD ? "avc1.640033" : "avc1.64002a",
      width,
      height,
      bitrate: width * height * BITS_PER_PIXEL,
      framerate: 30 * speed,
      latencyMode: "realtime",
      avc: { format: "avc" },
    };
    const { supported } = await VideoEncoder.isConfigSupported(config);
    if (!supported) throw new Refused("Can't record this video");
    let hasHeader = false;
    const encoder = new VideoEncoder({
      output(chunk, { decoderConfig } = {}) {
        if (!hasHeader) {
          hasHeader = true;
          const avcC = new Uint8Array(decoderConfig.description);
          send({ video: toBase64(header({ width, height, avcC })) });
        }
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        const isKey = chunk.type === "key";
        send({ video: toBase64(frame({ microseconds: chunk.timestamp, isKey, data })) });
      },
      error: onError,
    });
    encoder.configure(config);
    return encoder;
  }

  // Chrome sends the sound to only one stream of a video. After the end of a video, an
  // older stream can take it, so each video keeps its first one.
  const streams = (globalThis.browserBullStreams ??= new WeakMap());

  function capture(video) {
    try {
      if (!streams.has(video)) streams.set(video, video.captureStream());
      return streams.get(video);
    } catch (error) {
      // Chrome does not allow this for a protected video.
      if (error.name === "NotSupportedError") throw new Refused("This video is protected");
      throw error;
    }
  }

  // Records the video at one speed. The result is "done", "slow" if pictures
  // got lost, or "larger" if the site changed to a better quality near the start.
  // The range is { start, end } in seconds. Its end is null for the end of the video.
  async function record(video, speed, range, canRetry, send, signal) {
    const events = new AbortController();
    const on = (target, type, listener) =>
      target.addEventListener(type, listener, { signal: events.signal });
    let result = null;
    let finish;
    const finished = new Promise((resolve) => (finish = resolve));
    const stop = (value) => {
      result ??= value;
      finish();
    };
    if (signal.aborted) stop(new Refused("Cancelled"));
    on(signal, "abort", () => stop(new Refused("Cancelled")));

    const size = sizeOf(video);
    const encoder = await createEncoder(size, speed, send, stop);
    let watch = null;
    try {
      video.pause();
      const atStart = new Promise((resolve) => on(video, "seeked", resolve));
      video.currentTime = range.start;
      await Promise.race([atStart, finished]);
      video.playbackRate = speed;
      const captured = capture(video);

      let lastTime = -1;
      let lastKey = -Infinity;
      const encode = (time) => {
        const isKey = time - lastKey >= KEY_SECONDS;
        if (isKey) lastKey = time;
        lastTime = time;
        const timestamp = Math.round((time - range.start) * 1e6);
        const picture = new VideoFrame(video, { timestamp });
        // Not the size of the video element, which changes later than its picture.
        const { x, y, width, height } = picture.visibleRect;
        const visibleRect = { x, y, width: even(width), height: even(height) };
        const cut = new VideoFrame(picture, { timestamp, visibleRect });
        encoder.encode(cut, { keyFrame: isKey });
        cut.close();
        picture.close();
      };
      encode(range.start);
      await encoder.flush(); // The first picture is slow, so wait for it before playing.
      lastKey = -Infinity;

      let seen = 0;
      let first = null;
      const droppedBefore = video.getVideoPlaybackQuality().droppedVideoFrames;
      const onPicture = (now, { mediaTime, presentedFrames }) => {
        if (result) return;
        video.requestVideoFrameCallback(onPicture);
        if (range.end !== null && mediaTime >= range.end) return stop("done");
        if (mediaTime <= lastTime || encoder.encodeQueueSize > MAX_QUEUE) return;
        first ??= { now, presentedFrames };
        seen++;
        try {
          encode(mediaTime);
        } catch (error) {
          return stop(error);
        }
        if (seen % 15 === 0) {
          const share = (mediaTime - range.start) / ((range.end ?? video.duration) - range.start);
          send({ percent: Math.min(99, share * 100) });
        }
        const time = now - first.now;
        if (!canRetry || time < TRY_MS.from || time > TRY_MS.to) return;
        const dropped = video.getVideoPlaybackQuality().droppedVideoFrames - droppedBefore;
        const lost = presentedFrames - first.presentedFrames + 1 - seen + dropped;
        if (lost > seen * MAX_LOST) stop("slow");
      };
      video.requestVideoFrameCallback(onPicture);

      // The sound has a new part after each pause, with the time where it starts, so
      // that it cannot move away from the picture.
      const starts = [];
      const pieces = [];
      let recorder = null;
      const startSound = () => {
        const tracks = captured.getAudioTracks().filter(({ readyState }) => readyState === "live");
        if (tracks.length === 0 || recorder || result || video.paused) return;
        const part = starts.push(Math.max(0, video.currentTime - range.start)) - 1;
        recorder = new MediaRecorder(new MediaStream(tracks), {
          mimeType: "audio/webm;codecs=opus",
          audioBitsPerSecond: 256_000,
        });
        recorder.ondataavailable = ({ data }) => {
          const sent = data
            .arrayBuffer()
            .then((buffer) => send({ audio: { part, data: toBase64(new Uint8Array(buffer)) } }));
          pieces.push(sent);
        };
        recorder.start(1000);
      };
      const stopSound = () => {
        if (!recorder) return;
        const last = recorder;
        recorder = null;
        pieces.push(new Promise((resolve) => (last.onstop = resolve)));
        last.stop();
      };
      const isNearEnd = () => video.duration - video.currentTime < 1;
      on(video, "waiting", stopSound);
      on(video, "pause", stopSound);
      on(video, "playing", startSound);
      // After a video was at its end, Chrome adds the sound only when it plays again.
      on(captured, "addtrack", startSound);
      on(video, "ended", () => stop("done"));
      // The site can load the next video before "ended".
      on(video, "emptied", () =>
        stop(lastTime > 0 && lastTime > duration - jump ? "done" : new Refused("The video changed")),
      );
      const { duration } = video;
      const jump = Math.max(1, speed / 2); // The events come only a few times a second.
      let timeBefore = range.start;
      on(video, "timeupdate", () => {
        if (!video.seeking) timeBefore = video.currentTime;
      });
      on(video, "seeking", () => {
        // Players make small jumps over a gap in the video.
        if (Math.abs(video.currentTime - timeBefore) > jump) stop(new Refused("The video jumped"));
        stopSound();
      });
      on(video, "seeked", startSound);
      on(video, "resize", () => {
        if (sizeOf(video).width > size.width && video.currentTime < range.start + 30) stop("larger");
      });
      let corrections = 0;
      on(video, "ratechange", () => {
        if (video.playbackRate === speed) return;
        if (++corrections < 10) video.playbackRate = speed;
        else stop(canRetry ? "slow" : new Refused("Can't record this video"));
      });
      // Chrome shows no pictures of a tab that is not in front.
      const onVisible = () => {
        send({ waiting: document.hidden });
        if (document.hidden) video.pause();
        else video.play().catch(() => {});
      };
      on(document, "visibilitychange", onVisible);
      // Some players stop a little before the end, without "ended".
      let stuckAt = -1;
      watch = setInterval(() => {
        if (isNearEnd() && video.currentTime === stuckAt && !document.hidden) stop("done");
        stuckAt = video.currentTime;
      }, 3000);

      await Promise.race([video.play(), finished]);
      startSound();
      await finished;
      stopSound();
      // The last piece arrives before "stop", and adds one more promise.
      for (let count = -1; count !== pieces.length; ) {
        count = pieces.length;
        await Promise.all(pieces);
      }
      if (result === "done") {
        await encoder.flush();
        const seconds = (range.end ?? duration) - range.start;
        send({ finish: { speed, starts, seconds } });
      }
    } finally {
      clearInterval(watch);
      events.abort();
      if (encoder.state !== "closed") encoder.close();
    }
    if (result instanceof Error) throw result;
    return result;
  }

  async function start({ speed: chosen, range }, send, signal) {
    const speeds = chosen === SMOOTH[0] ? SMOOTH : [chosen];
    const { video } = findVideo() ?? {};
    if (!video) throw new Refused("No video on this page");
    if (video.mediaKeys) throw new Refused("This video is protected");
    if (!Number.isFinite(video.duration)) throw new Refused("Can't record a live video");
    if (!globalThis.VideoEncoder) throw new Refused("Can't record on this page");

    const { muted, loop, playbackRate, preservesPitch, currentTime } = video;
    const speedKeys = globalThis.browserBullVideoSpeed;
    speedKeys?.setActive(false);
    video.muted = true; // The recording still gets the sound.
    video.loop = false;
    video.preservesPitch = false; // The helper brings the exact sound back.
    try {
      for (let i = 0; i < speeds.length; ) {
        send({ begin: true });
        const result = await record(video, speeds[i], range, i < speeds.length - 1, send, signal);
        if (result === "done") return;
        if (result === "slow") i++;
      }
    } finally {
      video.pause();
      Object.assign(video, { loop, playbackRate, preservesPitch, muted });
      if (signal.aborted) video.currentTime = currentTime;
      speedKeys?.setActive(true);
    }
  }

  globalThis.browserBullRecord = {
    // Helps the worker to find the frame with the video.
    look() {
      const { video, area } = findVideo() ?? {};
      if (!video || !Number.isFinite(video.duration)) return null;
      return {
        area,
        seconds: video.duration,
        isProtected: video.mediaKeys !== null,
        hasParts: !/^https?:/.test(video.currentSrc),
      };
    },

    // The worker connects after this.
    listen(options) {
      chrome.runtime.onConnect.addListener(function onConnect(port) {
        chrome.runtime.onConnect.removeListener(onConnect);
        const cancel = new AbortController();
        port.onDisconnect.addListener(() => cancel.abort());
        const send = (message) => {
          if (!cancel.signal.aborted) port.postMessage(message);
        };
        start(options, send, cancel.signal).catch((error) => {
          console.log("Enhanced Browser could not record the video:", error);
          send({ error: error instanceof Refused ? error.message : "Can't record this video" });
        });
      });
    },
  };
})();
