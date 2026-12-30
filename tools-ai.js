// The Copy for AI row of the panel. The panel can use the clipboard itself.
import { COPY_FAILED, countTokens, describePage, formatCopied, NotReadable, NOTICE_MS } from "./ai-text.js";

export function setUpAiRow(getPage) {
  const button = document.getElementById("ai");
  const status = document.getElementById("ai-status");
  const note = status.textContent;
  let timer = null;

  button.addEventListener("click", async () => {
    button.disabled = true;
    clearTimeout(timer);
    try {
      const text = await describePage(getPage());
      await navigator.clipboard.writeText(text);
      status.textContent = formatCopied(countTokens(text));
    } catch (error) {
      status.textContent = error instanceof NotReadable ? error.message : COPY_FAILED;
    } finally {
      button.disabled = false;
      timer = setTimeout(() => (status.textContent = note), NOTICE_MS);
    }
  });
}
