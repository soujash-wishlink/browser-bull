// The Copy screen text row of the panel. The panel can use the clipboard itself.
import { COPY_FAILED, countTokens, describePage, NotReadable, NOTICE_MS } from "./ai-text.js";

export function setUpAiRow(getPage) {
  const button = document.getElementById("ai");
  const note = button.querySelector(".note");
  let timer = null;

  button.addEventListener("click", async () => {
    button.disabled = true;
    button.classList.remove("done");
    clearTimeout(timer);
    try {
      const text = await describePage(getPage());
      await navigator.clipboard.writeText(text);
      note.textContent = `Copied, ${countTokens(text).toLocaleString("en")} tokens`;
      button.classList.add("done");
    } catch (error) {
      note.textContent = error instanceof NotReadable ? error.message : COPY_FAILED;
    } finally {
      button.disabled = false;
      timer = setTimeout(() => {
        note.textContent = "";
        button.classList.remove("done");
      }, NOTICE_MS);
    }
  });
}
