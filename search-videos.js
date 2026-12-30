// Knows which tabs have a video, for the play and pause buttons of the tab list. The pages
// tell it. See video-play.js.
const frames = new Map(); // Tab id to its frames with a video: frame id to "playing" or "paused".

// Returns "playing", "paused" or undefined.
export function videoOf(tabId) {
  const states = [...(frames.get(tabId)?.values() ?? [])];
  return states.find((state) => state === "playing") ?? states[0];
}

const ask = (tabId) => chrome.tabs.sendMessage(tabId, { askVideo: true }).catch(() => {}); // Chrome's own pages do not answer.

export function toggleVideo(tabId) {
  const state = videoOf(tabId);
  for (const [frameId, now] of frames.get(tabId) ?? []) {
    if (now === state) chrome.tabs.sendMessage(tabId, { playVideo: state === "paused" }, { frameId }).catch(() => {});
    if (now === state && state === "paused") return; // Only one of them starts.
  }
}

// Calls onChange(tabId) after each change.
export async function watchVideos(onChange) {
  chrome.runtime.onMessage.addListener(({ videoState }, { tab, frameId }) => {
    if (!videoState || !tab) return;
    const states = frames.get(tab.id) ?? new Map();
    if (videoState === "none") states.delete(frameId);
    else states.set(frameId, videoState);
    frames.set(tab.id, states);
    onChange(tab.id);
  });
  chrome.tabs.onUpdated.addListener((id, { url, status }) => {
    if (url) {
      frames.delete(id); // Another page.
      onChange(id);
    }
    if (url || status === "complete") ask(id);
  });
  chrome.tabs.onRemoved.addListener((id) => frames.delete(id));
  // A tab that sleeps has no video, and a question would not wake it.
  for (const { id } of await chrome.tabs.query({ discarded: false })) ask(id);
}
