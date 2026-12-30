// Splits a shortcut as Chrome writes it into its keys. Chrome writes "⌥⇧C" on a
// Mac and "Alt+Shift+C" on other computers.
export function splitKeys(shortcut) {
  return shortcut.match(/[⌘⌥⌃⇧]|[^⌘⌥⌃⇧+]+/g) ?? [];
}

// The keys of page-text.js and page-keys.js, by the name of their command. They work also
// without a Chrome shortcut.
export async function fixedKeys() {
  const { os } = await chrome.runtime.getPlatformInfo();
  const isMac = os === "mac";
  return {
    "copy-for-ai": isMac ? "⌥⇧C" : "Alt+Shift+C",
    "copy-title": isMac ? "⌥C" : "Alt+C",
    marker: isMac ? "⌥M" : "Alt+M", // It has no command.
    _execute_action: isMac ? "⌥O" : "Alt+O",
  };
}

// The keys of video-speed.js and float.js, and the download key of page-keys.js.
export async function videoKeys() {
  const { os } = await chrome.runtime.getPlatformInfo();
  const alt = (key) => (os === "mac" ? `⌥${key}` : `Alt+${key}`);
  return { faster: alt(">"), slower: alt("<"), normal: alt("0"), float: alt("P"), download: alt("D") };
}
