import { runSpeedTest } from "./speedtest.js";

const byId = (id) => document.getElementById(id);
const start = byId("start");
const status = byId("status");
const NOTE = "Uses up to 60 MB of data";

chrome.runtime.connect().onMessage.addListener((text) => {
  byId("now").textContent = text;
});

const formatMbps = (mbps) => (mbps < 10 ? mbps.toFixed(1) : String(Math.round(mbps)));

function show({ status: text, ping, download, upload }) {
  if (text) status.textContent = text;
  if (ping !== undefined) byId("ping").textContent = Math.round(ping);
  if (download !== undefined) byId("download").textContent = formatMbps(download);
  if (upload !== undefined) byId("upload").textContent = formatMbps(upload);
}

// Closing the popup stops the test, because the test runs in this page.
start.addEventListener("click", async () => {
  start.disabled = true;
  start.textContent = "Testing";
  byId("results").hidden = false;
  for (const id of ["ping", "download", "upload"]) byId(id).textContent = "–";
  try {
    await runSpeedTest(show);
    status.textContent = NOTE;
  } catch (error) {
    console.log("Speed test failed:", error);
    if (!navigator.onLine) status.textContent = "You are offline.";
    else if (error.message === "HTTP 429") status.textContent = "Too many tests. Try again later.";
    else status.textContent = "The test failed. Try again.";
  } finally {
    start.disabled = false;
    start.textContent = "Start again";
  }
});
