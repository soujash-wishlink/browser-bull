// Runs in every page: says that a new page starts, and lets Chrome keep the times of more
// than 250 files. Both are for the Internet row. See page-requests.js.
(() => {
  if (window !== top || !/^https?:$/.test(location.protocol)) return;
  performance.setResourceTimingBufferSize(3000);
  const tell = (pageStart) => {
    if (chrome.runtime?.id) chrome.runtime.sendMessage({ pageStart }).catch(() => {});
  };
  if (document.readyState === "loading") tell(performance.timeOrigin);
  addEventListener("pageshow", ({ persisted }) => persisted && tell(Date.now())); // Back or forward.
})();
