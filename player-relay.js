// The background part of the download button in the player. See player-button.js.
import { describeForPlayer } from "./player-state.js";
import { runTask, watchTask } from "./tasks.js";

const ACTIONS = ["start", "choose", "cancel", "show", "collect", "update"];

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "player" || !port.sender.tab) return;
  const tabId = port.sender.tab.id;
  let last = null;
  const tell = async (state) => {
    last = state;
    const tab = await chrome.tabs.get(tabId).catch(() => null); // Its address can be another one now.
    if (tab && last === state) port.postMessage(describeForPlayer(state, tab.url));
  };
  const stop = watchTask("video", tabId, tell);
  port.onDisconnect.addListener(stop);
  port.onMessage.addListener(async ({ action, choice }) => {
    if (!ACTIONS.includes(action)) return;
    const tab = await chrome.tabs.get(tabId);
    // The sizes of the video before this one are in the way.
    if (action === "start" && last?.running && last.choices && last.url !== tab.url) await runTask("video", "cancel", tab);
    runTask("video", action, tab, { choice });
  });
});
