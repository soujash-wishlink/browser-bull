// A ball on top of the page that shows the current speed. Drag it to move it,
// click it to open the tools. It does not read the page.
(() => {
  if (document.contentType !== "text/html") return;

  const ID = "browser-bull";
  const BALL = 56;
  const MARGIN = 16;
  const DRAG_PX = 4; // Less movement than this is a click.

  const create = (tag, className, ...children) => {
    const element = document.createElement(tag);
    element.className = className;
    element.append(...children);
    return element;
  };

  // Left by an older version of the extension.
  for (const id of [ID, "browser-bull-speed"]) document.getElementById(id)?.remove();

  const host = create("div", "");
  host.id = ID;
  host.style.cssText =
    "all:initial!important;position:fixed!important;top:0!important;left:0!important;" +
    "z-index:2147483647!important";
  const root = host.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host { color-scheme: light dark; }
    * { box-sizing: border-box; margin: 0; }
    .ball, .panel {
      position: fixed;
      font: 14px/1.4 system-ui, sans-serif;
      font-variant-numeric: tabular-nums;
      box-shadow: 0 4px 16px rgb(0 0 0 / 0.3);
    }
    button { font: inherit; cursor: pointer; }
    button:focus-visible { outline: 3px solid #f2a29c; outline-offset: 2px; }
    .ball {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: ${BALL}px;
      height: ${BALL}px;
      padding: 0;
      border: 2px solid #fff;
      border-radius: 50%;
      background: #b3261e;
      color: #fff;
      line-height: 1.1;
      cursor: grab;
      touch-action: none;
      user-select: none;
    }
    .ball.dragging { cursor: grabbing; }
    .ball b { font-size: 17px; }
    .ball span { font-size: 11px; }
    .panel {
      width: 280px;
      padding: 16px;
      border-radius: 16px;
      background: light-dark(#fff, #1f1c1b);
      color: light-dark(#1f1c1b, #f4efec);
    }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .title { font-size: 16px; font-weight: 700; }
    .close { width: 28px; height: 28px; padding: 0; border: 0; border-radius: 8px; background: none; color: inherit; font-size: 20px; line-height: 1; }
    .close:hover { background: light-dark(#f0eceb, #37322f); }
    .tool { margin-top: 12px; padding-top: 12px; border-top: 1px solid light-dark(#e4dfdc, #45403e); }
    .name { font-weight: 600; }
    .now { font-size: 20px; font-weight: 700; }
    .note { color: light-dark(#5f5a58, #b5aeab); font-size: 12px; }
    .start { padding: 6px 14px; border: 0; border-radius: 8px; background: #b3261e; color: #fff; font-weight: 600; }
    .start:disabled { opacity: 0.5; cursor: default; }
    .results { margin-top: 12px; text-align: center; }
    .results div { flex: 1; }
    .results b { display: block; font-size: 18px; }
    [hidden] { display: none !important; }
    @media print { .ball, .panel { display: none; } }
  `);
  root.adoptedStyleSheets = [sheet];

  const ballValue = create("b", "", "0");
  const ballUnit = create("span", "", "Mbps");
  const ball = create("button", "ball", ballValue, ballUnit);
  ball.type = "button";
  ball.setAttribute("aria-expanded", "false");

  const close = create("button", "close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  const now = create("span", "now", "0 Mbps");
  const start = create("button", "start", "Start");
  start.type = "button";
  const status = create("p", "note", "Uses up to 60 MB of data");
  status.setAttribute("role", "status");
  const result = (caption) => {
    const value = create("b", "", "–");
    return { value, box: create("div", "", value, create("span", "note", caption)) };
  };
  const download = result("Mbps down");
  const upload = result("Mbps up");
  const ping = result("ms ping");
  const results = create("div", "row results", download.box, upload.box, ping.box);
  results.hidden = true;

  // Each tool is one block, so a new tool is one more block here.
  const panel = create(
    "div",
    "panel",
    create("div", "row", create("span", "title", "Browser Bull"), close),
    create("div", "tool row", create("span", "name", "Current speed"), now),
    create(
      "div",
      "tool",
      create("div", "row", create("div", "", create("p", "name", "Speed test"), status), start),
      results,
    ),
  );
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Browser Bull tools");
  panel.hidden = true;
  root.append(panel, ball);

  const listeners = new AbortController();
  const { signal } = listeners;
  let enabled = true;
  let port = null;
  let place = { x: 1, y: 1 }; // From 0 to 1, so it fits every window size.
  let drag = null;
  let dragged = false;

  const clamp = (value, max) => Math.min(Math.max(value, 0), max);
  const room = () => ({
    x: Math.max(innerWidth - BALL - 2 * MARGIN, 1),
    y: Math.max(innerHeight - BALL - 2 * MARGIN, 1),
  });

  function layout() {
    const left = MARGIN + place.x * room().x;
    const top = MARGIN + place.y * room().y;
    ball.style.left = `${left}px`;
    ball.style.top = `${top}px`;
    if (panel.hidden) return;
    // Above the ball if there is space, else below it.
    const { offsetWidth: width, offsetHeight: height } = panel;
    const above = top - height - 12;
    const wanted = above >= 8 ? above : top + BALL + 12;
    panel.style.left = `${clamp(left + BALL / 2 - width / 2 - 8, innerWidth - width - 16) + 8}px`;
    panel.style.top = `${clamp(wanted - 8, innerHeight - height - 16) + 8}px`;
  }

  function toggle(open) {
    panel.hidden = !open;
    ball.setAttribute("aria-expanded", String(open));
    layout();
  }

  ball.addEventListener("pointerdown", (event) => {
    dragged = false;
    if (event.button !== 0) return;
    ball.setPointerCapture(event.pointerId);
    drag = { startX: event.clientX, startY: event.clientY, place };
  });
  ball.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!dragged && Math.hypot(dx, dy) < DRAG_PX) return;
    dragged = true;
    ball.classList.add("dragging");
    place = {
      x: clamp(drag.place.x + dx / room().x, 1),
      y: clamp(drag.place.y + dy / room().y, 1),
    };
    layout();
  });
  ball.addEventListener("lostpointercapture", () => {
    drag = null;
    ball.classList.remove("dragging");
    if (dragged && chrome.runtime?.id) chrome.storage.local.set({ place });
  });
  ball.addEventListener("click", () => {
    if (!dragged) toggle(panel.hidden);
    dragged = false;
  });
  close.addEventListener("click", () => {
    toggle(false);
    ball.focus();
  });
  start.addEventListener("click", () => port?.postMessage("test"));

  addEventListener("resize", layout, { signal });
  addEventListener(
    "pointerdown",
    (event) => {
      if (!event.composedPath().includes(host)) toggle(false);
    },
    { signal, capture: true },
  );
  addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && !panel.hidden) toggle(false);
    },
    { signal, capture: true },
  );

  function showNow(text) {
    const online = navigator.onLine;
    const [value, unit] = online ? text.split(" ") : ["–", "Offline"];
    ballValue.textContent = value;
    ballUnit.textContent = unit;
    now.textContent = online ? text : "Offline";
    ball.setAttribute("aria-label", `Browser Bull, current speed ${now.textContent}`);
    if (!host.isConnected) document.documentElement.append(host);
    layout();
  }

  function showTest(test) {
    const mbps = (value) =>
      value === undefined ? "–" : value < 10 ? value.toFixed(1) : Math.round(value);
    start.disabled = Boolean(test.running);
    start.textContent = test.running ? "Testing" : "Start again";
    status.textContent = test.running
      ? test.status
      : `${test.status === "Done" ? "" : `${test.status} `}Uses up to 60 MB of data`;
    download.value.textContent = mbps(test.download);
    upload.value.textContent = mbps(test.upload);
    ping.value.textContent = test.ping === undefined ? "–" : Math.round(test.ping);
    results.hidden = false;
    layout();
  }

  // The background worker sends the speed every second while this is connected.
  function update() {
    if (!chrome.runtime?.id) return stop(); // The extension was removed or updated.
    const wanted = enabled && document.visibilityState === "visible";
    if (wanted && !port) {
      port = chrome.runtime.connect();
      port.onMessage.addListener((message) => {
        if (message.now) showNow(message.now);
        if (message.test) showTest(message.test);
      });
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
    listeners.abort();
    host.remove();
  }

  document.addEventListener("visibilitychange", update, { signal });
  chrome.storage.local.onChanged.addListener((changes) => {
    if (changes.place && !drag) {
      place = changes.place.newValue;
      layout();
    }
    if (changes.overlay) {
      enabled = changes.overlay.newValue;
      update();
    }
  });
  chrome.storage.local.get(["overlay", "place"]).then((saved) => {
    enabled = saved.overlay ?? true;
    place = saved.place ?? place;
    update();
  });
})();
