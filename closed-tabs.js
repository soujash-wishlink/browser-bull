// Notes the window of each tab that closes. The browser opens a closed tab in its old window, or
// in a new one if that is gone, and it does not say which window that was. See search-closed.js.
const FROM = "from-";
const SAVE_MS = 150; // The browser adds the tab to its list a moment after it tells of the close.
const RECENT_MS = 3000;

chrome.tabs.onRemoved.addListener(async (id, { windowId }) => {
  await new Promise((resolve) => setTimeout(resolve, SAVE_MS));
  const [sessions, known] = await Promise.all([chrome.sessions.getRecentlyClosed(), chrome.storage.session.get()]);
  const isNew = ({ tab, lastModified }) =>
    tab && !(FROM + tab.sessionId in known) && Date.now() - lastModified * 1000 < RECENT_MS;
  const notes = sessions.filter(isNew).map(({ tab }) => [FROM + tab.sessionId, windowId]);
  if (notes.length > 0) await chrome.storage.session.set(Object.fromEntries(notes));
});
