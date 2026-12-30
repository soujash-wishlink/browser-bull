// Runs in the page before its own scripts: remembers what the page does for the "next" and
// "previous" keys of a keyboard (Media Session), so that video-play.js can ask for the same.
(() => {
  const NAME = "enhanced-browser-media";
  const { prototype } = globalThis.MediaSession ?? {};
  if (!prototype) return;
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
