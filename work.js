// Runs in every page and notices if the user typed or changed something there, so
// that Close duplicates can keep that tab. It answers only yes or no. The text
// stays in the page.
(() => {
  if (globalThis.browserBullHasWork) return;

  const NOT_TEXT = /^(button|submit|reset|image|range|hidden|search|color)$/;
  const edits = new Map(); // Element to { page, filled } at the last change.
  const page = () => location.href.split("#")[0];

  // Text in a search box is not work.
  function isSearch(element) {
    return (
      element.closest('[role="search"], [role="searchbox"], search') !== null ||
      /^(q|query|search|search_query)$/i.test(element.getAttribute("name") ?? "")
    );
  }

  function isFilled(element) {
    if (element.isContentEditable) return element.textContent.trim() !== "";
    if (element.type === "checkbox" || element.type === "radio") {
      return element.checked !== element.defaultChecked;
    }
    if (element.type === "file") return element.files.length > 0;
    return element.value !== "";
  }

  function note(element) {
    edits.set(element, { page: page(), filled: isFilled(element) });
  }

  function onChange(event) {
    // Chrome also fills in passwords by itself, before the user does anything.
    if (!event.isTrusted || !navigator.userActivation.hasBeenActive) return;
    let element = event.composedPath()[0];
    if (!(element instanceof Element)) element = element.parentElement;
    if (element?.isContentEditable) {
      while (element.parentElement?.isContentEditable) element = element.parentElement;
    } else if (!element?.matches("input, textarea, select") || NOT_TEXT.test(element.type)) return;
    if (!isSearch(element)) note(element);
  }

  // Text from before this script: Chrome puts it back after a restart or an Undo.
  function noteOldText() {
    for (const area of document.querySelectorAll("textarea")) {
      if (area.value !== "" && area.value !== area.defaultValue && !isSearch(area)) note(area);
    }
  }

  globalThis.browserBullHasWork = () => {
    for (const [element, { page: where, filled }] of edits) {
      // An editor that is gone counts while the page is the same, to be safe.
      if (element.isConnected ? isFilled(element) : filled && where === page()) return true;
    }
    return false;
  };

  addEventListener("input", onChange, true);
  addEventListener("change", onChange, true);
  if (document.readyState === "complete") noteOldText();
  else addEventListener("load", () => setTimeout(noteOldText, 0), { once: true });
})();
