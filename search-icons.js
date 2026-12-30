// The pictures in the rows of the tab list.

// Chrome's own store of site icons, so this does not load anything. The panel keeps the picture
// of an address, so a page that gets its icon later needs another address.
const turns = new Map(); // Page to the number of its new icons.
export const renewIcon = (url) => turns.set(url, (turns.get(url) ?? 0) + 1);
export function iconOf(url) {
  const icon = new URL(chrome.runtime.getURL("/_favicon/"));
  icon.search = new URLSearchParams({ pageUrl: url, size: "32", turn: turns.get(url) ?? 0 });
  return icon.href;
}

// Says if an icon is hard to see, such as a black one in the dark look.
const isDark = matchMedia("(prefers-color-scheme: dark)").matches;
const canvas = new OffscreenCanvas(16, 16).getContext("2d", { willReadFrequently: true });

function isFaint(icon) {
  canvas.clearRect(0, 0, 16, 16);
  canvas.drawImage(icon, 0, 0, 16, 16);
  const { data } = canvas.getImageData(0, 0, 16, 16);
  let light = 0;
  let solid = 0;
  for (let i = 0; i < data.length; i += 4) {
    const share = data[i + 3] / 255;
    solid += share;
    light += (share * (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11)) / 255;
  }
  // An icon with its own background, such as a black tile, is easy to see.
  if (solid === 0 || solid > 240) return false;
  return isDark ? light / solid < 0.3 : light / solid > 0.85;
}

export function createIcon(url) {
  const icon = document.createElement("img");
  icon.addEventListener("load", () => icon.classList.toggle("faint", isFaint(icon)));
  icon.src = iconOf(url);
  icon.alt = "";
  return icon;
}

// A drawing from a <template> of search.html.
export const createDrawing = (id) => document.getElementById(id).content.cloneNode(true);
