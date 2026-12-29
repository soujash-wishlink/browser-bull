// A small picture of the video on the page, for the top of the popup. It comes from
// what is on the screen, so it uses no internet.
const RATIO = 16 / 9;
const MIN_VISIBLE = 0.6; // Of the video.

// Runs in the page. Players of other sites are in an iframe.
function findPlace() {
  const players = 'iframe[src*="youtube.com/embed"], iframe[src*="player.vimeo.com"]';
  const [best] = [...document.querySelectorAll(`video, ${players}`)]
    .map((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      const x = Math.max(0, left);
      const y = Math.max(0, top);
      const right = Math.min(innerWidth, left + width);
      const bottom = Math.min(innerHeight, top + height);
      const area = Math.max(0, right - x) * Math.max(0, bottom - y);
      return { element, area, share: area / (width * height), x, y, right, bottom };
    })
    .filter(({ area }) => area > 200 * 100)
    .sort((a, b) => b.area - a.area);
  if (!best) return null;
  const { element, ...place } = best;
  return { ...place, pageWidth: innerWidth, seconds: element.duration || null };
}

// Draws the video on the canvas. Returns { seconds }, or null if it is not on the screen.
export async function drawPreview({ id, windowId }, canvas) {
  try {
    const [{ result: place }] = await chrome.scripting.executeScript({
      target: { tabId: id },
      func: findPlace,
    });
    if (!place || place.share < MIN_VISIBLE) return null;
    const address = await chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 80 });
    const picture = await createImageBitmap(await (await fetch(address)).blob());
    const scale = picture.width / place.pageWidth;
    let width = (place.right - place.x) * scale;
    let height = (place.bottom - place.y) * scale;
    let x = place.x * scale;
    let y = place.y * scale;
    // Cut the sides or the top, so that the picture fills the canvas.
    if (width / height > RATIO) {
      x += (width - height * RATIO) / 2;
      width = height * RATIO;
    } else {
      y += (height - width / RATIO) / 2;
      height = width / RATIO;
    }
    const context = canvas.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(picture, x, y, width, height, 0, 0, canvas.width, canvas.height);
    return { seconds: place.seconds };
  } catch {
    return null; // Chrome blocks the page, or the tab is not in front.
  }
}
