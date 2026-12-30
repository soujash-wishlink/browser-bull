// The Page errors row of the panel. See page-errors.js.
import { cleanAddress } from "./address.js";
import { setUpCopy } from "./cards.js";
import { formatErrors, writeErrors } from "./errors-text.js";

const byId = (id) => document.getElementById(id);
const button = byId("errors");
const box = byId("errors-details");
const note = byId("errors-note");
const isWeb = ({ url }) => /^https?:/.test(url ?? "");

// Returns show(page) for another page, and getText() for the text of all errors.
export function setUpErrorsRow() {
  let page = {};
  let errors = [];

  function draw(log) {
    const count = log?.count ?? 0;
    note.classList.toggle("bad", count > 0);
    if (!isWeb(page)) note.textContent = "Not for this page";
    else if (!log) note.textContent = "Reload the page to see";
    else note.textContent = count === 0 ? "None" : `${count} ${count === 1 ? "error" : "errors"}`;
    button.disabled = count === 0 && box.hidden;
    byId("errors-copy").disabled = count === 0;
    byId("errors-list").replaceChildren(
      ...errors.map(({ text, place }) => {
        const item = document.createElement("li");
        const line = document.createElement("p");
        line.textContent = line.title = text;
        const where = document.createElement("span");
        where.textContent = place;
        item.append(line, where);
        return item;
      }),
    );
    byId("errors-empty").hidden = errors.length > 0;
  }

  async function read() {
    const from = page;
    const log = isWeb(from) ? await chrome.runtime.sendMessage({ errorsOf: from.id }) : null;
    if (from !== page) return; // The user is in another tab now.
    errors = isWeb(from) ? formatErrors(log, new URL(from.url).hostname) : [];
    draw(log);
  }

  chrome.runtime.onMessage.addListener(({ errorsChanged }) => {
    if (errorsChanged !== undefined && errorsChanged === page.id) read();
  });
  button.addEventListener("click", () => {
    box.hidden = !box.hidden;
    button.textContent = box.hidden ? "Show" : "Close";
    read();
  });
  setUpCopy(byId("errors-copy"), () => `Errors of ${cleanAddress(page.url)}\n${writeErrors(errors)}`);

  return {
    show(next) {
      page = next;
      read();
    },
    getText: () => writeErrors(errors),
  };
}
