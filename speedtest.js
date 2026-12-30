// The speed test. It runs only when the user clicks the button, because it uses
// data. It uses Cloudflare's public speed test servers.
const HOST = "https://speed.cloudflare.com";
const STREAMS = 6;
const MAX_MS = 5000; // Each direction stops after this time.
const WARMUP_MS = 500; // Slow start, left out of the result.
// Many small pieces: Cloudflare allows only a few large downloads each hour.
const DOWNLOAD = { piece: 1_000_000, most: 1_000_000, all: 40_000_000, run: downloadPiece };
// An upload counts only when a piece ends, so a slow line needs small ones.
const UPLOAD = { piece: 25_000, most: 400_000, all: 16_000_000, run: uploadPiece };
const QUICK_MS = 300; // After a quicker piece, the next one is four times as large.

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Counts bytes and gives Mbps, without the warm-up when the run is long enough.
export function createCounter(start) {
  let bytes = 0;
  let last = start;
  let warm = null;
  const rate = (count, ms) => (ms > 0 ? (count * 8) / 1000 / ms : 0);
  return {
    add(count, now) {
      bytes += count;
      last = now;
      if (!warm && now - start >= WARMUP_MS) warm = { bytes, time: now };
    },
    mbps() {
      return warm && last - warm.time >= WARMUP_MS
        ? rate(bytes - warm.bytes, last - warm.time)
        : rate(bytes, last - start);
    },
  };
}

async function request(path, options) {
  const response = await fetch(HOST + path, {
    cache: "no-store",
    credentials: "omit",
    ...options,
  });
  if (response.status === 429) throw new TooMany(Number(response.headers.get("retry-after")) || null);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

// Cloudflare wants us to wait. The seconds can be unknown.
export class TooMany extends Error {
  constructor(seconds) {
    super("HTTP 429");
    this.seconds = seconds;
  }
}

// The delays of five small requests, in milliseconds.
export async function measureDelays(signal) {
  const times = [];
  for (let i = 0; i < 6; i++) {
    const start = performance.now();
    await request("/__down?bytes=0", { signal });
    // The first request also opens the connection, so it does not count.
    if (i > 0) times.push(performance.now() - start);
  }
  return times;
}

// The streams take pieces until the time ends or all the bytes are used.
async function measure(onProgress, { piece, most, all, run }, stopped) {
  const limit = AbortSignal.timeout(MAX_MS);
  const failed = new AbortController(); // Stops the other streams.
  const either = AbortSignal.any([limit, failed.signal, stopped]);
  const counter = createCounter(performance.now());
  const add = (bytes) => {
    counter.add(bytes, performance.now());
    onProgress(counter.mbps());
  };
  let left = all;
  const runStream = async () => {
    let bytes = piece;
    while (left >= bytes) {
      left -= bytes;
      const start = performance.now();
      await run(bytes, add, either);
      if (performance.now() - start < QUICK_MS) bytes = Math.min(most, bytes * 4);
    }
  };
  try {
    await Promise.all(Array.from({ length: STREAMS }, runStream));
  } catch (error) {
    // Our own time limit is a normal end. Any other error is a real failure.
    if (stopped.aborted || !limit.aborted) {
      failed.abort();
      throw error;
    }
  }
  if (counter.mbps() === 0) throw new Error("No data was transferred");
}

async function downloadPiece(bytes, add, signal) {
  const response = await request(`/__down?bytes=${bytes}`, { signal });
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    add(value.byteLength);
  }
}

async function uploadPiece(bytes, add, signal) {
  const body = new Blob([new Uint8Array(bytes)], { type: "text/plain" });
  await request("/__up", { method: "POST", body, signal });
  add(bytes);
}

// Calls update() with { status, ping, download, upload } as results come in. The signal stops it.
export async function runSpeedTest(update, signal) {
  update({ status: "Testing ping…" });
  update({ ping: median(await measureDelays(AbortSignal.any([AbortSignal.timeout(MAX_MS), signal]))) });
  update({ status: "Testing download…" });
  await measure((download) => update({ download }), DOWNLOAD, signal);
  update({ status: "Testing upload…" });
  await measure((upload) => update({ upload }), UPLOAD, signal);
}
