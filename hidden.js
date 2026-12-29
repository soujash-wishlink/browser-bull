// The background worker has no clipboard and cannot make a file from a picture.
// A hidden page of the extension does that. Chrome allows one hidden page, so all
// tools share it, and it closes when the last tool is finished.
let users = 0;
let changing = Promise.resolve();

function update() {
  const before = changing.catch(() => {}); // One failure must not stop the next tool.
  changing = before.then(async () => {
    const open = await chrome.offscreen.hasDocument();
    if (users > 0 && !open) {
      await chrome.offscreen.createDocument({
        url: "hidden.html",
        reasons: ["CLIPBOARD", "BLOBS"],
        justification: "Copy title links and page text, and join the parts of a screenshot.",
      });
    } else if (users === 0 && open) await chrome.offscreen.closeDocument();
  });
  return changing;
}

async function ask(job, data) {
  const { result, error } = await chrome.runtime.sendMessage({ job, data });
  if (error) throw new Error(error);
  return result;
}

// Calls run(ask), where ask(job, data) runs one of the jobs in hidden-page.js.
export async function withHiddenPage(run) {
  users++;
  try {
    await update();
    return await run(ask);
  } finally {
    users--;
    await update().catch((error) => console.log("The hidden page did not close:", error));
  }
}
