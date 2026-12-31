// Loads the extension again when its folder has a new version, so that nobody has to
// click reload. It reads only the folder on this computer, not the internet.
import { showNotice } from "./notice.js";
import { getSlowTabs } from "./slow-badge.js";
import { isWorking } from "./tasks.js";

const EVERY_MS = 5000;
const SETTLE_MS = 2000; // An update writes many files.
const TRIED = "triedVersion"; // Stops a loop if Chrome can't load the new version.
const { version, name } = chrome.runtime.getManifest();
let checkedAt = 0;

// Chrome reads the files of an unpacked extension from its folder each time.
async function readVersion() {
  try {
    const answer = await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" });
    return (await answer.json()).version;
  } catch {
    return version; // The file is not complete at this moment.
  }
}

// A reload stops everything, so it must wait for a save, a recording, a slow tab and an
// open page of the extension. The side panel can stay open all day, so it does not count.
// The reload closes it.
async function isBusy() {
  if (isWorking()) return true;
  if (Object.keys(await getSlowTabs()).length > 0) return true;
  const pages = await chrome.runtime.getContexts({});
  return pages.some(({ contextType }) => !["BACKGROUND", "SIDE_PANEL"].includes(contextType));
}

async function check() {
  if (Date.now() - checkedAt < EVERY_MS) return;
  checkedAt = Date.now();
  const found = await readVersion();
  if (found === version) return;
  const { [TRIED]: tried } = await chrome.storage.local.get(TRIED);
  if (tried === found || (await isBusy())) return;
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
  if ((await readVersion()) !== found || (await isBusy())) return;
  await chrome.storage.local.set({ [TRIED]: found });
  chrome.runtime.reload();
}

// Any use of Chrome is a good moment to look.
check();
chrome.tabs.onActivated.addListener(check);
chrome.tabs.onUpdated.addListener((tabId, { status }) => {
  if (status) check();
});
chrome.windows.onFocusChanged.addListener(check);
// The tools close or change to another tab.
chrome.runtime.onConnect.addListener((port) => {
  port.onDisconnect.addListener(() => {
    checkedAt = 0;
    setTimeout(check, 500);
  });
});

chrome.runtime.onInstalled.addListener(async ({ reason, previousVersion }) => {
  await chrome.storage.local.remove(TRIED);
  if (reason !== "update" || previousVersion === version) return;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab) showNotice(tab.id, `${name} is now version ${version}`);
});
