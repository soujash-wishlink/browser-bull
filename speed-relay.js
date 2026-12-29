// The background part of the video speed keys. See video-speed.js.
import { showNotice } from "./notice.js";

const formatSpeed = (speed) => (speed === 1 ? "Normal speed" : `Speed ${speed}x`);

chrome.runtime.onMessage.addListener(({ videoSpeed, videoStep }, { tab, frameId }) => {
  if (!tab) return;
  // The frame with the video shows the speed, so that it is also there in full screen.
  if (videoSpeed !== undefined) showNotice(tab.id, formatSpeed(videoSpeed), frameId);
  // The frame with the key has no video, so ask all frames.
  if (videoStep !== undefined) chrome.tabs.sendMessage(tab.id, { videoStep }).catch(() => {});
});
