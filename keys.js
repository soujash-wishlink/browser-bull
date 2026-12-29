// Splits a shortcut as Chrome writes it into its keys. Chrome writes "⌥⇧C" on a
// Mac and "Alt+Shift+C" on other computers.
export function splitKeys(shortcut) {
  return shortcut.match(/[⌘⌥⌃⇧]|[^⌘⌥⌃⇧+]+/g) ?? [];
}
