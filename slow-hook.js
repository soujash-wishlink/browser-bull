// Runs in the page before its own scripts, only while the user slows down a tab. API
// calls (fetch and XMLHttpRequest) wait or fail. See slow.js. The choice is in the
// session storage of the page, which each tab has for itself, so that a reload keeps it.
(() => {
  const KEY = "enhanced-browser-slow-ms";
  const HOOK = Symbol.for(KEY);
  let choice = "";
  try {
    choice = sessionStorage.getItem(KEY) ?? "";
  } catch {
    // The page has no storage, such as a frame in a sandbox.
  }
  if (window[HOOK]) {
    window[HOOK].choice = choice;
    return;
  }
  if (!choice) return;
  const state = { choice }; // Milliseconds as text, "fail" or "" for normal.
  Object.defineProperty(window, HOOK, { value: state });

  const waitMs = () => Number(state.choice) || 0;
  const isFailing = () => state.choice === "fail";

  const realFetch = window.fetch;
  window.fetch = async function fetch(input, options) {
    const signal = options?.signal ?? (input instanceof Request ? input.signal : undefined);
    if (waitMs() > 0 && !signal?.aborted) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, waitMs());
        // The real fetch then gives the right error.
        signal?.addEventListener("abort", () => resolve(clearTimeout(timer)), { once: true });
      });
    }
    if (isFailing()) throw new TypeError("Failed to fetch");
    return realFetch.call(this ?? window, input, options);
  };

  const { open, send, abort } = XMLHttpRequest.prototype;
  const waiting = new WeakMap(); // Request to its timer, while it waits.
  const syncRequests = new WeakSet();

  // Ends a request that was never sent, with the events of a real one.
  function finish(request, type) {
    waiting.delete(request);
    Object.defineProperty(request, "readyState", { value: 4, configurable: true });
    request.dispatchEvent(new Event("readystatechange"));
    request.dispatchEvent(new ProgressEvent(type));
    request.dispatchEvent(new ProgressEvent("loadend"));
  }

  XMLHttpRequest.prototype.open = function (method, address, isAsync = true, ...rest) {
    clearTimeout(waiting.get(this));
    waiting.delete(this);
    delete this.readyState; // Left by finish.
    if (isAsync) syncRequests.delete(this);
    else syncRequests.add(this);
    return open.call(this, method, address, isAsync, ...rest);
  };
  XMLHttpRequest.prototype.send = function (body) {
    const wait = waitMs();
    // A request that blocks the page can't wait.
    if ((wait === 0 && !isFailing()) || syncRequests.has(this) || this.readyState !== 1) {
      return send.call(this, body);
    }
    if (isFailing()) return void waiting.set(this, setTimeout(finish, 50, this, "error"));
    // The time limit of the site counts from now.
    if (this.timeout > 0 && this.timeout <= wait) {
      return void waiting.set(this, setTimeout(finish, this.timeout, this, "timeout"));
    }
    const later = () => {
      waiting.delete(this);
      if (this.timeout > 0) this.timeout = Math.max(1, this.timeout - wait);
      send.call(this, body);
    };
    waiting.set(this, setTimeout(later, wait));
  };
  XMLHttpRequest.prototype.abort = function () {
    if (!waiting.has(this)) return abort.call(this);
    clearTimeout(waiting.get(this));
    finish(this, "abort");
  };
})();
// So that Chrome does not list the errors of the page as errors of this extension.
//# sourceURL=enhanced-browser-slow.js
