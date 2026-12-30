// The speed test. It runs only when the user clicks the button, because it uses
// data. It uses Cloudflare's public speed test servers.
const HOST = "https://speed.cloudflare.com";
const STREAMS = 4;
const MAX_MS = 5000; // Each direction stops after this time.
const WARMUP_MS = 500; // Slow start, left out of the result.
const DOWNLOAD_BYTES = 10_000_000; // Per stream: 40 MB at most.
const UPLOAD_CHUNK_BYTES = 500_000;
const UPLOAD_CHUNKS = 8; // Per stream: 16 MB at most.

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
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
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

async function measure(onProgress, runStream, stopped) {
  const limit = AbortSignal.timeout(MAX_MS);
  const failed = new AbortController(); // Stops the other streams.
  const either = AbortSignal.any([limit, failed.signal, stopped]);
  const counter = createCounter(performance.now());
  const add = (bytes) => {
    counter.add(bytes, performance.now());
    onProgress(counter.mbps());
  };
  try {
    await Promise.all(Array.from({ length: STREAMS }, () => runStream(add, either)));
  } catch (error) {
    // Our own time limit is a normal end. Any other error is a real failure.
    if (stopped.aborted || !limit.aborted) {
      failed.abort();
      throw error;
    }
  }
  if (counter.mbps() === 0) throw new Error("No data was transferred");
}

async function downloadStream(add, signal) {
  const response = await request(`/__down?bytes=${DOWNLOAD_BYTES}`, { signal });
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    add(value.byteLength);
  }
}

async function uploadStream(add, signal) {
  const body = new Blob([new Uint8Array(UPLOAD_CHUNK_BYTES)], { type: "text/plain" });
  for (let i = 0; i < UPLOAD_CHUNKS; i++) {
    await request("/__up", { method: "POST", body, signal });
    add(UPLOAD_CHUNK_BYTES);
  }
}

// Calls update() with { status, ping, download, upload } as results come in. The signal stops it.
export async function runSpeedTest(update, signal) {
  update({ status: "Testing ping…" });
  update({ ping: median(await measureDelays(AbortSignal.any([AbortSignal.timeout(MAX_MS), signal]))) });
  update({ status: "Testing download…" });
  await measure((download) => update({ download }), downloadStream, signal);
  update({ status: "Testing upload…" });
  await measure((upload) => update({ upload }), uploadStream, signal);
}
