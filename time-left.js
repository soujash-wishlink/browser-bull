// Guesses how long a task still takes, from its percent so far.
const MIN_MS = 1500; // Before this, a guess jumps too much.

export function createTimer() {
  let first = null; // { time, percent }
  let last = 0;

  // Returns the seconds that are left, or undefined if it does not know yet.
  return (percent, now) => {
    // A much lower percent is a new step, such as the sound after the picture.
    if (typeof percent !== "number" || first === null || percent < last - 5) {
      first = typeof percent === "number" ? { time: now, percent } : null;
      last = percent ?? 0;
      return undefined;
    }
    last = Math.max(last, percent);
    const done = percent - first.percent;
    if (now - first.time < MIN_MS || done < 1) return undefined;
    return ((100 - percent) * (now - first.time)) / done / 1000;
  };
}

export function formatLeft(seconds) {
  if (seconds === undefined) return "";
  if (seconds < 5) return "Almost done";
  if (seconds < 55) return `${Math.ceil(seconds / 5) * 5} sec left`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} min left`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min left`;
}
