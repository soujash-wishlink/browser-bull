// The Slow APIs card of the panel. See slow.js.
import { readMs } from "./slow-time.js";
import { setUpCard } from "./tools-card.js";

const LAST = "slowMs"; // The last time that the user set.
const FIRST_MS = "2000";
const byId = (id) => document.getElementById(id);
const button = byId("slow");
const line = byId("slow-status");
const form = byId("slow-form");
const time = byId("slow-ms");
const fail = byId("slow-fail");
const stop = byId("slow-stop");

// Returns show(page), which shows the choice of another tab.
export function setUpSlowCard() {
  let page = {};
  let current = ""; // Milliseconds as text, "fail", or "" for normal.
  const ask = (choice) => chrome.runtime.sendMessage({ slow: { tabId: page.id, choice } });

  function draw() {
    if (!current) line.textContent = "Off";
    else line.textContent = current === "fail" ? "Every call fails" : `Waits ${current} ms`;
    button.classList.toggle("on", current !== "");
    fail.setAttribute("aria-pressed", current === "fail");
    stop.hidden = !current;
  }

  async function set(choice) {
    const from = page;
    const result = await ask(choice);
    if (from !== page) return; // The user is in another tab now.
    if (result === null) line.textContent = "Not possible";
    else {
      current = result;
      draw();
    }
  }

  async function fillIn() {
    form.classList.remove("wrong");
    const { [LAST]: last } = await chrome.storage.local.get(LAST);
    time.value = readMs(current) ?? last ?? FIRST_MS;
    time.focus();
    time.select();
  }

  const card = setUpCard(button, form, { onOpen: fillIn });
  button.addEventListener("click", card.toggle);
  time.addEventListener("input", () => form.classList.remove("wrong"));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const choice = readMs(time.value);
    form.classList.toggle("wrong", !choice);
    if (!choice) return time.focus();
    chrome.storage.local.set({ [LAST]: choice });
    set(choice);
  });
  fail.addEventListener("click", () => set("fail"));
  stop.addEventListener("click", () => set(""));

  return async (next) => {
    const isOther = next.id !== page.id;
    page = next;
    const isWeb = /^https?:/.test(page.url);
    const result = isWeb ? await ask() : "";
    if (page !== next) return;
    current = result ?? "";
    button.disabled = !isWeb;
    if (isOther) card.show(false);
    draw();
  };
}
