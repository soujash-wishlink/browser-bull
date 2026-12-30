// What the download button in the player shows for a state of the video task. The panel makes
// its own view of the same state. See player-button.js.
import { findBest, formatKind, formatSize } from "./size.js";

// Returns { step, text, percent, choices, best, action, label }. The step is "idle", "busy",
// "choose" or "end". The action, if any, is for the button with the label.
export function describeForPlayer(state, pageUrl) {
  if (!state || (!state.running && state.url !== pageUrl)) return { step: "idle" };
  const { running, url, choices, percent, id, other } = state;
  const text = state.text?.replace("video below", "video in the tools"); // That row is not in the player.
  if (running && choices) {
    if (url !== pageUrl) return { step: "idle" }; // The sizes of another video.
    const names = choices.map((choice) => ({ name: formatKind(choice), size: formatSize(choice) }));
    return { step: "choose", text, choices: names, best: Math.max(0, findBest(choices)) };
  }
  if (running) return { step: "busy", text, percent: typeof percent === "number" ? Math.floor(percent) : null };
  if (id) return { step: "end", text, action: "show", label: "Open" };
  if (other) return { step: "end", text, action: other, label: other === "update" ? "Update" : "Get" };
  return { step: "end", text, action: "start", label: "Try again" };
}
