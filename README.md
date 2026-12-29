# Browser Bull

A Chrome extension (Manifest V3) that shows how much data Chrome receives right
now. It is near zero when nothing loads, and goes up when a page, a video or a
file downloads. It is not a speed test: it makes no network requests of its own.

- **On every web page:** a small label in the bottom right corner. Clicks go
  through it. You can turn it off in the popup.
- **On the toolbar button:** the same number, in Mbps.

Chrome does not let extensions add a label to its own pages, such as the new tab
page, `chrome://` pages and the Chrome Web Store.

## Load it in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder (`browser-bull`).

There is no build step. After you change a file, click the reload icon on the
extension card.

## What it measures

The number is the average of the last 3 seconds, and it updates every second.

- It counts Chrome only, not other apps on the computer.
- It counts downloads, not uploads.
- Page traffic counts when each request ends, because Chrome does not give its
  progress. File downloads count while they run.
- It does not count responses that have no size in their headers, WebSockets or
  video calls.

## Permissions

- **Read and change all your data on all websites:** to add the label to each
  page and to see the size of each response. The extension does not read page
  content and does not send anything anywhere.
- **Manage your downloads:** to see the progress of file downloads.

## Test

`node --test`
