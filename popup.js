import {
  formatBadge,
  formatMbps,
  measureDownload,
  measurePing,
  measureUpload,
} from "./speed.js";

const byId = (id) => document.getElementById(id);
const fields = [byId("download"), byId("upload"), byId("ping")];
const [download, upload, ping] = fields;
const status = byId("status");
const button = byId("run");

async function run() {
  button.disabled = true;
  for (const field of fields) field.textContent = "–";
  try {
    status.textContent = "Testing ping…";
    ping.textContent = Math.round(await measurePing());

    status.textContent = "Testing download…";
    const show = (field) => (mbps) => (field.textContent = formatMbps(mbps));
    const down = await measureDownload(show(download));
    show(download)(down);
    chrome.action.setBadgeBackgroundColor({ color: "#b3261e" });
    chrome.action.setBadgeTextColor({ color: "#ffffff" });
    chrome.action.setBadgeText({ text: formatBadge(down) });

    status.textContent = "Testing upload…";
    show(upload)(await measureUpload(show(upload)));
    status.textContent = "Done";
  } catch (error) {
    console.warn("Speed test failed:", error);
    chrome.action.setBadgeText({ text: "" });
    status.textContent = navigator.onLine
      ? "The test did not finish. Try again in a minute."
      : "You are offline.";
  } finally {
    button.disabled = false;
  }
}

button.addEventListener("click", run);
run();
