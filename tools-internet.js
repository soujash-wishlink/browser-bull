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
const LABELS = [
  "Status", "Delay", "IPv4 address", "IPv6 address", "Provider", "Country", "Nearest server", "Cloudflare WARP",
];

// Returns show(page), which shows the details of another page while the row is open.
export function setUpInternetRow() {
  let page = {};
  let connection = new Map(); // Label to value. Without a value, it is not there yet.
  let pageLines = null;
  let last = 0;

  function drawList(id, lines) {
    byId(id).replaceChildren(
      ...lines.flatMap(([label, value]) => {
        const name = document.createElement("dt");
        const text = document.createElement("dd");
        name.textContent = label;
        text.textContent = text.title = value ?? "Unknown";
        return [name, text];
      }),
    );
  }

  function drawConnection(isDone) {
    const labels = isDone ? [...connection.keys()] : LABELS;
    drawList("internet-connection", labels.map((label) => [label, connection.has(label) ? connection.get(label) : "…"]));
  }

  async function readConnection() {
    const turn = ++last;
    connection = new Map();
    copy.disabled = again.disabled = true;
    status.textContent = "Looking…";
    drawConnection(false);
    await describeConnection((label, value) => {
      if (turn !== last) return;
      connection.set(label, value);
      drawConnection(false);
    }).catch((error) => console.log("Internet details failed:", error));
    if (turn !== last) return;
    drawConnection(true);
    copy.disabled = again.disabled = false;
    status.textContent = note;
  }

  async function readPage() {
    const from = page;
    const lines = await describePage(from);
    if (from !== page) return; // The user is in another tab now.
    pageLines = lines;
    byId("internet-page-title").textContent = lines ? new URL(from.url).hostname : "This page";
    drawList("internet-page", lines ?? [["Details", "Not for this page"]]);
  }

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
    const write = (lines) => lines.map(([label, value]) => `${label}: ${value ?? "Unknown"}`).join("\n");
    let text = `Internet connection\n${write([...connection])}`;
    if (pageLines) text += `\n\nPage: ${cleanAddress(page.url)}\n${write(pageLines)}`;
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
