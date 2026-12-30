// The Full page screenshot row of the panel. See screenshot.js.
import { NOTICE_MS } from "./ai-text.js";

export function setUpScreenshotRow(getPage) {
  const button = document.getElementById("screenshot");
  const line = document.getElementById("screenshot-status");
  const row = document.getElementById("screenshot-row");
  const note = line.textContent;
  let isRunning = false;
  let timer = null;

  function draw() {
    const isWeb = /^https?:/.test(getPage().url);
    button.disabled = !isRunning && !isWeb;
    button.textContent = isRunning ? "Stop" : "Save";
    row.classList.toggle("unlikely", button.disabled);
  }

  function show({ windowId, running, text }) {
    if (windowId !== getPage().windowId) return;
    isRunning = running;
    clearTimeout(timer);
    line.textContent = line.title = text;
    if (!running) timer = setTimeout(() => (line.textContent = line.title = note), NOTICE_MS);
    draw();
  }

  chrome.runtime.onMessage.addListener(({ screenshotState }) => {
    if (screenshotState) show(screenshotState);
  });
  button.addEventListener("click", () => {
    chrome.runtime.sendMessage({ screenshot: isRunning ? "stop" : getPage().id });
  });
  // One can run already, for example from the key.
  chrome.runtime.sendMessage({ screenshot: "state" }).then((state) => state && show(state));
  return draw;
}
