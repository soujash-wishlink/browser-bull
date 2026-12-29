// A hidden page of the extension. The background worker has no clipboard, so it
// sends the text here. This also works on sites that block the clipboard.
chrome.runtime.onMessage.addListener(({ copy }, sender, reply) => {
  if (!copy) return;
  document.addEventListener(
    "copy",
    (event) => {
      event.clipboardData.setData("text/html", copy.html);
      event.clipboardData.setData("text/plain", copy.text);
      event.preventDefault();
    },
    { once: true },
  );
  reply(document.execCommand("copy"));
});
