// A task of the popup that saves a video with the helper program on the computer. Each
// tab has its own, so that several tabs can save at the same time.
import { shortError } from "./errors.js";
import { showNotice } from "./notice.js";
import { createTask } from "./tasks.js";

const HELPER = "com.browserbull.helper";
export const PROTECTED = "This video is protected";

// What a saver does while it has a port.
export const DOWNLOAD = "download";
export const PLAYER = "player"; // It plays the video in the tab.
export const UPDATE = "update"; // It replaces yt-dlp, which the downloads use.
const savers = new Set();

// Says why this work can't start now, or returns null. Downloads can run together.
export function findConflict(work, self) {
  const others = [...savers].filter((saver) => saver !== self && saver.port).map((saver) => saver.work);
  if (work === PLAYER && others.includes(PLAYER)) return "Only one at a time";
  if (work === UPDATE && others.includes(DOWNLOAD)) return "Other videos are saving";
  if (work !== PLAYER && others.includes(UPDATE)) return "Downloader is updating";
  return null;
}

// Returns of(tabId), which gives the saver of one tab.
export function createSaver(name, actions) {
  const taskOf = createTask(name, {
    choose: (tab, message) => of(tab.id).choose(message),
    cancel: (tab) => of(tab.id).cancel(),
    show: (tab) => of(tab.id).show(),
    ...actions,
  });
  const tabs = new Map(); // Tab id to its saver.

  function of(tabId) {
    if (!tabs.has(tabId)) {
      const saver = createTabSaver(taskOf(tabId));
      tabs.set(tabId, saver);
      savers.add(saver);
    }
    return tabs.get(tabId);
  }
  chrome.tabs.onRemoved.addListener((tabId) => {
    const saver = tabs.get(tabId);
    // A download continues without its tab. A question to the user does not.
    if (saver?.task.state?.choices) saver.cancel();
    tabs.delete(tabId);
    if (saver && !saver.port) savers.delete(saver);
  });
  return of;
}

function createTabSaver(task) {
  const saver = {
    task,
    port: null, // The port of the helper while it works.
    work: null, // DOWNLOAD, PLAYER or UPDATE.
    pick: null, // Takes the choice of the user, while it waits for one.
    stopPage: null, // Stops the work in the page.
    connect(work) {
      saver.work = work;
      saver.port = chrome.runtime.connectNative(HELPER);
      return saver.port;
    },
    open,
    choose,
    cancel,
    show,
  };

  // Opens the helper for a video that comes from the page.
  function open(tab, work) {
    const { url } = tab;
    const port = saver.connect(work);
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

  function choose({ choice, part }) {
    if (task.state?.choices?.[choice]) saver.pick?.(choice, part);
  }

  function cancel() {
    close();
    task.set({ running: false, url: null }); // The popup starts fresh.
  }

  // Shows the saved video in Finder.
  function show() {
    if (!task.state?.id) return;
    const { id, url } = task.state;
    const port = chrome.runtime.connectNative(HELPER);
    port.onMessage.addListener(({ error }) => task.set({ running: false, url, text: shortError(error) }));
    port.onDisconnect.addListener(() => void chrome.runtime.lastError);
    port.postMessage({ show: id });
    // Then the button is as before, for example to save the sound too.
    task.set({ running: false, url: null });
  }

  return saver;
}
