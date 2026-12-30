// The time that the user types for the slow API calls.
export const MAX_MS = 60000; // So that a typing mistake does not stop a page for hours.

// Returns the time as text, or null if it is not a whole number from 1 to MAX_MS.
export function readMs(text) {
  const value = String(text).trim();
  return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_MS ? String(Number(value)) : null;
}
