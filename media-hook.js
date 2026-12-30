// Runs in the page before its own scripts. It remembers what the page does for the "next" and
// "previous" keys of a keyboard (Media Session), so that video-play.js can ask for the same.
// On YouTube, it also stops the small window that the browser opens when the user leaves the tab.
(() => {
  const NAME = "enhanced-browser-media";
  const FLOAT = "enterpictureinpicture"; // Not for Option+P, which asks for the video itself.
  const STOPPED = Symbol.for(`${NAME}-no-float`);
  const { prototype } = globalThis.MediaSession ?? {};
  if (!prototype) return;

  if (/(^|\.)youtube(-nocookie)?\.com$/.test(location.hostname) && !globalThis[STOPPED]) {
    Object.defineProperty(globalThis, STOPPED, { value: true });
    const real = prototype.setActionHandler;
    try {
      // With a handler that does nothing, the browser does not open the window either.
      real.call(navigator.mediaSession, FLOAT, () => {});
    } catch {
      // An older browser does not have this action.
    }
    prototype.setActionHandler = function setActionHandler(action, handler) {
      if (action !== FLOAT) return real.call(this, action, handler);
    };
  }

  // After an update of the extension, the script can run again in the same page.
  let isRunning = false;
  document.addEventListener(`${NAME}-answer`, () => (isRunning = true), { once: true });
  document.dispatchEvent(new CustomEvent(`${NAME}-ask`));
  if (isRunning) return;

  const handlers = new Map(); // "nexttrack" and "previoustrack" to the function of the page.
  const real = prototype.setActionHandler;
  prototype.setActionHandler = function setActionHandler(action, handler) {
    const result = real.call(this, action, handler);
    if (action !== "nexttrack" && action !== "previoustrack") return result;
    if (handler) handlers.set(action, handler);
    else handlers.delete(action);
    document.dispatchEvent(new CustomEvent(`${NAME}-changed`));
    return result;
  };
  document.addEventListener(`${NAME}-ask`, () => {
    document.dispatchEvent(new CustomEvent(`${NAME}-answer`, { detail: [...handlers.keys()].join(" ") }));
  });
  document.addEventListener(`${NAME}-do`, ({ detail: action }) => handlers.get(action)?.({ action }));
})();
// So that Chrome does not list the errors of the page as errors of this extension.
//# sourceURL=enhanced-browser-media.js
