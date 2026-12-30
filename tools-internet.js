// The Internet row of the panel. See internet.js.
import { cleanAddress } from "./address.js";
import { NOTICE_MS } from "./ai-text.js";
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

function drawNumbers(id, numbers) {
  byId(id).replaceChildren(
    ...numbers.map(([label, value]) => {
      const box = create("div", create("b", value ?? "–"), create("span", label));
      box.title = value ? `${label}: ${value}` : "";
      return box;
    }),
  );
}

function drawRows(list, rows) {
  list.replaceChildren(
    ...rows.flatMap(([label, value]) => {
      const text = create("dd", value);
      text.title = value;
      if (label === "Failed" && value !== "None") text.className = "bad";
      return [create("dt", label), text];
    }),
  );
}

function drawBlock(id, rows) {
  const block = byId(id);
  block.hidden = rows.length === 0;
  drawRows(block.querySelector("dl"), rows);
}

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

// Returns show(page), which shows the details of another page while the row is open.
export function setUpInternetRow() {
  let page = {};
  let connection = new Map(); // Label to value. Without a value, it is not there yet.
  let details = null; // Of the page.
  let last = 0;

  function drawConnection() {
    byId("connection-state").textContent = connection.get("Status") ?? "";
    drawNumbers("connection-numbers", NUMBERS.map((label) => [label.replace("Cloudflare ", ""), connection.get(label)]));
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
    drawNumbers("page-numbers", found?.numbers ?? []);
    drawSteps(found?.steps ?? []);
    drawRows(byId("page-rows"), found?.rows ?? []);
    drawBlock("failures", found?.failures ?? []);
    drawBlock("calls", found?.calls ?? []);
  }

  // A request of the page ended while the row is open.
  chrome.runtime.onMessage.addListener(({ pageChanged }) => {
    if (pageChanged === page.id && pageChanged !== undefined && !box.hidden) readPage();
  });

  button.addEventListener("click", () => {
    box.hidden = !box.hidden;
    button.textContent = box.hidden ? "Show" : "Close";
    if (box.hidden) {
      last++; // Late answers do not count.
      status.textContent = note;
      return;
    }
    readConnection();
    readPage();
  });
  again.addEventListener("click", () => {
    readConnection();
    readPage();
  });

  let timer = null;
  copy.addEventListener("click", async () => {
    const write = (lines) =>
      lines.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`).join("\n");
    let text = `Internet connection\nTime: ${new Date().toString()}\n${write([...connection])}`;
    if (details) {
      const { state, numbers, steps, rows, failures, calls } = details;
      const times = steps.map(([label, , time]) => [label, time]);
      text += `\n\nPage: ${cleanAddress(page.url)}\n`;
      text += write([["Answer", state], ...numbers, ...times.slice(0, 3), ...rows]);
      if (failures.length > 0) text += `\n\nFailed requests\n${write(failures)}`;
      if (calls.length > 0) text += `\n\nSlowest API calls\n${write(calls)}`;
    }
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "Couldn't copy";
    }
    clearTimeout(timer);
    timer = setTimeout(() => (copy.textContent = "Copy all"), NOTICE_MS);
  });

  return (next) => {
    page = next;
    if (!box.hidden) readPage();
  };
}
