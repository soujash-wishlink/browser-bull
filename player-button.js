// Runs in every page: shows a download button on the main video while the pointer is on it. A
// click looks for the sizes, and a small card shows them and the progress. The work is the same
// as that of Download video in the panel. See player-relay.js.
(() => {
  globalThis.browserBullPlayerButton?.stop(); // Left by an older version.

  const MIN_WIDTH = 300;
  const MIN_HEIGHT = 160;
  const INSET = 12;
  const IDLE_MS = 2500;
  const LOOK_MS = 150; // Between two looks at what is under the pointer.
  const KEEP_MS = 1000; // How long the list of videos is good.
  const STYLE = `
    * { box-sizing: border-box; margin: 0; font: 13px/1.4 system-ui, sans-serif; }
    [hidden] { display: none !important; }
    .main { display: flex; align-items: center; gap: 6px; min-width: 36px; height: 36px; padding: 0 8px; border: 0; border-radius: 999px; background: rgb(27 27 28 / 0.85); box-shadow: 0 0 0 1px rgb(255 255 255 / 0.18); color: #f0f0f1; font-weight: 500; cursor: pointer; }
    .main:hover { background: #1b1b1c; }
    .main span:empty { display: none; }
    svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .card { width: 220px; margin-top: 8px; padding: 12px; border-radius: 14px; background: #1b1b1c; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.15), 0 6px 24px rgb(0 0 0 / 0.35); color: #f0f0f1; }
    .choices { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 10px; }
    .card button { padding: 7px 8px; border: 0; border-radius: 10px; background: #2b2b2d; color: #f0f0f1; font-weight: 500; cursor: pointer; }
    .card button:hover { background: #3a3a3d; }
    .choices .best { box-shadow: inset 0 0 0 1.5px #ededee; }
    .choices span { display: block; color: #a0a0a4; font-size: 11px; font-weight: 400; }
    progress { display: block; width: 100%; height: 6px; margin-top: 10px; overflow: hidden; border: 0; border-radius: 3px; background: #3a3a3d; appearance: none; }
    progress::-webkit-progress-bar { background: none; }
    progress::-webkit-progress-value { border-radius: 3px; background: #ededee; transition: width 0.3s; }
    .actions { display: flex; gap: 6px; margin-top: 10px; }
    .actions button { flex: 1; }
  `;

  const controller = new AbortController();
  const { signal } = controller;
  let videos = [];
  let readAt = 0;
  let lookedAt = 0;
  let video = null; // The one with the button.
  let parts = null; // The elements of the button and its card.
  let port = null;
  let view = { step: "idle" };
  let isOpen = false; // The card.
  let isOver = false; // The pointer is on the button or the card.
  let idle = null;

  function stop() {
    controller.abort();
    clearTimeout(idle);
    port?.disconnect();
    parts?.host.remove();
  }

  // On other pages of YouTube, the address does not say which video it is.
  const isVideoPage = () =>
    !/(^|\.)youtube\.com$/.test(location.hostname) || /^\/(watch|shorts\/|live\/|embed\/)/.test(location.pathname);

  // Not a small one, a silent clip that decorates the page, or a protected one.
  function isUseful(element) {
    const { width, height } = element.getBoundingClientRect();
    return width >= MIN_WIDTH && height >= MIN_HEIGHT && element.readyState > 0 && !(element.muted && element.loop) && !element.mediaKeys;
  }

  // The address of a page with many videos does not say which one it is, so only the video
  // of a page with one gets the button.
  function findAt(x, y) {
    if (Date.now() - readAt > KEEP_MS) {
      videos = globalThis.browserBullVideos().filter(isUseful);
      readAt = Date.now();
    }
    if (videos.length !== 1 || document.fullscreenElement || !isVideoPage()) return null;
    const { left, right, top, bottom } = videos[0].getBoundingClientRect();
    return x >= left && x <= right && y >= top && y <= bottom ? videos[0] : null;
  }

  const create = (tag, className, ...children) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.append(...children);
    return element;
  };

  function createButton(className, text, onClick) {
    const button = create("button", className, text);
    button.type = "button";
    button.addEventListener("click", (event) => event.isTrusted && onClick());
    return button;
  }

  function createParts() {
    const host = document.createElement("div");
    host.setAttribute("data-enhanced-browser-player", "");
    host.style.cssText =
      "all:initial!important;position:fixed!important;inset:auto!important;margin:0!important;padding:0!important;" +
      "border:0!important;background:none!important;overflow:visible!important;z-index:2147483647!important;";
    const root = host.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE);
    root.adoptedStyleSheets = [sheet];
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14");
    svg.append(path);
    const label = create("span");
    const main = createButton("main", "", toggle);
    main.append(svg, label);
    main.title = "Download this video";
    main.setAttribute("aria-label", "Download this video");
    const card = create("div", "card");
    card.setAttribute("role", "status");
    root.append(main, card);
    host.addEventListener("pointerenter", () => (isOver = true));
    host.addEventListener("pointerleave", () => {
      isOver = false;
      hideLater();
    });
    // The player must not play, pause or seek.
    for (const type of ["click", "dblclick", "pointerdown", "pointerup", "mousedown", "mouseup", "keydown", "keyup", "contextmenu"]) {
      host.addEventListener(type, (event) => event.stopPropagation());
    }
    return { host, main, label, card };
  }

  function place() {
    if (!video?.isConnected) return hide();
    const { left, top, bottom } = video.getBoundingClientRect();
    if (bottom < 60 || top > innerHeight - 60) return hide();
    parts.host.style.setProperty("left", `${Math.max(left, 0) + INSET}px`, "important");
    parts.host.style.setProperty("top", `${Math.max(top, 0) + INSET}px`, "important");
  }

  function show(found) {
    parts ??= createParts();
    if (video !== found) isOpen = false;
    video = found;
    if (!parts.host.isConnected) {
      document.documentElement.append(parts.host);
      parts.host.popover = "manual"; // Above everything of the page.
      parts.host.showPopover();
      connect();
    }
    draw();
    place();
    hideLater();
  }

  function hide() {
    clearTimeout(idle);
    isOpen = isOver = false;
    video = null;
    parts?.host.remove();
    port?.disconnect();
    port = null;
  }

  function hideLater() {
    clearTimeout(idle);
    idle = setTimeout(() => !isOpen && !isOver && hide(), IDLE_MS);
  }

  function connect() {
    if (port) return;
    const own = chrome.runtime.connect({ name: "player" });
    port = own;
    own.onMessage.addListener((next) => {
      if (port !== own) return;
      view = next;
      draw();
    });
    // Chrome stops the background worker when it is idle. The next click connects again.
    own.onDisconnect.addListener(() => {
      if (port === own) port = null;
    });
  }

  function send(action, choice) {
    connect();
    port.postMessage({ action, choice });
  }

  function toggle() {
    isOpen = !isOpen;
    if (isOpen && view.step === "idle") send("start");
    draw();
    hideLater();
  }

  function draw() {
    if (!parts) return;
    const { step, text, percent, choices = [], best, action, label } = view;
    parts.label.textContent = step === "busy" && percent !== null ? `${percent}%` : "";
    parts.card.hidden = !isOpen;
    if (!isOpen) return;
    const rows = [create("p", "", text ?? "Looking for the video…")];
    if (step === "choose") {
      const list = choices.map(({ name, size }, index) => {
        const button = createButton(index === best ? "best" : "", name, () => send("choose", index));
        button.append(create("span", "", size));
        return button;
      });
      rows.push(create("div", "choices", ...list));
    }
    if (step === "busy" || step === "idle") {
      const bar = document.createElement("progress");
      bar.max = 100;
      if (typeof percent === "number") bar.value = percent;
      rows.push(bar);
    }
    const buttons = [];
    if (step === "end") buttons.push(createButton("", label, () => send(action)));
    if (step === "busy" || step === "choose") {
      buttons.push(createButton("", "Cancel", () => {
        isOpen = false;
        send("cancel");
      }));
    } else if (step === "end") buttons.push(createButton("", "Close", toggle));
    if (buttons.length > 0) rows.push(create("div", "actions", ...buttons));
    parts.card.replaceChildren(...rows);
  }

  addEventListener(
    "pointermove",
    ({ clientX, clientY, isTrusted }) => {
      if (!isTrusted || isOver || Date.now() - lookedAt < LOOK_MS) return;
      if (!chrome.runtime?.id) return stop(); // The extension was updated or removed.
      lookedAt = Date.now();
      const found = findAt(clientX, clientY);
      if (found) show(found);
    },
    { capture: true, passive: true, signal },
  );
  for (const type of ["scroll", "resize"]) {
    addEventListener(type, () => video && place(), { capture: true, passive: true, signal });
  }
  document.addEventListener("fullscreenchange", hide, { signal });
  globalThis.browserBullPlayerButton = { stop };
})();
