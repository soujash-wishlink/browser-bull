// The Slow APIs card of the panel. See slow.js.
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

// Returns show(page), which shows the choice of another tab.
export function setUpSlowRow() {
  let page = {};
  let current = "";
  const ask = (choice) => chrome.runtime.sendMessage({ slow: { tabId: page.id, choice } });

  function draw() {
    const [, label] = CHOICES.find(([choice]) => choice === current) ?? [];
    if (!label) line.textContent = "Slow APIs";
    else line.textContent = current === "fail" ? "Calls fail" : `Waits ${label}`;
    button.classList.toggle("running", Boolean(current));
    button.title = current ? "Stop it" : "Slow down the API calls of this tab";
    for (const pick of box.children) {
      pick.setAttribute("aria-pressed", pick.value === current);
    }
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

  return async (next) => {
    const isOther = next.id !== page.id;
    page = next;
    const isWeb = /^https?:/.test(page.url);
    const result = isWeb ? await ask() : "";
    if (page !== next) return;
    current = result ?? "";
    button.disabled = !isWeb;
    if (isOther) box.hidden = !current;
    draw();
  };
}
