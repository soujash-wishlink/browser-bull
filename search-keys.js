// Runs in the page while the tab search is open in the side panel, but the page still has
// the keyboard: gives the keys to the search. Chrome does not let the panel take the
// keyboard by itself. It stops when the search closes or the user clicks in the page.
(() => {
  if (globalThis.browserBullSearchKeys) return;
  globalThis.browserBullSearchKeys = true;
  const NAMED = ["ArrowDown", "ArrowUp", "Backspace", "Enter", "Escape"];

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "search-keys") return;
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    const stop = () => controller.abort();
    port.onDisconnect.addListener(stop);
    addEventListener("pointerdown", stop, options);
    addEventListener(
      "keydown",
      (event) => {
        const { key, altKey, ctrlKey, metaKey } = event;
        if (!event.isTrusted || altKey || ctrlKey || metaKey) return;
        if (key.length !== 1 && !NAMED.includes(key)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        port.postMessage(key);
      },
      options,
    );
  });
})();
