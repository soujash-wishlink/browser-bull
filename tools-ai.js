// The Copy for AI button of the panel. The panel can use the clipboard itself.
import { COPY_FAILED, countTokens, describePage, NotReadable, NOTICE_MS } from "./ai-text.js";

export function setUpAiRow(getPage) {
  const button = document.getElementById("ai");
  const status = document.getElementById("ai-status");
  const note = status.textContent;
  let timer = null;

  button.addEventListener("click", async () => {
    button.disabled = true;
    button.classList.remove("done");
    clearTimeout(timer);
    try {
      const text = await describePage(getPage());
      await navigator.clipboard.writeText(text);
      status.textContent = `Copied, ${countTokens(text).toLocaleString("en")} tokens`;
      button.classList.add("done");
    } catch (error) {
      status.textContent = error instanceof NotReadable ? error.message : COPY_FAILED;
    } finally {
      button.disabled = false;
      timer = setTimeout(() => {
        status.textContent = note;
        button.classList.remove("done");
      }, NOTICE_MS);
    }
  });
}
