// The Screenshot page row of the panel. See screenshot.js.
import { NOTICE_MS } from "./ai-text.js";

export function setUpScreenshotButton(getPage) {
  const button = document.getElementById("screenshot");
  const note = button.querySelector(".note");
  let isRunning = false;
  let timer = null;

  function draw(text = "", isDone = false) {
    note.textContent = button.title = text;
    button.classList.toggle("done", isDone);
    button.disabled = !isRunning && !/^https?:/.test(getPage().url);
  }

  function show({ windowId, running, text }) {
    if (windowId !== getPage().windowId) return;
    isRunning = running;
    clearTimeout(timer);
    if (running) return draw(`${text} · Stop`);
    draw(text, /^(Copied|Saved)/.test(text));
    timer = setTimeout(draw, NOTICE_MS);
  }

  chrome.runtime.onMessage.addListener(({ screenshotState }) => {
    if (screenshotState) show(screenshotState);
  });
  button.addEventListener("click", () => {
    chrome.runtime.sendMessage({ screenshot: isRunning ? "stop" : getPage().id });
  });
  // One can run already, for example from the key.
  chrome.runtime.sendMessage({ screenshot: "state" }).then((state) => state && show(state));
  // For another page. A running one, or its result, stays as it is.
  return () => {
    if (!note.textContent) draw();
  };
}
