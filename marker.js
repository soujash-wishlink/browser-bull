// Runs in the page when the user starts the marker: puts numbered marks on the page, to show
// somebody else what is meant. A click marks an element, and a drag marks an area. Nothing
// is saved. Running it again closes the marker. See marker-relay.js for the background part.
(() => {
  const old = globalThis.browserBullMarker;
  const wasOpen = old?.isAlive() === true; // Not after an update of the extension.
  old?.close();
  if (wasOpen) return;

  const DRAG = 6; // Pixels. A shorter move is a click.
  const FOLLOW_MS = 400;
  const EVENTS = [
    "pointerdown", "pointermove", "pointerup", "mousedown", "mouseup", "mousemove", "click", "dblclick", "auxclick",
    "contextmenu", "touchstart", "touchend", "keydown", "keypress", "keyup", "beforeinput", "input", "focusin", "focusout",
  ];
  const BASE = "all:initial!important;margin:0!important;padding:0!important;border:0!important;background:none!important;overflow:visible!important;z-index:2147483647!important;";
  const STYLE = `
    * { box-sizing: border-box; font: 13px/1.4 system-ui, sans-serif; }
    [hidden] { display: none !important; }
    .cover { position: fixed; inset: 0; cursor: crosshair; touch-action: none; }
    .hover, .draft { position: fixed; border: 2px dashed #ff5a36; border-radius: 6px; background: rgb(255 90 54 / 0.08); pointer-events: none; }
    .mark { position: absolute; border: 2.5px solid #ff5a36; border-radius: 6px; box-shadow: 0 0 0 1.5px #fff; pointer-events: none; }
    .tag { position: absolute; display: flex; align-items: center; gap: 6px; width: max-content; max-width: 320px; pointer-events: auto; }
    .number { flex-shrink: 0; width: 24px; height: 24px; padding: 0; border: 2px solid #fff; border-radius: 50%; background: #ff5a36; color: #fff; font-weight: 700; font-size: 12px; line-height: 1; text-align: center; cursor: pointer; }
    .number:hover { background: #1b1b1c; }
    .note { padding: 3px 9px; border-radius: 8px; background: #1b1b1c; box-shadow: 0 0 0 1.5px #fff; color: #fff; overflow-wrap: anywhere; cursor: text; }
    input { width: 220px; padding: 5px 10px; border: 0; border-radius: 8px; outline: 2px solid #ff5a36; background: #1b1b1c; color: #fff; }
    input::placeholder { color: #a0a0a4; }
    .bar { display: flex; align-items: center; gap: 4px; padding: 5px; border-radius: 999px; background: #1b1b1c; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.15), 0 6px 24px rgb(0 0 0 / 0.35); color: #f0f0f1; white-space: nowrap; }
    .bar span { padding: 0 8px 0 12px; color: #a0a0a4; }
    .bar button { padding: 6px 12px; border: 0; border-radius: 999px; background: #2b2b2d; color: #f0f0f1; font-weight: 500; cursor: pointer; }
    .bar button:hover:enabled { background: #3a3a3d; }
    .bar button:disabled { opacity: 0.45; cursor: default; }
  `;

  const controller = new AbortController();
  const { signal } = controller;
  const create = (tag, className, ...children) => {
    const element = document.createElement(tag);
    element.className = className;
    element.append(...children);
    return element;
  };

  // A page dialog and full screen make everything outside of them dead.
  const parent = [...document.querySelectorAll("dialog:modal")].at(-1) ?? document.fullscreenElement ?? document.documentElement;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(STYLE);
  function createHost(place) {
    const host = document.createElement("div");
    host.style.cssText = BASE + place;
    host.setAttribute("data-enhanced-browser-marker", "");
    const root = host.attachShadow({ mode: "open" });
    root.adoptedStyleSheets = [sheet];
    parent.append(host);
    // Above everything, also above a dialog of the page.
    host.popover = "manual";
    host.showPopover();
    return { host, root };
  }

  // Three hosts, so that a full page screenshot hides the bar but not the marks.
  const cover = createHost("position:fixed!important;inset:0!important;width:auto!important;height:auto!important;");
  const layer = createHost("position:absolute!important;inset:0 auto auto 0!important;width:0!important;height:0!important;");
  const tools = createHost("position:fixed!important;inset:auto auto 20px 50%!important;width:max-content!important;height:auto!important;transform:translateX(-50%)!important;");
  const hosts = [cover.host, layer.host, tools.host];

  const area = create("div", "cover");
  const hover = create("div", "hover");
  const draft = create("div", "draft");
  hover.hidden = draft.hidden = true;
  cover.root.append(area, hover, draft);

  const hint = create("span", "", "Click or drag to mark");
  const createButton = (name) => Object.assign(create("button", "", name), { type: "button" });
  const undo = createButton("Undo");
  const picture = createButton("Copy picture");
  const text = createButton("Copy text");
  const end = Object.assign(createButton("✕"), { title: "Close (Esc)" });
  tools.root.append(create("div", "bar", hint, undo, picture, text, end));

  let marks = []; // { anchor, left, top, width, height, isElement, note, box, input }
  let from = null; // Where a drag starts.

  // ---- What is under the pointer

  function elementAt(x, y) {
    let found = null;
    for (let root = document; root; ) {
      const next = root.elementsFromPoint(x, y).find((element) => !hosts.includes(element) && element !== found);
      if (!next) break;
      found = next;
      root = next.shadowRoot;
    }
    return found ?? document.documentElement;
  }

  // The smallest element that holds the whole area. The mark moves together with it.
  function holderOf({ left, top, right, bottom }) {
    let element = elementAt((left + right) / 2, (top + bottom) / 2);
    const holds = (box) => box.left <= left && box.top <= top && box.right >= right && box.bottom >= bottom;
    while (element.parentElement && !holds(element.getBoundingClientRect())) element = element.parentElement;
    return element;
  }

  // ---- The marks

  function setBox(element, { left, top, width, height }, origin = { left: 0, top: 0 }) {
    element.style.left = `${left - origin.left}px`;
    element.style.top = `${top - origin.top}px`;
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
  }

  // Puts the number and the note above the mark, below it or inside of it: at the first
  // place that is on the page and does not cover another number.
  function placeTag({ tag }, box, taken) {
    const { offsetWidth: width, offsetHeight: height } = tag;
    const { clientWidth } = document.documentElement;
    const left = Math.max(4, Math.min(box.left - 2, clientWidth - width - 8));
    const pageTop = -scrollY + 4;
    const places = [box.top - height - 4, box.top + box.height + 4, box.top + 4].map((top) => ({
      left, top, right: left + width, bottom: top + height,
    }));
    const isFree = (one) =>
      one.top >= pageTop &&
      !taken.some((other) => one.left < other.right && one.right > other.left && one.top < other.bottom && one.bottom > other.top);
    const best = places.find(isFree) ?? places[0];
    taken.push(best);
    tag.style.left = `${best.left - box.left}px`;
    tag.style.top = `${best.top - box.top}px`;
  }

  function place() {
    const origin = layer.host.getBoundingClientRect();
    const taken = [];
    for (const mark of marks) {
      const anchor = mark.anchor.getBoundingClientRect();
      mark.box.hidden = !mark.anchor.isConnected || (anchor.width === 0 && anchor.height === 0);
      const size = mark.isElement ? anchor : mark;
      const box = { left: anchor.left + mark.left, top: anchor.top + mark.top, width: size.width, height: size.height };
      setBox(mark.box, box, origin);
      if (!mark.box.hidden) placeTag(mark, box, taken);
    }
  }

  function draw() {
    marks.forEach((mark, index) => {
      mark.number.textContent = index + 1;
      mark.noteText.textContent = mark.note;
      mark.noteText.hidden = !mark.note || !mark.input.hidden;
    });
    undo.disabled = picture.disabled = text.disabled = marks.length === 0;
    hint.hidden = marks.length > 0;
    place();
  }

  function remove(mark) {
    marks = marks.filter((one) => one !== mark);
    mark.box.remove();
    draw();
  }

  // Ends the typing of a note.
  function keepNotes() {
    for (const mark of marks) {
      if (mark.input.hidden) continue;
      mark.note = mark.input.value.trim();
      mark.input.hidden = true;
    }
    draw();
  }

  function editNote(mark) {
    keepNotes();
    mark.input.hidden = false;
    mark.input.value = mark.note;
    draw();
    mark.input.focus({ preventScroll: true });
  }

  function add(anchor, box, isElement) {
    const at = anchor.getBoundingClientRect();
    const number = Object.assign(create("button", "number"), { type: "button", title: "Remove this mark" });
    const noteText = create("div", "note");
    const input = Object.assign(create("input", ""), { type: "text", placeholder: "Add a note, then Enter", maxLength: 200, hidden: true });
    const tag = create("div", "tag", number, noteText, input);
    const mark = {
      anchor, left: box.left - at.left, top: box.top - at.top, width: box.width, height: box.height,
      isElement, note: "", box: create("div", "mark", tag), tag, number, noteText, input,
    };
    marks.push(mark);
    layer.root.append(mark.box);
    editNote(mark);
  }

  // ---- The pointer and the keys

  function dragBox(event) {
    const left = Math.min(from.x, event.clientX);
    const top = Math.min(from.y, event.clientY);
    const right = Math.max(from.x, event.clientX);
    const bottom = Math.max(from.y, event.clientY);
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }
  const isDrag = ({ width, height }) => Math.max(width, height) >= DRAG;

  const pointer = {
    pointerdown(event) {
      if (event.button !== 0) return;
      from = { x: event.clientX, y: event.clientY };
      area.setPointerCapture?.(event.pointerId);
    },
    pointermove(event) {
      const box = from && dragBox(event);
      const isDragging = Boolean(box && isDrag(box));
      draft.hidden = !isDragging;
      hover.hidden = isDragging;
      if (isDragging) setBox(draft, box);
      else setBox(hover, elementAt(event.clientX, event.clientY).getBoundingClientRect());
    },
    pointerup(event) {
      if (!from) return;
      const box = dragBox(event);
      from = null;
      draft.hidden = hover.hidden = true;
      if (isDrag(box)) return add(holderOf(box), box, false);
      const element = elementAt(event.clientX, event.clientY);
      add(element, element.getBoundingClientRect(), true);
    },
  };

  function onClick(target) {
    const mark = marks.find(({ box }) => box.contains(target));
    if (mark && target === mark.number) return remove(mark);
    if (mark && target === mark.noteText) return editNote(mark);
    if (target === undo) return remove(marks.at(-1));
    if (target === picture) return copyPicture();
    if (target === text) return copyText();
    if (target === end) return close();
  }

  function onKey(event) {
    if (event.key !== "Enter" && event.key !== "Escape") return;
    if (event.isComposing) return;
    event.preventDefault();
    if (marks.some(({ input }) => !input.hidden)) keepNotes();
    else if (event.key === "Escape") close();
  }

  // The page must not notice this, or it would for example close its open menu.
  function onEvent(event) {
    if (!chrome.runtime?.id) return close(); // The extension was updated or removed.
    const isOurs = hosts.includes(event.target);
    if (event.type === "keydown" && (isOurs || event.key === "Escape")) onKey(event);
    if (!isOurs && !(event.type === "keydown" && event.key === "Escape")) return;
    event.stopImmediatePropagation();
    const [target] = event.composedPath();
    if (target === area) {
      if (event.cancelable) event.preventDefault();
      if (event.type === "pointerdown") keepNotes();
      pointer[event.type]?.(event);
    } else if (event.type === "click") onClick(target);
    else if (event.type === "mousedown" && target.localName !== "input") event.preventDefault(); // Keeps the focus.
  }
  for (const type of EVENTS) addEventListener(type, onEvent, { capture: true, passive: false, signal });

  // The cover takes the wheel, so it gives it to the part of the page below.
  area.addEventListener(
    "wheel",
    (event) => {
      let element = elementAt(event.clientX, event.clientY);
      while (element) {
        const canScroll = element.scrollHeight > element.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(element).overflowY);
        if (canScroll || element === document.scrollingElement) break;
        element = element.parentElement ?? element.getRootNode().host;
      }
      if (!element || element === document.scrollingElement) return;
      event.preventDefault();
      element.scrollBy({ top: event.deltaY, left: event.deltaX, behavior: "instant" });
    },
    { passive: false, signal },
  );
  const onScroll = () => {
    hover.hidden = true; // Another element is below the pointer now, also in a full page screenshot.
    place();
  };
  addEventListener("scroll", onScroll, { capture: true, passive: true, signal });
  addEventListener("resize", place, { signal });
  const follow = setInterval(place, FOLLOW_MS); // The page can move its parts at any time.

  // ---- Copy

  const painted = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const tell = (message) => chrome.runtime.sendMessage(message);

  async function copyPicture() {
    keepNotes();
    hover.hidden = true;
    document.getElementById("browser-bull-notice")?.remove(); // See notice.js.
    tools.host.style.setProperty("visibility", "hidden", "important");
    await painted();
    const address = await tell({ markerPicture: "take" }).catch(() => null);
    tools.host.style.setProperty("visibility", "visible", "important");
    if (!address) return void tell({ markerNotice: "Copy failed" });
    try {
      const bytes = Uint8Array.from(atob(address.split(",")[1]), (letter) => letter.charCodeAt(0));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": new Blob([bytes], { type: "image/png" }) })]);
      tell({ markerNotice: "Picture copied" });
    } catch {
      // A page without https can't copy a picture.
      tell({ markerPicture: "save" });
    }
  }

  function copyText() {
    keepNotes();
    tell({ copyForAi: true });
  }

  function close() {
    controller.abort();
    clearInterval(follow);
    for (const host of hosts) host.remove();
    if (globalThis.browserBullMarker === own) globalThis.browserBullMarker = null;
  }

  const own = {
    close,
    isAlive: () => Boolean(chrome.runtime?.id) && !signal.aborted,
    // For page-text.js: it must see the page without the marker.
    setHidden(value) {
      for (const host of hosts) host.style.setProperty("display", value ? "none" : "block", "important");
    },
    list: () =>
      marks
        .filter(({ box }) => !box.hidden)
        .map(({ anchor, box, isElement, note }) => ({ element: anchor, area: box.getBoundingClientRect(), isElement, note })),
  };
  globalThis.browserBullMarker = own;
  draw();
})();
