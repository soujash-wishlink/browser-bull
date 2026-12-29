// Shows the last known download speed on top of the page. It does not read the
// page, and clicks go through it.
(() => {
  if (document.contentType !== "text/html") return;

  const ID = "browser-bull-speed";
  const CHECK_MS = 60_000;
  const IDLE_MS = 5 * 60_000;

  document.getElementById(ID)?.remove(); // Left by an older version.
  const host = document.createElement("div");
  host.id = ID;
  host.style.cssText =
    "all:initial!important;position:fixed!important;right:12px!important;" +
    "bottom:12px!important;z-index:2147483647!important;pointer-events:none!important";
  const root = host.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    div {
      padding: 5px 10px;
      border: 1px solid rgb(255 255 255 / 0.25);
      border-radius: 999px;
      background: rgb(31 28 27 / 0.88);
      color: #fff;
      font: 600 13px/1.3 system-ui, sans-serif;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    @media print { div { display: none; } }
  `);
  root.adoptedStyleSheets = [sheet];
  const label = document.createElement("div");
  root.append(label);

  let speed;
  let enabled = true;
  let lastActive = Date.now();

  function render() {
    if (!enabled) return host.remove();
    if (!navigator.onLine) label.textContent = "Offline";
    else if (!speed) label.textContent = "Checking speed…";
    else if (speed.mbps === null) label.textContent = "Speed not available";
    else {
      const value = speed.mbps < 10 ? speed.mbps.toFixed(1) : Math.round(speed.mbps);
      label.textContent = `↓ ${value} Mbps`;
    }
    if (!host.isConnected) document.documentElement.append(host);
  }

  // The background worker decides if a new check is due.
  function requestRefresh() {
    if (!chrome.runtime?.id) return stop(); // The extension was removed or updated.
    const active = Date.now() - lastActive < IDLE_MS;
    if (enabled && active && navigator.onLine && document.visibilityState === "visible") {
      chrome.runtime.sendMessage("refresh").catch(() => {});
    }
  }

  const onActive = () => (lastActive = Date.now());
  const onVisible = () => {
    onActive();
    requestRefresh();
  };
  const onNetwork = () => {
    render();
    requestRefresh();
  };
  const timer = setInterval(requestRefresh, CHECK_MS);

  function stop() {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
    removeEventListener("online", onNetwork);
    removeEventListener("offline", onNetwork);
    for (const type of ["pointermove", "keydown", "wheel"]) removeEventListener(type, onActive);
    host.remove();
  }

  document.addEventListener("visibilitychange", onVisible);
  addEventListener("online", onNetwork);
  addEventListener("offline", onNetwork);
  for (const type of ["pointermove", "keydown", "wheel"]) {
    addEventListener(type, onActive, { passive: true });
  }
  chrome.storage.local.onChanged.addListener((changes) => {
    if (changes.speed) speed = changes.speed.newValue;
    if (changes.overlay) enabled = changes.overlay.newValue;
    render();
    if (changes.overlay) requestRefresh();
  });
  chrome.storage.local.get({ speed: undefined, overlay: true }).then((saved) => {
    speed = saved.speed;
    enabled = saved.overlay;
    render();
    requestRefresh();
  });
})();
