// The part of the screenshot tool that runs in the page. It scrolls the page and
// hides what would repeat, and puts everything back at the end.
(() => {
  const MARK = "data-browser-bull";
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const painted = () =>
    new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  const root = document.scrollingElement ?? document.documentElement;
  const scroller = findScroller();
  const inner = scroller !== root;
  const before = { x: scroller.scrollLeft, y: scroller.scrollTop };
  const marked = new Set();

  // Most pages scroll as a whole. In apps such as Gmail, a part inside scrolls.
  function findScroller() {
    if (root.scrollHeight > innerHeight + 10) return root;
    let best = root;
    let bestArea = 0.3 * innerWidth * innerHeight;
    for (const element of document.querySelectorAll("*")) {
      if (element.scrollHeight <= element.clientHeight + 10) continue;
      const area = element.clientWidth * element.clientHeight;
      if (area <= bestArea) continue;
      if (!/auto|scroll|overlay/.test(getComputedStyle(element).overflowY)) continue;
      best = element;
      bestArea = area;
    }
    return best;
  }

  function mark(element, value) {
    element.setAttribute(MARK, value);
    marked.add(element);
  }

  // Bars that stay on the screen would show again in every part. A bar at the top
  // stays in the first part only. A sticky bar goes to its own place in the page.
  function hideRepeats(first) {
    for (const element of document.querySelectorAll("*")) {
      const { position } = getComputedStyle(element);
      if (position === "sticky") mark(element, "sticky");
      if (position !== "fixed" || element.contains(scroller)) continue;
      const box = element.getBoundingClientRect();
      const cover = box.width >= innerWidth * 0.9 && box.height >= innerHeight * 0.9;
      const top = box.top < innerHeight / 2 && box.height < innerHeight / 2;
      if (!cover && !(first && top)) mark(element, "fixed");
    }
  }

  function measure() {
    const box = inner ? scroller.getBoundingClientRect() : { left: 0, top: 0 };
    const left = Math.max(0, inner ? box.left + scroller.clientLeft : 0);
    const top = Math.max(0, inner ? box.top + scroller.clientTop : 0);
    return {
      view: innerWidth,
      area: { left, top, height: Math.min(scroller.clientHeight, innerHeight - top) },
      width: Math.min(scroller.clientWidth, innerWidth - left),
      height: Math.max(scroller.scrollHeight, scroller.clientHeight),
    };
  }

  globalThis.browserBullScreenshot = {
    // Scrolls down once, so that pictures that load late are there.
    async load(maxHeight) {
      const { area, height } = measure();
      const end = Math.min(height, maxHeight);
      for (let y = 0; y < end; y += area.height) {
        scroller.scrollTo({ left: 0, top: y, behavior: "instant" });
        await pause(120);
      }
      scroller.scrollTo({ left: 0, top: 0, behavior: "instant" });
      const waiting = [...document.images].filter((image) => !image.complete);
      const loaded = waiting.map((image) => image.decode().catch(() => {}));
      await Promise.race([Promise.all(loaded), pause(3000)]);
      return measure();
    },

    async scroll(y, first) {
      scroller.scrollTo({ left: 0, top: y, behavior: "instant" });
      await painted();
      hideRepeats(first);
      await painted();
      await pause(50);
      return scroller.scrollTop;
    },

    finish() {
      for (const element of marked) element.removeAttribute(MARK);
      scroller.scrollTo({ left: before.x, top: before.y, behavior: "instant" });
      delete globalThis.browserBullScreenshot;
    },
  };
})();
