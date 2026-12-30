// The background part of the marker: starts it in the page, and takes its picture.
import { showNotice } from "./notice.js";
import { fileName } from "./picture.js";

const NOT_HERE = "The marker does not work on this page";
const pictures = new Map(); // Tab id to its last picture, for a page that can't copy it.

export async function startMarker(tab) {
  if (!tab) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["marker.js"] });
  } catch (error) {
    console.log("Marker failed:", error); // Chrome blocks its own pages.
    showNotice(tab.id, NOT_HERE);
  }
}

async function savePicture(tab) {
  const url = pictures.get(tab.id);
  pictures.delete(tab.id);
  if (!url) return;
  await chrome.downloads.download({ url, filename: fileName(tab.title ?? "", new Date()) });
  await showNotice(tab.id, "Picture saved to Downloads, this page can't copy it");
}

chrome.runtime.onMessage.addListener(({ pageKey, marker, markerPicture, markerNotice }, { tab }, answer) => {
  if (pageKey === "marker") {
    if (tab) startMarker(tab);
    else chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(([front]) => startMarker(front));
  }
  if (marker !== undefined) chrome.tabs.get(marker).then(startMarker, () => {}); // The panel.
  if (!tab) return;
  if (markerNotice) showNotice(tab.id, markerNotice);
  if (markerPicture === "save") savePicture(tab).catch((error) => console.log("Picture not saved:", error));
  if (markerPicture !== "take") return;
  chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }).then(
    (address) => {
      pictures.clear(); // Only the newest one.
      pictures.set(tab.id, address);
      answer(address);
    },
    () => answer(null),
  );
  return true;
});
