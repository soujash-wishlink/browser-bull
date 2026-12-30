// The side panel always opens with side.html. It goes on to the page that the user asked for.
const { id: windowId } = await chrome.windows.getCurrent();
location.replace(await chrome.runtime.sendMessage({ sideOpened: windowId }));
