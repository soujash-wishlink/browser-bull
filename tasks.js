// The long tasks that the panel shows, such as a video download. Each tab has its own
// state of a task, and its panel can start it, cancel it or show its file.
import { createTimer } from "./time-left.js";

const tasks = {};
const panels = new Set(); // The ports of the open panels. The name is the id of the tab.

// Returns of(tabId), which gives the task of one tab.
export function createTask(name, actions) {
  const tabs = new Map(); // Tab id to its task.

  // Chrome stops the worker when it is idle, so a finished task is also kept in
  // session storage.
  function save() {
    const finished = [...tabs].filter(([, { state }]) => state && !state.running);
    chrome.storage.session.set({
      [name]: Object.fromEntries(finished.map(([tabId, { state }]) => [tabId, state])),
    });
  }

  function of(tabId) {
    if (tabs.has(tabId)) return tabs.get(tabId);
    const getLeft = createTimer();
    const task = {
      state: null, // { running, url, text, percent, left, file }
      set(state) {
        state.left = getLeft(state.percent, Date.now());
        task.state = state;
        for (const panel of panels) {
          if (panel.name === String(tabId)) panel.postMessage({ name, state });
        }
        if (!state.running) save();
      },
    };
    tabs.set(tabId, task);
    return task;
  }

  const restored = chrome.storage.session.get(name).then(({ [name]: saved = {} }) => {
    for (const [tabId, state] of Object.entries(saved)) of(Number(tabId)).state ??= state;
  });

  // A task that still runs stays in the list, so that isWorking sees it.
  chrome.tabs.onRemoved.addListener(async (tabId) => {
    await restored;
    if (tabs.get(tabId)?.state?.running) return;
    if (tabs.delete(tabId)) save();
  });

  tasks[name] = { of, tabs, actions, restored };
  return of;
}

// Says if a task runs now, in any tab.
export const isWorking = () =>
  Object.values(tasks).some(({ tabs }) => [...tabs.values()].some(({ state }) => state?.running));

chrome.runtime.onConnect.addListener((port) => {
  if (port.name.startsWith("side ")) return; // See sidebar.js.
  panels.add(port);
  const tabId = Number(port.name);
  for (const [name, { of, restored }] of Object.entries(tasks)) {
    restored.then(() => {
      const { state } = of(tabId);
      if (state && panels.has(port)) port.postMessage({ name, state });
    });
  }
  port.onMessage.addListener(async (message) => {
    const { name, action, tab } = message;
    await tasks[name].restored;
    tasks[name].actions[action](tab, message);
  });
  port.onDisconnect.addListener(() => panels.delete(port));
});
