// The Record video row of the popup: plays the video of the page fast and records it.
import { shortError } from "./errors.js";
import { showNotice } from "./notice.js";
import { SPEEDS, findRecordable, record } from "./record.js";
import { PLAYER, PROTECTED, createSaver, findConflict } from "./saver.js";

const saverOf = createSaver("record", { start });

async function start(tab) {
  const saver = saverOf(tab.id);
  if (saver.port) return;
  const text = findConflict(PLAYER, saver);
  if (text) return saver.task.set({ running: false, url: tab.url, text });
  const { port, isMine, say, end } = saver.open(tab, null); // It does not play yet.
  say({ text: "Starting…" });
  port.onMessage.addListener(({ file, id, error }) => {
    if (error) console.log("Recording failed:", error);
    end(error ? { text: shortError(error) } : { file, id, text: "Saved to Downloads" });
  });
  try {
    const found = await findRecordable(tab.id);
    if (!isMine()) return;
    if (!found) return end({ text: "No video on this page" });
    if (found.isProtected) return end({ text: PROTECTED });
    const choices = SPEEDS.map((speed) => ({ speed, seconds: found.seconds / speed }));
    const { choice, part } = await new Promise((resolve) => {
      saver.pick = (choice, part) => resolve({ choice, part });
      say({ choices, seconds: found.seconds, text: "2x looks best" });
    });
    if (!isMine()) return;
    saver.pick = null;
    const conflict = findConflict(PLAYER, saver); // Another tab was faster.
    if (conflict) return end({ text: conflict });
    saver.work = PLAYER;
    say({ text: "Starting…" });
    let isFinishing = false;
    const from = { ...found, speed: choices[choice].speed, part };
    const stop = await record(tab, from, port, ({ percent, waiting, finishing, error }) => {
      if (isFinishing) return;
      if (error) return end({ text: error });
      isFinishing = finishing === true;
      if (finishing) say({ percent: null, text: "Finishing…" });
      else if (waiting) say({ text: "Paused, open its tab again" });
      else if (percent !== undefined) say({ percent, text: "Recording" });
    });
    if (!isMine()) return stop(); // Cancelled in the meantime.
    saver.stopPage = stop;
    showNotice(tab.id, "Recording. Keep this tab in front.");
  } catch (error) {
    console.log("Recording failed:", error);
    end({ text: "Reload the page and retry" });
  }
}
