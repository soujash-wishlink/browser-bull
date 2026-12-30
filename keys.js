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
    _execute_action: isMac ? "⌥O" : "Alt+O",
  };
}
