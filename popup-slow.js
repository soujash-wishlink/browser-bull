// The Slow APIs row of the popup. See slow.js.
const CHOICES = [
  ["1", "1 sec"],
  ["3", "3 sec"],
  ["10", "10 sec"],
  ["fail", "Fail"],
];
const byId = (id) => document.getElementById(id);
const button = byId("slow");
const line = byId("slow-status");
const box = byId("slow-choices");
const NOTE = "Only in this tab";

export async function setUpSlowRow(page) {
  const { id: tabId, url } = await page;
  if (!/^https?:/.test(url)) {
    button.disabled = true;
    byId("slow-row").classList.add("unlikely");
    return;
  }
  const ask = (choice) => chrome.runtime.sendMessage({ slow: { tabId, choice } });
  let current = await ask();

  function draw() {
    const [, label] = CHOICES.find(([choice]) => choice === current) ?? [];
    if (!label) line.textContent = NOTE;
    else line.textContent = current === "fail" ? "Every call fails" : `Every call waits ${label}`;
    // For the closed Developer line, so that a slow tab is not a surprise.
    byId("slow-note").textContent = current ? `Slow APIs: ${label.toLowerCase()}` : "";
    button.textContent = current ? "Stop" : "Set";
    if (current) box.hidden = false;
    for (const pick of box.children) {
      pick.setAttribute("aria-pressed", pick.value === current);
    }
  }

  async function set(choice) {
    const result = await ask(choice);
    if (result === null) line.textContent = "Not possible on this page";
    else {
      current = result;
      draw();
    }
  }

  box.append(
    ...CHOICES.map(([value, textContent]) => {
      const pick = Object.assign(document.createElement("button"), { type: "button", value, textContent });
      pick.addEventListener("click", () => set(value));
      return pick;
    }),
  );
  button.addEventListener("click", () => {
    if (current) {
      box.hidden = true;
      set("");
    } else box.hidden = !box.hidden;
  });
  draw();
}
