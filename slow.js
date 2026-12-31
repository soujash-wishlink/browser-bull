// Slows down the API calls of one tab, to test how a page behaves with a slow server.
// slow-hook.js does the work in the page.
import { showNotice } from "./notice.js";
import { getSlowTabs, showSlowBadge, TABS } from "./slow-badge.js";
import { readMs } from "./slow-time.js";

const ID = "enhanced-browser-slow-ms"; // Also the key in the session storage of the page.
const HOOK = "slow-hook.js";

// The script runs in all pages while a tab is slow, but it does nothing in the others.
async function register(isNeeded) {
  const scripts = await chrome.scripting.getRegisteredContentScripts({ ids: [ID] });
  if (isNeeded === scripts.length > 0) return;
  if (!isNeeded) return chrome.scripting.unregisterContentScripts({ ids: [ID] });
  await chrome.scripting.registerContentScripts([
    {
      id: ID,
      js: [HOOK],
      matches: ["<all_urls>"],
      allFrames: true,
      matchOriginAsFallback: true,
      runAt: "document_start",
      world: "MAIN",
      persistAcrossSessions: false,
    },
  ]);
}

// Gives the choice to the pages that are open in the tab.
async function apply(tabId, choice) {
  const target = { tabId, allFrames: true };
  const save = (key, value) => {
    try {
      if (value) sessionStorage.setItem(key, value);
      else sessionStorage.removeItem(key);
    } catch {
      // A page without storage stays fast.
    }
  };
  const options = { target, injectImmediately: true };
  await chrome.scripting.executeScript({ ...options, func: save, args: [ID, choice] });
  await chrome.scripting.executeScript({ ...options, files: [HOOK], world: "MAIN" });
}

const describe = (choice) => {
  if (choice === "fail") return "API calls of this tab fail now";
  return choice ? `API calls of this tab wait ${choice} ms` : "API calls are normal again";
};

async function setChoice(tabId, choice) {
  if (choice && choice !== "fail" && !readMs(choice)) throw new Error("Not a time");
  // Chrome blocks some pages. Then the tab must not become slow later. A stop always counts.
  if (choice) await apply(tabId, choice);
  else await apply(tabId, choice).catch(() => {});
  const tabs = await getSlowTabs();
  if (choice) tabs[tabId] = choice;
  else delete tabs[tabId];
  await chrome.storage.session.set({ [TABS]: tabs });
  await register(Object.keys(tabs).length > 0);
  showSlowBadge(tabId, choice);
  if (!choice) chrome.action.setBadgeBackgroundColor({ tabId, color: "#5c5c60" }).catch(() => {});
  showNotice(tabId, describe(choice));
}

// The panel asks for the choice of a tab, or sets it.
chrome.runtime.onMessage.addListener(({ slow }, sender, answer) => {
  if (!slow || !sender.url?.startsWith(chrome.runtime.getURL(""))) return;
  const { tabId, choice } = slow;
  const done =
    choice === undefined
      ? getSlowTabs().then((tabs) => tabs[tabId] ?? "")
      : setChoice(tabId, choice).then(() => choice);
  done.then(answer, () => answer(null)); // Chrome blocks its own pages.
  return true;
});

// A page of another site has its own storage, so it gets the choice again.
chrome.tabs.onUpdated.addListener(async (tabId, { status }) => {
  if (!status) return;
  const { [tabId]: choice } = await getSlowTabs();
  if (!choice) return;
  showSlowBadge(tabId, choice);
  apply(tabId, choice).catch(() => {});
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const tabs = await getSlowTabs();
  if (!tabs[tabId]) return;
  delete tabs[tabId];
  await chrome.storage.session.set({ [TABS]: tabs });
  register(Object.keys(tabs).length > 0);
});
