// Runs in every page: Option+C copies the page title as a link, Option+M starts or closes the
// marker, and Option+O opens or closes the tools. Chrome allows an extension only four shortcuts of its own. Option+O is one of
// them, so the page gets it only if Chrome did not set it.
(() => {
  globalThis.browserBullToolsKey?.stop(); // Left by an older version.
  globalThis.browserBullPageKeys?.stop();

  const KEYS = { KeyC: "copy-title", KeyM: "marker", KeyO: "tools" };
  const controller = new AbortController();
  const stop = () => controller.abort();

  function onKey(event) {
    if (!chrome.runtime?.id) return stop(); // The extension was updated or removed.
    const pageKey = KEYS[event.code];
    if (!pageKey || !event.altKey || !event.isTrusted) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) chrome.runtime.sendMessage({ pageKey }).catch(() => {});
  }

  addEventListener("keydown", onKey, { capture: true, signal: controller.signal });
  globalThis.browserBullPageKeys = { stop };
})();
