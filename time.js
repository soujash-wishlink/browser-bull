// Times in a video, as the user types them.

// "1:20" is 80, "1:02:03" is 3723 and "45" is 45. Returns null for other text.
export function parseTime(text) {
  const parts = text.trim().split(":");
  if (parts.length > 3 || !parts.every((part) => /^\d{1,5}$/.test(part))) return null;
  if (parts.slice(1).some((part) => Number(part) > 59)) return null;
  return parts.reduce((seconds, part) => seconds * 60 + Number(part), 0);
}

export function formatTime(seconds) {
  const whole = Math.floor(seconds);
  const parts = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  if (parts[0] === 0) parts.shift();
  return parts.map((part, i) => (i === 0 ? part : String(part).padStart(2, "0"))).join(":");
}

// Reads the two fields. An empty field is the start or the end of the video. Returns
// null for the whole video, and undefined if the times are not possible.
export function readRange(from, to, seconds) {
  const start = from.trim() === "" ? 0 : parseTime(from);
  const end = to.trim() === "" ? (seconds ?? null) : parseTime(to);
  if (start === null || (to.trim() !== "" && end === null)) return undefined;
  if (seconds && start >= seconds) return undefined;
  if (end !== null && start >= end) return undefined;
  if (start === 0 && (end === null || (seconds && end >= seconds))) return null;
  return { start, end: seconds && end >= seconds ? null : end };
}

// The end of a file name, which can't have a colon. The helper does the same.
export function rangeName(range) {
  if (!range) return "";
  const end = range.end === null ? "end" : formatTime(range.end);
  return ` ${formatTime(range.start)}-${end}`.replaceAll(":", ".");
}
