import {
  formatMbps,
  measureDownload,
  measurePing,
  measureUpload,
} from "./speed.js";
import { saveSpeed } from "./store.js";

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
    await saveSpeed(down);

    status.textContent = "Testing upload…";
    show(upload)(await measureUpload(show(upload)));
    status.textContent = "Done";
  } catch (error) {
    console.warn("Speed test failed:", error);
    status.textContent = navigator.onLine
      ? "The test did not finish. Try again in a minute."
      : "You are offline.";
  } finally {
    button.disabled = false;
  }
}

const overlay = byId("overlay");
chrome.storage.local.get({ overlay: true }).then((saved) => {
  overlay.checked = saved.overlay;
});
overlay.addEventListener("change", () => {
  chrome.storage.local.set({ overlay: overlay.checked });
});

button.addEventListener("click", run);
run();
