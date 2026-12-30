// Runs in every page: Option+O opens the tools in the side panel, or closes them. It is not
// a Chrome shortcut, because Chrome allows an extension only four of them.
(() => {
  globalThis.browserBullToolsKey?.stop(); // Left by an older version.

  const controller = new AbortController();
  const stop = () => controller.abort();

  function onKey(event) {
    if (!chrome.runtime?.id) return stop(); // The extension was updated or removed.
    if (event.code !== "KeyO" || !event.altKey || !event.isTrusted) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) chrome.runtime.sendMessage({ toolsKey: true }).catch(() => {});
  }

  addEventListener("keydown", onKey, { capture: true, signal: controller.signal });
  globalThis.browserBullToolsKey = { stop };
})();
