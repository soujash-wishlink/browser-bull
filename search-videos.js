// Knows which tabs have a video, for the buttons of the tab list. The pages
// tell it. See video-play.js.
const frames = new Map(); // Tab id to its frames with a video.

// Returns { frameId, isPlaying, hasNext } of the video of a tab, or undefined. One that plays
// comes first.
export function videoOf(tabId) {
  const videos = [...(frames.get(tabId)?.values() ?? [])];
  return videos.find(({ isPlaying }) => isPlaying) ?? videos[0];
}

const ask = (tabId) => chrome.tabs.sendMessage(tabId, { askVideo: true }).catch(() => {}); // Chrome's own pages do not answer.

// The order is "play", "pause", "next" or "previous".
export function orderVideo(tabId, videoOrder) {
  const { frameId } = videoOf(tabId) ?? {};
  if (frameId !== undefined) chrome.tabs.sendMessage(tabId, { videoOrder }, { frameId }).catch(() => {});
}

// Calls onChange(tabId) after each change.
export async function watchVideos(onChange) {
  chrome.runtime.onMessage.addListener(({ videoState, hasNext }, { tab, frameId }) => {
    if (!videoState || !tab) return;
    const videos = frames.get(tab.id) ?? new Map();
    if (videoState === "none") videos.delete(frameId);
    else videos.set(frameId, { frameId, isPlaying: videoState === "playing", hasNext });
    frames.set(tab.id, videos);
    onChange(tab.id);
  });
  chrome.tabs.onUpdated.addListener((id, { url, status, discarded }) => {
    if (url || discarded) {
      frames.delete(id); // Another page, or the browser put the tab to sleep.
      onChange(id);
    }
    if (url || status === "complete") ask(id);
  });
  chrome.tabs.onRemoved.addListener((id) => frames.delete(id));
  // A tab that sleeps has no video, and a question would not wake it.
  for (const { id } of await chrome.tabs.query({ discarded: false })) ask(id);
}
