// Splits a shortcut as Chrome writes it into its keys. Chrome writes "⌥⇧C" on a
// Mac and "Alt+Shift+C" on other computers.
export function splitKeys(shortcut) {
  return shortcut.match(/[⌘⌥⌃⇧]|[^⌘⌥⌃⇧+]+/g) ?? [];
}

// The key of Copy for AI in page-text.js. It works also without a Chrome shortcut.
export async function aiKey() {
  const { os } = await chrome.runtime.getPlatformInfo();
  return os === "mac" ? "⌥⇧C" : "Alt+Shift+C";
}
