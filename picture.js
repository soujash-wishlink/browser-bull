// The limits and the file name of a screenshot.
const MAX_SIDE = 32_000; // Pixels. Many apps cannot open a longer picture.
const MAX_AREA = 120_000_000; // Pixels. This needs about 480 MB of memory.

// How much smaller a picture must be to stay inside the limits. 1 is full size.
export function fitScale(width, height) {
  return Math.min(1, MAX_SIDE / Math.max(width, height), Math.sqrt(MAX_AREA / (width * height)));
}

export function fileName(title, date) {
  const name = title
    .replace(/^\(\d+\+?\)\s*/, "") // An unread count.
    .replace(/[\\/:*?"<>|~%\p{Cc}\p{Cf}]+/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+/, "")
    .trim();
  const short = [...name].slice(0, 80).join("").trim() || "Page";
  const two = (number) => String(number).padStart(2, "0");
  const day = [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join("-");
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join(".");
  return `${short} ${day} ${time}.png`;
}
