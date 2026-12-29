// Measures the connection against Cloudflare's public speed test servers.
const HOST = "https://speed.cloudflare.com";
const STREAMS = 4;
const MAX_MS = 6000; // Each direction stops after this time.
const WARMUP_MS = 1000; // Slow start, left out of the result of a long run.
const DOWNLOAD_BYTES = 25_000_000; // Per stream, so 100 MB at most.
const UPLOAD_BYTES = 10_000_000; // Per stream, so 40 MB at most.
const SAMPLE_BYTES = 2_000_000; // The light check for the label on pages.
const SAMPLE_WARMUP_BYTES = 500_000;
const SAMPLE_MAX_MS = 5000;
const FRESH_MS = 5 * 60_000;
const RETRY_MS = 60_000; // After a failed check.

export function toMbps(bytes, ms) {
  return ms > 0 ? (bytes * 8) / 1000 / ms : 0;
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function formatMbps(mbps) {
  return mbps < 10 ? mbps.toFixed(1) : String(Math.round(mbps));
}

// The toolbar badge has space for about 4 characters.
export function formatBadge(mbps) {
  return mbps < 999.5 ? formatMbps(mbps) : `${(mbps / 1000).toFixed(1)}G`;
}

// Counts bytes and gives the speed, without the warm-up when the run is long.
export function createMeter(start) {
  let bytes = 0;
  let last = start;
  let warm = null;
  return {
    add(count, now) {
      bytes += count;
      last = now;
      if (!warm && now - start >= WARMUP_MS) warm = { bytes, time: now };
    },
    mbps() {
      if (warm && last - warm.time >= WARMUP_MS) {
        return toMbps(bytes - warm.bytes, last - warm.time);
      }
      return toMbps(bytes, last - start);
    },
  };
}

export function isStale(speed, now) {
  if (!speed) return true;
  return now - speed.time >= (speed.mbps === null ? RETRY_MS : FRESH_MS);
}

// A light estimate from one small download. The first part is slower while the
// connection speeds up, so it is left out when the download gets past it.
export async function measureSample() {
  const signal = AbortSignal.timeout(SAMPLE_MAX_MS);
  const response = await fetch(`${HOST}/__down?bytes=${SAMPLE_BYTES}`, {
    cache: "no-store",
    credentials: "omit",
    signal,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const reader = response.body.getReader();
  const start = performance.now();
  let bytes = 0;
  let last = start;
  let warm = { bytes: 0, time: start };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      last = performance.now();
      if (warm.bytes === 0 && bytes >= SAMPLE_WARMUP_BYTES) warm = { bytes, time: last };
    }
  } catch (error) {
    if (!signal.aborted) throw error; // On a slow line, use what arrived in time.
  }
  const mbps =
    toMbps(bytes - warm.bytes, last - warm.time) || toMbps(bytes, last - start);
  if (mbps === 0) throw new Error("No data was transferred");
  return mbps;
}

export async function measurePing() {
  const times = [];
  for (let i = 0; i < 9; i++) {
    const start = performance.now();
    const response = await fetch(`${HOST}/__down?bytes=0`, {
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    // The first request also opens the connection, so it does not count.
    if (i > 0) times.push(performance.now() - start);
  }
  return median(times);
}

async function measure(runStream, onProgress) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MAX_MS);
  const meter = createMeter(performance.now());
  const add = (count) => {
    meter.add(count, performance.now());
    onProgress(meter.mbps());
  };
  try {
    await Promise.all(
      Array.from({ length: STREAMS }, () => runStream(add, controller.signal)),
    );
  } catch (error) {
    // Our own time limit is a normal end. Any other error is a real failure.
    if (!controller.signal.aborted) {
      controller.abort();
      throw error;
    }
  } finally {
    clearTimeout(timer);
  }
  const mbps = meter.mbps();
  if (mbps === 0) throw new Error("No data was transferred");
  return mbps;
}

export function measureDownload(onProgress) {
  return measure(async (add, signal) => {
    const response = await fetch(`${HOST}/__down?bytes=${DOWNLOAD_BYTES}`, {
      cache: "no-store",
      credentials: "omit",
      signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      add(value.byteLength);
    }
  }, onProgress);
}

export function measureUpload(onProgress) {
  const body = new Blob([new Uint8Array(UPLOAD_BYTES)], { type: "text/plain" });
  // fetch() does not report upload progress, so this uses XMLHttpRequest.
  return measure(
    (add, signal) =>
      new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        let sent = 0;
        xhr.upload.onprogress = (event) => {
          add(event.loaded - sent);
          sent = event.loaded;
        };
        xhr.onload = () => {
          if (xhr.status !== 200) return reject(new Error(`HTTP ${xhr.status}`));
          add(0); // The server has all bytes only now.
          resolve();
        };
        xhr.onerror = () => reject(new Error("Upload failed"));
        xhr.onabort = () => reject(new Error("Upload stopped"));
        signal.addEventListener("abort", () => xhr.abort());
        xhr.open("POST", `${HOST}/__up`);
        xhr.send(body);
      }),
    onProgress,
  );
}
