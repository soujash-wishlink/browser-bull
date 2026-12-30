// Remembers the address of the server of each page, for the Internet row. Only the browser
// knows it, and only while the page loads. It stays in the memory of Chrome.
const keyOf = (tabId) => `pageServer:${tabId}`;

chrome.webRequest.onCompleted.addListener(
  ({ tabId, ip, statusCode }) => {
    if (tabId >= 0) chrome.storage.session.set({ [keyOf(tabId)]: { ip, status: statusCode } });
  },
  { urls: ["http://*/*", "https://*/*"], types: ["main_frame"] },
);
chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove(keyOf(tabId)));

chrome.runtime.onMessage.addListener(({ pageServer }, sender, answer) => {
  if (pageServer === undefined) return;
  const key = keyOf(pageServer);
  chrome.storage.session.get(key).then(({ [key]: server }) => answer(server ?? null));
  return true;
});
