// The long tasks that the popup shows, such as a video download. Each task has a
// state, and the popup can start it, cancel it or show its file.
import { createTimer } from "./time-left.js";

const tasks = {};
let popup = null; // The port of the open popup.

export function createTask(name, actions) {
  const getLeft = createTimer();
  const task = {
    state: null, // { running, url, text, percent, left, file }
    set(state) {
      state.left = getLeft(state.percent, Date.now());
      task.state = state;
      popup?.postMessage({ name, state });
      if (!state.running) chrome.storage.session.set({ [name]: state });
    },
    ...actions,
  };
  // Chrome stops the worker when it is idle, so a finished task is also kept in
  // session storage.
  task.restored = chrome.storage.session.get(name).then((saved) => {
    task.state ??= saved[name] ?? null;
  });
  tasks[name] = task;
  return task;
}

// Says if a task runs now.
export const isWorking = () => Object.values(tasks).some(({ state }) => state?.running);

chrome.runtime.onConnect.addListener((port) => {
  popup = port;
  for (const [name, task] of Object.entries(tasks)) {
    task.restored.then(() => {
      if (task.state && popup === port) port.postMessage({ name, state: task.state });
    });
  }
  port.onMessage.addListener(async (message) => {
    const { name, action, tab } = message;
    await tasks[name].restored;
    tasks[name][action](tab, message);
  });
  port.onDisconnect.addListener(() => {
    if (popup === port) popup = null;
  });
});
