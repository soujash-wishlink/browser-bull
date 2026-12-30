// Runs in every page. It describes what is on the screen as short plain text, for
// Copy for AI, and remembers the last click. It never reads out what the user typed:
// a field is only "empty" or "filled in". Nothing is logged or sent to a site.
(() => {
  globalThis.browserBullPageText?.stop(); // Left by an older version.

  const MAX_SCREEN = 6000;
  const MAX_SELECTION = 1500;
  const MAX_NAME = 300;
  const CUT = "\uE000"; // Becomes "…". A private character, so that no page text has it.
  const CUT_SHORT = "\n… (cut short)";
  const SEE_THROUGH = 0.1; // A cover or a text that is fainter than this does not count.
  const SMALL = 64; // Pixels. An image without a label that is smaller says nothing.

  // Editors that draw the typed text outside of a field.
  const EDITORS = ".CodeMirror, .cm-editor, .monaco-editor, .ace_editor";
  const HEADINGS = "h1, h2, h3, h4, h5, h6, [role=heading]";
  const CONTROLS =
    "a[href], button, input, select, textarea, summary, [contenteditable], [role=button], [role=link], " +
    "[role=textbox], [role=combobox], [role=checkbox], [role=radio], [role=switch]";
  const BUTTON_ROLES = /^(button|tab|menuitem)$/;
  const CHECK_ROLES = { checkbox: "checkbox", menuitemcheckbox: "checkbox", radio: "radio", menuitemradio: "radio", switch: "switch" };
  const CELL_ROLES = /^(cell|gridcell|columnheader|rowheader)$/;
  const SKIP = /^(script|style|noscript|template|head|datalist|option|optgroup)$/;

  const controller = new AbortController();
  const { signal } = controller;
  let clicked = null; // { id, element } of the last click in this frame.

  // ---- What an element is

  const tagOf = (element) => element.localName;
  const roleOf = (element) => (element.getAttribute("role") ?? "").trim().split(/\s+/)[0].toLowerCase();
  const parentOf = (node) => node.assignedSlot ?? node.parentElement ?? node.getRootNode().host ?? null;

  function isWithin(node, element) {
    for (let at = node; at; at = parentOf(at)) if (at === element) return true;
    return false;
  }

  // The kind of a control or a picture, or null for a normal part of the page.
  function kindOf(element) {
    const tag = tagOf(element);
    const role = roleOf(element);
    if (element.isContentEditable || element.matches(EDITORS)) return "field";
    if (tag === "input") {
      const type = element.type;
      if (type === "hidden") return "hidden";
      if (/^(button|submit|reset|image)$/.test(type)) return "button";
      if (type === "checkbox") return role === "switch" ? "switch" : "checkbox";
      return type === "radio" ? "radio" : "field";
    }
    if (tag === "textarea" || role === "textbox" || role === "searchbox") return "field";
    if (tag === "select" || role === "combobox" || element.getAttribute("aria-haspopup") === "listbox") return "dropdown";
    if (CHECK_ROLES[role]) return CHECK_ROLES[role];
    if (tag === "button" || tag === "summary" || BUTTON_ROLES.test(role)) return "button";
    if (role === "link" || (tag === "a" && element.hasAttribute("href"))) return "link";
    if (tag === "img" || tag === "svg" || role === "img") return "image";
    if (tag === "video" || tag === "canvas" || tag === "iframe") return tag;
    if (tag === "embed" || tag === "object") return "embedded file";
    return null;
  }

  const isPrivate = (kind) => kind === "field" || kind === "dropdown";

  // ---- What is visible

  const styles = new Map(); // Only during one description.
  function styleOf(element) {
    let style = styles.get(element);
    if (!style) styles.set(element, (style = getComputedStyle(element)));
    return style;
  }

  function opacityOf(element) {
    let opacity = 1;
    for (let at = element; at; at = parentOf(at)) opacity *= Number(styleOf(at).opacity);
    return opacity;
  }

  function alphaOf(color) {
    if (color === "transparent") return 0;
    const [, alpha] = /^rgba\(.*,\s*([\d.]+)\)$/.exec(color) ?? /\/\s*([\d.]+)\)$/.exec(color) ?? [];
    return alpha === undefined ? 1 : Number(alpha);
  }

  function isSolid(element) {
    const style = styleOf(element);
    const paints =
      /^(img|video|canvas|iframe|embed|object)$/.test(tagOf(element)) ||
      style.backgroundImage !== "none" ||
      alphaOf(style.backgroundColor) > SEE_THROUGH;
    return paints && opacityOf(element) > SEE_THROUGH;
  }

  // All elements at a point, from the top one down, also inside open shadow roots.
  function elementsAt(x, y, root = document) {
    return root.elementsFromPoint(x, y).flatMap((element) => {
      if (element.getRootNode() !== root) return [];
      return element.shadowRoot ? [...elementsAt(x, y, element.shadowRoot), element] : [element];
    });
  }

  // For elements that the mouse cannot reach, because Chrome does not find those.
  function isClipped(element, x, y) {
    let position = "static";
    for (let at = element; at && at !== document.body; at = parentOf(at)) {
      const style = styleOf(at);
      const holds = position === "static" || style.position !== "static" || style.transform !== "none";
      if (at !== element && holds && position !== "fixed" && style.overflow !== "visible") {
        const box = at.getBoundingClientRect();
        if (x < box.left || x > box.right || y < box.top || y > box.bottom) return true;
      }
      if (holds) position = /^(absolute|fixed)$/.test(style.position) ? style.position : "static";
    }
    return false;
  }

  function isSeenAt(element, x, y) {
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
    for (const top of elementsAt(x, y)) {
      if (isWithin(top, element)) return true;
      if (isWithin(element, top)) {
        // The mouse goes through the element, or it is clipped here.
        const isUnreachable = styleOf(element).pointerEvents === "none" || element.closest("[inert]");
        return Boolean(isUnreachable) && !isClipped(element, x, y);
      }
      if (isSolid(top)) return false;
    }
    return false;
  }

  function isShown(element) {
    return element.checkVisibility({ visibilityProperty: true }) && opacityOf(element) > SEE_THROUGH;
  }

  // True if any part of the box of the element is on the screen.
  function isSeen(element) {
    if (!isShown(element)) return false;
    return [...element.getClientRects()].some((box) => {
      const left = Math.max(box.left, 0);
      const right = Math.min(box.right, innerWidth);
      const top = Math.max(box.top, 0);
      const bottom = Math.min(box.bottom, innerHeight);
      if (right - left < 2 || bottom - top < 2) return false;
      const steps = [0.5, 0.1, 0.9];
      return steps.some((a) =>
        steps.some((b) => isSeenAt(element, left + (right - left) * a, top + (bottom - top) * b)),
      );
    });
  }

  function hasInk(element) {
    const style = styleOf(element);
    if (alphaOf(style.webkitTextFillColor) > SEE_THROUGH) return true;
    // Text in the colours of its background, such as a gradient.
    for (let at = element; at; at = parentOf(at)) {
      if (styleOf(at).webkitBackgroundClip.includes("text")) return true;
    }
    return false;
  }

  // The element that a text is drawn in. A slot, for example, has no box of its own.
  function boxOf(node) {
    let element = node.parentElement ?? node.getRootNode().host ?? null;
    while (element && styleOf(element).display === "contents") element = parentOf(element);
    return element;
  }

  // The part of a text that is on the screen, with CUT where a part is missing.
  function seenText(node) {
    const text = node.data;
    const element = boxOf(node);
    if (!text.trim() || !element || !isShown(element) || !hasInk(element)) return text.trim() ? "" : " ";
    const range = document.createRange();
    const boxesOf = (start, end) => {
      range.setStart(node, start);
      range.setEnd(node, end);
      return [...range.getClientRects()].filter(({ width, height }) => width > 0 && height > 0);
    };
    const onScreen = ({ left, right, top, bottom }) =>
      right > 0 && bottom > 0 && left < innerWidth && top < innerHeight;
    const all = boxesOf(0, text.length);
    if (all.length === 0) return "";
    // The rest of a sentence above or below the screen.
    if (!all.some(onScreen)) return all.every((box) => box.right > 0 && box.left < innerWidth) ? CUT : "";

    const BLOCK = 500; // Long texts go in blocks, so that the parts far away cost little.
    let result = "";
    let isAnySeen = false;
    for (let from = 0; from < text.length; from += BLOCK) {
      const block = text.slice(from, from + BLOCK);
      if (text.length > BLOCK && block.trim() && !boxesOf(from, from + block.length).some(onScreen)) {
        result += CUT;
        continue;
      }
      for (const { 0: part, index } of block.matchAll(/\s+|\S{1,20}/g)) {
        if (!part.trim()) {
          result += part;
          continue;
        }
        const isPartSeen = boxesOf(from + index, from + index + part.length).some(
          (box) => box.height > 1 && isSeenAt(element, (box.left + box.right) / 2, (box.top + box.bottom) / 2),
        );
        isAnySeen ||= isPartSeen;
        result += isPartSeen ? part : CUT;
      }
    }
    return isAnySeen ? result : "";
  }

  // ---- Names and labels

  function tidy(text) {
    return text
      .replace(new RegExp(`\\s*${CUT}(\\s|${CUT})*`, "g"), CUT)
      .replace(/\s+/g, " ")
      .trim()
      .replace(new RegExp(`(?<=.)${CUT}(?=.)`, "g"), " … ")
      .replaceAll(CUT, "…");
  }

  const shorten = (text, max = MAX_NAME) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

  const childrenOf = (element) => {
    if (element.shadowRoot) return element.shadowRoot.childNodes;
    return tagOf(element) === "slot" ? element.assignedNodes({ flatten: true }) : element.childNodes;
  };

  const isInline = (style) => /^(inline|contents|ruby)/.test(style.display);

  // The text inside an element, without what is in fields. read(node) gives each text.
  function textIn(element, read) {
    let result = "";
    for (const child of childrenOf(element)) {
      if (child.nodeType === Node.TEXT_NODE) result += read(child);
      if (child.nodeType !== Node.ELEMENT_NODE || SKIP.test(tagOf(child)) || isPrivate(kindOf(child))) continue;
      const style = styleOf(child);
      if (style.display === "none") continue;
      const gap = isInline(style) && style.display !== "inline-block" && tagOf(child) !== "br" ? "" : " ";
      result += gap + textIn(child, read) + gap;
    }
    return result;
  }

  const seenName = (element) => {
    const name = tidy(textIn(element, seenText));
    return name === "…" ? "" : name;
  };
  const fullText = (element) => tidy(textIn(element, (node) => node.data));

  // A text that is hidden on the screen, but not one that is above or below it.
  function nearText(node) {
    const range = document.createRange();
    range.selectNodeContents(node);
    const { top, bottom } = range.getBoundingClientRect();
    return bottom >= 0 && top <= innerHeight ? node.data : "";
  }

  function labelledBy(element) {
    const ids = (element.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean);
    const root = element.getRootNode();
    return tidy(
      ids
        .map((id) => root.getElementById?.(id))
        .filter((label) => label && label !== element && !isPrivate(kindOf(label)))
        .map(fullText)
        .join(" "),
    );
  }

  const attribute = (element, ...names) => {
    for (const name of names) {
      const value = tidy(element.getAttribute(name) ?? "");
      if (value && !/^(true|false|null|undefined)$/.test(value)) return value; // A mistake of the site.
    }
    return "";
  };

  function altIn(element) {
    for (const image of element.querySelectorAll("img[alt], svg, [role=img]")) {
      const name = attribute(image, "alt", "aria-label") || tidy(image.querySelector("title")?.textContent ?? "");
      if (name) return name;
    }
    return "";
  }

  function nameOf(element, kind) {
    const isInput = tagOf(element) === "input";
    if (kind === "button" || kind === "link") {
      if (isInput) {
        const usual = { submit: "Submit", reset: "Reset" }[element.type] ?? "";
        return (element.type !== "image" && tidy(element.value)) || attribute(element, "aria-label", "title", "alt") || usual;
      }
      // The full text is last: some buttons have a text only for screen readers.
      return (
        seenName(element) || attribute(element, "aria-label") || labelledBy(element) ||
        attribute(element, "title", "alt") || altIn(element) || tidy(textIn(element, nearText))
      );
    }
    if (isPrivate(kind) || CHECK_ROLES[kind]) {
      const labels = tidy([...(element.labels ?? [])].map(fullText).join(" "));
      // The text of a dropdown is the choice of the user, so it is not a label.
      const own = !isInput && CHECK_ROLES[kind] ? fullText(element) : "";
      return (
        labels || labelledBy(element) || attribute(element, "aria-label") || own ||
        attribute(element, "placeholder", "aria-placeholder", "title")
      );
    }
    return (
      attribute(element, "alt", "aria-label") || labelledBy(element) || attribute(element, "title") ||
      tidy([...element.children].find((child) => tagOf(child) === "title")?.textContent ?? "")
    );
  }

  const quote = (kind, name) => (name ? `${kind} "${shorten(name)}"` : `${kind} without a label`);

  function isFilled(element) {
    if (element.isContentEditable || !("value" in element)) {
      return fieldText(element).trim() !== "" || element.querySelector("img") !== null;
    }
    // Chrome hides a password that it filled in until the first click.
    return element.value !== "" || element.validity?.badInput === true || element.matches(":autofill");
  }

  // Used only to see if there is any text.
  const fieldText = (element) =>
    (element.shadowRoot ?? element).textContent.replace(/[\u200B-\u200D\u2060\uFEFF]/g, "");

  function stateOf(element, kind) {
    const is = (name) => element.getAttribute(name) === "true";
    if (kind === "field") return isFilled(element) ? ": filled in" : ": empty";
    if (CHECK_ROLES[kind]) {
      return (tagOf(element) === "input" ? element.checked : is("aria-checked")) ? ": on" : ": off";
    }
    if (kind !== "button") return "";
    const current = element.getAttribute("aria-current");
    return [
      (element.matches(":disabled") || is("aria-disabled")) && ", disabled",
      (is("aria-pressed") || is("aria-selected") || is("aria-checked") || (current && current !== "false")) && ", selected",
      (is("aria-expanded") || (tagOf(element) === "summary" && element.parentElement?.open)) && ", open",
    ]
      .filter(Boolean)
      .join("");
  }

  // ---- The description of the screen

  // The label that is the visible part of a checkbox or a radio button. Many sites
  // hide the real one.
  function isControlSeen(element, kind) {
    if (isSeen(element)) return true;
    return Boolean(CHECK_ROLES[kind]) && [...(element.labels ?? [])].some(isSeen);
  }

  function describeControl(element, kind, lastClicked) {
    const mark = element === lastClicked ? ", last clicked" : "";
    if (kind === "button" || kind === "link") {
      if (!seenName(element) && !isSeen(element)) return "";
      const name = nameOf(element, kind);
      if (kind === "button") return `[${quote("button", name)}${stateOf(element, kind)}${mark}]`;
      if (name) return `[${shorten(name)}${mark}]`;
      return element.querySelector("img, svg") ? `[link without a label${mark}]` : "";
    }
    if (!isControlSeen(element, kind)) return "";
    if (isPrivate(kind) || CHECK_ROLES[kind]) {
      return `[${quote(kind, nameOf(element, kind))}${stateOf(element, kind)}${mark}]`;
    }
    const name = nameOf(element, kind);
    const { width, height } = element.getBoundingClientRect();
    if (kind === "image" && !name && (width < SMALL || height < SMALL)) return "";
    let host = "";
    if (kind === "iframe") host = /^https?:/.test(element.src) ? ` from ${new URL(element.src).host}` : "";
    return `[${quote(kind, name)}${host}]`;
  }

  function headingLevel(element) {
    const [, level] = /^h([1-6])$/.exec(tagOf(element)) ?? [];
    if (level && !roleOf(element)) return Number(level);
    if (roleOf(element) !== "heading") return 0;
    return Math.min(6, Math.max(1, Number(element.getAttribute("aria-level") ?? level) || 2));
  }

  // A label that says the same as its control, which is in the list too.
  function isRepeatedLabel(element) {
    const { control } = element;
    if (!control || element.querySelector("a[href]")) return false;
    const kind = kindOf(control);
    return kind !== "button" && isControlSeen(control, kind) && nameOf(control, kind) === fullText(element);
  }

  function isCell(element) {
    return /^(td|th)$/.test(tagOf(element)) || CELL_ROLES.test(roleOf(element));
  }

  // A cell of a table with data stays on one line. Some old pages use a table for the
  // whole layout.
  const isDataCell = (element) =>
    !element.querySelector("table, ul, ol, form, h1, h2, h3") && element.textContent.length < 300;

  // numbers has the elements that the user marked. See marker.js.
  function describeScreen(lastClicked, numbers) {
    const lines = [];
    let line = "";
    let prefix = ""; // For the next text, such as "- ".
    let size = 0;

    function endLine() {
      const text = tidy(line.replaceAll("][", "] [")).replace(/^(\|\s*)+|(\s*\|)+$/g, "").replace(/\|(\s*\|)+/g, "|");
      if (/[^…|\s]/.test(text)) {
        lines.push(prefix + text);
        size += prefix.length + text.length + 1;
        prefix = "";
      }
      line = "";
    }

    function walk(node, { keepsLines, cells }) {
      if (size > MAX_SCREEN) return;
      if (node.nodeType === Node.TEXT_NODE) {
        const text = seenText(node);
        if (!keepsLines || !text.includes("\n") || !/^(pre|break-spaces)/.test(styleOf(parentOf(node)).whiteSpace)) {
          line += text;
          return;
        }
        const [first, ...others] = text.split("\n");
        line += first;
        for (const other of others) {
          endLine();
          line = other;
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || SKIP.test(tagOf(node))) return;
      const style = styleOf(node);
      if (style.display === "none") return;
      if (tagOf(node) === "br") return keepsLines ? endLine() : void (line += " ");

      const isBlock = keepsLines && !isInline(style);
      const cell = isCell(node);
      const isRow = tagOf(node) === "tr" || roleOf(node) === "row";
      if (cell && cells && keepsLines) {
        if (cells.count++ > 0 && tidy(line)) line += " | ";
      } else if (isBlock) endLine();
      else if (!isInline(style) || style.display === "inline-block") line += " ";

      const before = prefix;
      const count = lines.length;
      const isItem = tagOf(node) === "li" || roleOf(node) === "listitem";
      // The heading can be inside of a link.
      const kind = kindOf(node);
      const heading = kind === "link" ? node.querySelector(HEADINGS) : node;
      const level = heading ? headingLevel(heading) : 0;
      const isOwnLine = keepsLines && kind === "link" && level > 0;
      if (isOwnLine) endLine();
      if (isBlock && isItem) prefix += "- ";
      if (keepsLines && level && !prefix.includes("#")) prefix += `${"#".repeat(level)} `;

      const holdsControls = (kind === "button" || kind === "link") && node.querySelector(CONTROLS) !== null;
      if (kind === "hidden") return;
      if (kind && !holdsControls) {
        const text = describeControl(node, kind, lastClicked);
        if (text) line += kind === "link" ? text : ` ${text} `;
      } else if (tagOf(node) === "label" && isRepeatedLabel(node)) {
        if (node.contains(node.control)) walk(node.control, { keepsLines: false });
      } else {
        const inside = {
          keepsLines: keepsLines && !(cell && cells && isDataCell(node)),
          cells: isRow ? { count: 0 } : cell ? null : cells,
        };
        for (const child of childrenOf(node)) walk(child, inside);
      }

      const number = numbers.get(node);
      if (number) {
        // Its own text can be on the last line already.
        if (tidy(line) || lines.length === count) line += ` (mark ${number}) `;
        else lines.push(`${lines.pop()} (mark ${number})`);
      }

      if (isOwnLine || (isBlock && !(cell && cells))) endLine();
      else if (!isInline(style) || style.display === "inline-block") line += " ";
      if (lines.length === count && !tidy(line)) prefix = before; // Nothing used it.
    }

    walk(document.body ?? document.documentElement, { keepsLines: true, cells: null });
    endLine();
    const text = lines.join("\n");
    return text.length > MAX_SCREEN ? text.slice(0, MAX_SCREEN - CUT_SHORT.length).trimEnd() + CUT_SHORT : text;
  }

  // ---- The other lines

  // The selected text, without any text in a field.
  function selectedText() {
    const selection = getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return "";
    const range = selection.getRangeAt(0);
    const root = range.commonAncestorContainer;
    const isFree = (element) => {
      for (let at = element; at; at = parentOf(at)) if (isPrivate(kindOf(at))) return false;
      return isShown(element);
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let text = "";
    let lastBlock = null;
    for (let node = root.nodeType === Node.TEXT_NODE ? root : walker.nextNode(); node; node = walker.nextNode()) {
      if (!range.intersectsNode(node)) continue;
      const element = parentOf(node);
      if (!element || SKIP.test(tagOf(element)) || !isFree(element)) continue;
      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : node.length;
      let block = element;
      while (parentOf(block) && isInline(styleOf(block))) block = parentOf(block);
      if (lastBlock && block !== lastBlock) text += "\n";
      lastBlock = block;
      text += node.data.slice(start, end).replace(/\s+/g, " ");
      if (text.length > 4 * MAX_SELECTION) break;
    }
    return shorten(text.replace(/ *\n\s*/g, "\n").trim(), MAX_SELECTION);
  }

  function scrolledPercent() {
    const percent = ({ scrollTop, scrollHeight, clientHeight }) =>
      scrollHeight - clientHeight > 1 ? Math.round((100 * Math.abs(scrollTop)) / (scrollHeight - clientHeight)) : null;
    const page = percent(document.scrollingElement ?? document.documentElement);
    if (page !== null) return Math.min(100, page);
    // Some apps scroll a large part of the page, not the page.
    for (const element of elementsAt(innerWidth / 2, innerHeight / 2)) {
      const isLarge = element.clientWidth * element.clientHeight > (innerWidth * innerHeight) / 2;
      if (isLarge && /auto|scroll/.test(styleOf(element).overflowY) && percent(element) !== null) return percent(element);
    }
    return null;
  }

  // ---- What the user marked. See marker.js.

  // The visible texts inside of an area, without any text in a field.
  function textInArea(root, area) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const parts = [];
    for (let node = walker.nextNode(); node && parts.length < 60; node = walker.nextNode()) {
      const element = parentOf(node);
      if (!node.data.trim() || !element || SKIP.test(tagOf(element)) || !isShown(element)) continue;
      let isTyped = false;
      for (let at = element; at && !isTyped; at = parentOf(at)) isTyped = isPrivate(kindOf(at));
      if (isTyped) continue;
      range.selectNodeContents(node);
      const { left, right, top, bottom, width } = range.getBoundingClientRect();
      const x = (left + right) / 2;
      const y = (top + bottom) / 2;
      if (width > 0 && x >= area.left && x <= area.right && y >= area.top && y <= area.bottom) parts.push(node.data);
    }
    return tidy(parts.join(" "));
  }

  // Such as "button#save.primary", so that a developer finds it in the code.
  function shortSelector(element) {
    const id = element.id ? `#${element.id}` : "";
    const classes = [...element.classList].slice(0, 2).map((name) => `.${name}`).join("");
    return shorten(tagOf(element) + id + classes, 80);
  }

  function describeMark({ element, area, isElement, note }) {
    const size = `${Math.round(area.width)} × ${Math.round(area.height)} px`;
    // The click can be on a part inside of a button.
    const control = isElement ? findControl(element) : null;
    const main = control?.element ?? element;
    let what;
    if (control) what = quote(control.kind, nameOf(control.element, control.kind));
    else {
      const kind = isElement ? kindOf(element) : null;
      const words = kind ? nameOf(element, kind) : textInArea(element, area);
      if (kind) what = quote(kind, words);
      else what = words ? `${isElement ? "text" : "area with"} "${shorten(words, 200)}"` : "area without text";
    }
    return { what, where: `${isElement ? "" : "in "}${shortSelector(main)}, ${size}`, note };
  }

  // clickId says which click is the last one of the tab. It can be on another page.
  function describe(clickId) {
    styles.clear();
    const marker = globalThis.browserBullMarker;
    const marked = marker?.list() ?? [];
    marker?.setHidden(true); // It covers the page.
    try {
      const element = clicked && clicked.id === clickId ? clicked.element.deref() : null;
      const marks = marked.map(describeMark);
      const numbers = new Map();
      marked.forEach(({ element: at, isElement }, index) => {
        if (!isElement) return;
        const main = findControl(at)?.element ?? at;
        numbers.set(main, numbers.has(main) ? `${numbers.get(main)}, ${index + 1}` : index + 1);
      });
      return { scrolled: scrolledPercent(), selected: selectedText(), screen: describeScreen(element, numbers), marks };
    } finally {
      marker?.setHidden(false);
      styles.clear();
    }
  }

  // ---- The last click

  function headingBefore(element) {
    const box = element.closest("dialog, [role=dialog], [role=alertdialog]");
    for (let at = element; at; at = at.getRootNode().host) {
      const headings = [...(box ?? at.getRootNode()).querySelectorAll(HEADINGS)].reverse();
      const heading = headings.find(
        (one) =>
          !one.contains(at) && !at.contains(one) && !one.isContentEditable && isShown(one) &&
          one.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_FOLLOWING && fullText(one),
      );
      if (heading) return shorten(fullText(heading));
      if (box) return "";
    }
    return "";
  }

  function findControl(target) {
    let found = null;
    for (let at = target; at; at = parentOf(at)) {
      const kind = kindOf(at);
      // A field wins from a link that the user wrote in it.
      if (kind === "field") found = { element: at, kind };
      else if (!found && (kind === "button" || kind === "link" || kind === "dropdown" || CHECK_ROLES[kind])) {
        found = { element: at, kind };
      }
    }
    return found;
  }

  function onClick(event) {
    if (!chrome.runtime?.id) return stop(); // The extension was updated or removed.
    // A click on the marker is not a click on the page.
    if (!event.isTrusted || event.target.hasAttribute?.("data-enhanced-browser-marker")) return;
    styles.clear();
    try {
      const [target] = event.composedPath();
      const control = target instanceof Element ? findControl(target) : null;
      if (!control) return;
      const heading = headingBefore(control.element);
      const text = quote(control.kind, nameOf(control.element, control.kind));
      clicked = { id: crypto.randomUUID?.() ?? String(Math.random()), element: new WeakRef(control.element) };
      const pageClick = {
        id: clicked.id,
        text: heading ? `${text}, under the heading "${heading}"` : text,
        address: window === top ? location.href : null, // A frame does not know the page.
      };
      chrome.runtime.sendMessage({ pageClick }).catch(() => {});
    } catch {
      // A strange page must not break the click.
    } finally {
      styles.clear();
    }
  }

  // Not a Chrome shortcut, because Chrome lets an extension suggest only four. It also
  // works in a field, because a form is a good reason to ask for help.
  function onKey(event) {
    if (!chrome.runtime?.id) return stop();
    if (event.code !== "KeyC" || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
    if (!event.isTrusted) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) chrome.runtime.sendMessage({ copyForAi: true }).catch(() => {});
  }

  const stop = () => controller.abort();
  addEventListener("click", onClick, { capture: true, signal });
  addEventListener("keydown", onKey, { capture: true, signal });
  globalThis.browserBullPageText = { describe, stop };
})();
