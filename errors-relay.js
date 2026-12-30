// Runs in every page: gives the errors of the page to the background worker. The scripts of
// the page can't talk to it themselves. See errors-hook.js and page-errors.js.
(() => {
  if (globalThis.browserBullErrors) return;
  globalThis.browserBullErrors = true;
  const WAIT_MS = 300;
  const MOST = 100; // A page can fail in an endless loop.
  let waiting = [];
  let count = 0;

  function send() {
    const pageErrors = waiting;
    waiting = [];
    if (chrome.runtime?.id) {
      chrome.runtime.sendMessage({ pageErrors, start: performance.timeOrigin }).catch(() => {});
    }
  }

  function add(error) {
    if (++count > MOST) return;
    waiting.push({ ...error, time: Date.now() });
    if (waiting.length === 1) setTimeout(send, WAIT_MS);
  }

  addEventListener("enhanced-browser-error", ({ detail }) => {
    try {
      const { kind, text, where } = JSON.parse(detail);
      // Not of the page: another extension.
      if (!/^chrome-extension:/.test(where ?? "")) add({ kind: String(kind), text: String(text), where });
    } catch {
      // The page made this event itself.
    }
  });
  addEventListener("securitypolicyviolation", ({ blockedURI, effectiveDirective, disposition, sourceFile, lineNumber }) => {
    if (disposition !== "enforce") return;
    const text = `Refused by the security policy of the page (${effectiveDirective}): ${blockedURI || "inline"}`;
    add({ kind: "Policy", text, where: sourceFile ? `${sourceFile}:${lineNumber}:0` : null });
  });
})();
