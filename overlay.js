// Shows the live download speed on top of the page. It does not read the
// page, and clicks go through it.
(() => {
  if (document.contentType !== "text/html") return;

  const ID = "browser-bull-speed";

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

  let enabled = true;
  let port = null;

  function show(text) {
    label.textContent = navigator.onLine ? `↓ ${text}` : "Offline";
    if (!host.isConnected) document.documentElement.append(host);
  }

  // The background worker sends the speed every second while this is connected.
  function update() {
    if (!chrome.runtime?.id) return stop(); // The extension was removed or updated.
    const wanted = enabled && document.visibilityState === "visible";
    if (wanted && !port) {
      port = chrome.runtime.connect();
      port.onMessage.addListener(show);
      port.onDisconnect.addListener(() => {
        port = null;
        setTimeout(update, 1000);
      });
    } else if (!wanted && port) {
      port.disconnect();
      port = null;
    }
    if (!enabled) host.remove();
  }

  function stop() {
    document.removeEventListener("visibilitychange", update);
    host.remove();
  }

  document.addEventListener("visibilitychange", update);
  chrome.storage.local.onChanged.addListener(({ overlay }) => {
    if (!overlay) return;
    enabled = overlay.newValue;
    update();
  });
  chrome.storage.local.get("overlay").then((saved) => {
    enabled = saved.overlay ?? true;
    update();
  });
})();
