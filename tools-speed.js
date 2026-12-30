// The video speed buttons of the panel. They do the same as the keys in video-speed.js.
const row = document.getElementById("speed-row");
const now = document.getElementById("speed-now");

// Returns show(page, hasVideo) for another page.
export function setUpSpeedButtons() {
  let page = {};

  function draw(speed) {
    now.textContent = `${speed}x`;
    now.classList.toggle("bad", speed !== 1);
  }

  for (const button of row.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      chrome.tabs.sendMessage(page.id, { videoStep: Number(button.dataset.step) }).catch(() => {});
    });
  }
  // The page says its new speed, also after a key.
  chrome.runtime.onMessage.addListener(({ videoSpeed }, { tab }) => {
    if (videoSpeed !== undefined && tab?.id === page.id) draw(videoSpeed);
  });

  return async (next, hasVideo) => {
    page = next;
    row.hidden = !hasVideo;
    if (!hasVideo) return;
    const frames = await chrome.scripting
      .executeScript({ target: { tabId: next.id, allFrames: true }, func: () => globalThis.browserBullVideoSpeed?.read?.() ?? null })
      .catch(() => []);
    if (page === next) draw(frames.map(({ result }) => result).find((speed) => speed !== null) ?? 1);
  };
}
