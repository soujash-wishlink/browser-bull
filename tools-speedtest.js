// The Speed test row of the panel. The test runs in this page, so closing the panel stops it.
import { runSpeedTest } from "./speedtest.js";

const byId = (id) => document.getElementById(id);
const button = byId("start");
const status = byId("status");
const results = byId("results");
const close = byId("close-results");
const note = status.textContent;
let running = null; // The AbortController of the test.

const formatMbps = (mbps) => (mbps < 10 ? mbps.toFixed(1) : String(Math.round(mbps)));

function show({ status: text, ping, download, upload }) {
  if (text) status.textContent = text;
  if (ping !== undefined) byId("ping").textContent = Math.round(ping);
  if (download !== undefined) byId("download").textContent = formatMbps(download);
  if (upload !== undefined) byId("upload").textContent = formatMbps(upload);
}

// As before the first test.
function reset() {
  results.hidden = close.hidden = true;
  status.textContent = note;
  button.textContent = "Start";
}

function explain(error) {
  if (!navigator.onLine) return "You are offline";
  return error.message === "HTTP 429" ? "Try again later" : "Test failed";
}

async function start() {
  const own = new AbortController();
  running = own;
  button.textContent = "Stop";
  results.hidden = false;
  close.hidden = true;
  for (const id of ["ping", "download", "upload"]) byId(id).textContent = "–";
  let text = note;
  try {
    await runSpeedTest((state) => running === own && show(state), own.signal);
  } catch (error) {
    if (own.signal.aborted) return;
    console.log("Speed test failed:", error);
    text = explain(error);
  }
  if (running !== own) return;
  running = null;
  status.textContent = text;
  button.textContent = "Again";
  close.hidden = false;
}

export function setUpSpeedTest() {
  button.addEventListener("click", () => {
    if (!running) return void start();
    running.abort();
    running = null;
    reset();
  });
  close.addEventListener("click", () => {
    reset();
    button.focus();
  });
}
