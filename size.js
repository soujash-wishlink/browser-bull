// The names of the choices when a video is saved or recorded.
export function formatWait(seconds) {
  if (seconds < 60) return `${Math.ceil(seconds)} sec`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export function formatSize({ size, seconds }) {
  if (seconds) return formatWait(seconds);
  if (!size) return "Size unknown";
  const [value, unit] = size >= 999_500_000 ? [size / 1e9, "GB"] : [size / 1e6, "MB"];
  const text = value < 9.95 ? value.toFixed(1) : String(Math.round(value));
  return `${text} ${unit}`;
}

export function formatKind({ side, sound, speed }) {
  if (speed) return `${speed}x`;
  if (sound) return "Sound";
  if (side >= 4000) return "8K";
  if (side >= 2000) return "4K";
  return side > 0 ? `${side}p` : "Video";
}
