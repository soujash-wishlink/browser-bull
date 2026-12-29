// The live meter: adds up the data that arrived in the last few seconds.
export const WINDOW_MS = 3000;

export function createLiveMeter() {
  let transfers = []; // { start, end, bytes }
  return {
    add(start, end, bytes) {
      if (bytes > 0) transfers.push({ start: Math.min(start, end), end, bytes });
    },
    // Mbps over the window. A long transfer counts only for the part of its time
    // that is inside the window.
    mbps(now) {
      const from = now - WINDOW_MS;
      transfers = transfers.filter((t) => t.end > from);
      let bytes = 0;
      for (const t of transfers) {
        const share = t.start >= from ? 1 : (t.end - from) / (t.end - t.start);
        bytes += t.bytes * share;
      }
      return (bytes * 8) / 1000 / WINDOW_MS;
    },
  };
}

export function formatRate(mbps) {
  if (mbps < 0.001) return "0 Mbps";
  if (mbps < 0.9995) return `${Math.round(mbps * 1000)} Kbps`;
  return `${mbps < 9.95 ? mbps.toFixed(1) : Math.round(mbps)} Mbps`;
}

// The toolbar badge has space for about 4 characters. The number is in Mbps.
export function formatBadge(mbps) {
  if (mbps < 0.05) return ""; // Nothing loads, so show the icon only.
  if (mbps < 9.95) return mbps.toFixed(1);
  return mbps < 999.5 ? String(Math.round(mbps)) : `${(mbps / 1000).toFixed(1)}G`;
}
