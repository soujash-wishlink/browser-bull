// A task of the popup that saves a video with the helper program on the computer.
import { shortError } from "./errors.js";
import { showNotice } from "./notice.js";
import { createTask } from "./tasks.js";

const HELPER = "com.browserbull.helper";
export const PROTECTED = "This video is protected";

export function createSaver(name, actions) {
  const saver = {
    port: null, // The port of the helper while it works.
    pick: null, // Takes the choice of the user, while it waits for one.
    stopPage: null, // Stops the work in the page.
    connect() {
      saver.port = chrome.runtime.connectNative(HELPER);
      return saver.port;
    },
    open,
  };
  const task = createTask(name, { choose, cancel, show, ...actions });
  saver.task = task;

  // Opens the helper for a video that comes from the page.
  function open(tab) {
    const { url } = tab;
    const port = saver.connect();
    const isMine = () => saver.port === port;
    const say = (state) => {
      if (isMine()) task.set({ running: true, url, ...state });
    };
    const end = (state) => {
      if (!isMine()) return;
      close();
      task.set({ running: false, url, ...state });
      showNotice(tab.id, state.text); // The popup is often closed by now.
    };
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      end({ text: "Install the helper again" }); // An old one does not know the message.
    });
    return { port, isMine, say, end };
  }

  function close() {
    const { port, stopPage } = saver;
    saver.port = saver.pick = saver.stopPage = null;
    stopPage?.();
    port?.disconnect(); // The helper stops its work when this closes.
  }

  function choose(tab, { choice, part }) {
    if (task.state?.choices?.[choice]) saver.pick?.(choice, part);
  }

  function cancel() {
    close();
    task.set({ running: false, url: null }); // The popup starts fresh.
  }

  // Shows the saved video in Finder.
  function show() {
    if (!task.state?.id) return;
    const port = chrome.runtime.connectNative(HELPER);
    port.onMessage.addListener(({ error }) => task.set({ running: false, text: shortError(error) }));
    port.onDisconnect.addListener(() => void chrome.runtime.lastError);
    port.postMessage({ show: task.state.id });
    // Then the button is as before, for example to save the sound too.
    task.set({ running: false, url: null });
  }

  return saver;
}
