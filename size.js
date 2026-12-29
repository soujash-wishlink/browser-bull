// The sizes of a video, and when to ask about them.
const SMALL_BYTES = 25_000_000; // A smaller video is saved without a question.

export function formatSize({ size, exact }) {
  if (!size) return "Size unknown";
  const [value, unit] = size >= 999_500_000 ? [size / 1e9, "GB"] : [size / 1e6, "MB"];
  const text = value < 9.95 ? value.toFixed(1) : String(Math.round(value));
  return `${exact ? "" : "~"}${text} ${unit}`;
}

export const isSmall = ({ size }) => size > 0 && size <= SMALL_BYTES;

export const formatSide = ({ side }) => (side > 0 ? `${side}p` : "Video");
