// The Internet card of the panel. See internet.js.
import { cleanAddress } from "./address.js";
import { drawBlock, drawNumbers, drawRows, setUpCopy, writeRows } from "./cards.js";
import { setUpCard } from "./tools-card.js";
import { describeConnection, describePage } from "./internet.js";

const byId = (id) => document.getElementById(id);
const button = byId("internet");
const box = byId("internet-details");
const status = byId("internet-status");
const copy = byId("internet-copy");
const again = byId("internet-again");
const note = status.textContent;
const NUMBERS = ["Delay", "Country", "Cloudflare WARP"];
const ROWS = ["Browser", "Jitter", "IPv4 address", "IPv6 address", "Provider", "Nearest server"];

const create = (tag, ...children) => {
  const element = document.createElement(tag);
  element.append(...children);
  return element;
};

// One piece of the bar for each step, from light to dark.
function drawSteps(steps) {
  const box = byId("page-steps");
  box.hidden = steps.length === 0;
  const shade = (index) => (index + 1) / steps.length;
  const piece = (index) => {
    const element = create("i");
    element.style.opacity = shade(index);
    return element;
  };
  box.querySelector(".bar").replaceChildren(
    ...steps.map(([, time], index) => {
      const element = piece(index);
      element.style.flexGrow = time;
      return element;
    }),
  );
  box.querySelector("p").replaceChildren(
    ...steps.map(([label, , text], index) => create("span", piece(index), `${label} ${text}`)),
  );
}

// Returns show(page), which shows the details of another page while the card is open.
export function setUpInternetRow(getErrors) {
  let page = {};
  let connection = new Map(); // Label to value. Without a value, it is not there yet.
  let details = null; // Of the page.
  let last = 0;

  function drawConnection() {
    byId("connection-state").textContent = connection.get("Status") ?? "";
    drawNumbers(byId("connection-numbers"), NUMBERS.map((label) => [label.replace("Cloudflare ", ""), connection.get(label)]));
    // While it looks, the empty lines keep their place.
    const isDone = !again.disabled;
    drawRows(
      byId("connection-rows"),
      ROWS.map((label) => [label.replace(" address", ""), connection.get(label) ?? (isDone ? null : "…")]).filter(
        ([, value]) => value,
      ),
    );
  }

  async function readConnection() {
    const turn = ++last;
    connection = new Map();
    copy.disabled = again.disabled = true;
    status.textContent = "Looking…";
    drawConnection();
    await describeConnection((label, value) => {
      if (turn !== last) return;
      connection.set(label, value);
      drawConnection();
    }).catch((error) => console.log("Internet details failed:", error));
    if (turn !== last) return;
    copy.disabled = again.disabled = false;
    drawConnection();
    status.textContent = note;
  }

  async function readPage() {
    const from = page;
    const found = await describePage(from);
    if (from !== page) return; // The user is in another tab now.
    details = found;
    byId("page-name").textContent = found ? new URL(from.url).hostname : "This page";
    byId("page-state").textContent = found?.state ?? "Not readable";
    byId("page-numbers").hidden = !found;
    drawNumbers(byId("page-numbers"), found?.numbers ?? []);
    drawSteps(found?.steps ?? []);
    drawRows(byId("page-rows"), found?.rows ?? []);
    drawBlock(byId("failures"), found?.failures ?? []);
    drawBlock(byId("calls"), found?.calls ?? []);
  }

  // A request of the page ended while the card is open.
  chrome.runtime.onMessage.addListener(({ pageChanged }) => {
    if (pageChanged === page.id && pageChanged !== undefined && !box.hidden) readPage();
  });

  const card = setUpCard(button, box, {
    onOpen() {
      readConnection();
      readPage();
    },
    onClose() {
      last++; // Late answers do not count.
      status.textContent = note;
    },
  });
  button.addEventListener("click", card.toggle);
  again.addEventListener("click", () => {
    readConnection();
    readPage();
  });

  setUpCopy(copy, () => {
    let text = `Internet connection\nTime: ${new Date().toString()}\n${writeRows([...connection])}`;
    if (!details) return text;
    const { state, numbers, steps, rows, failures, calls } = details;
    const times = steps.map(([label, , time]) => [label, time]);
    text += `\n\nPage: ${cleanAddress(page.url)}\n`;
    text += writeRows([["Answer", state], ...numbers, ...times.slice(0, 3), ...rows]);
    if (failures.length > 0) text += `\n\nFailed requests\n${writeRows(failures)}`;
    if (calls.length > 0) text += `\n\nSlowest API calls\n${writeRows(calls)}`;
    if (getErrors()) text += `\n\nPage errors\n${getErrors()}`;
    return text;
  });

  return (next) => {
    page = next;
    if (!box.hidden) readPage();
  };
}
