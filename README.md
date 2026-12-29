# Browser Bull

A Chrome extension (Manifest V3) that puts a small ball on every web page.

- **The ball** shows how much data Chrome receives right now. It is near zero
  when nothing loads. Drag it where you want it: it keeps its place on all pages.
- **Click the ball** to open the tools: current speed and a speed test.
- **The toolbar button** shows the current speed in Mbps. Its popup can turn the
  ball off.

Browser Bull uses no data of its own until you click **Start** for a speed test.
One test uses at most 56 MB, against Cloudflare's public speed test servers, so
Cloudflare sees your IP address. The test stops if you leave the page.

Chrome does not let extensions add the ball to its own pages, such as the new tab
page, `chrome://` pages and the Chrome Web Store.

## Load it in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder (`browser-bull`).

There is no build step. After you change a file, click the reload icon on the
extension card.

## What the current speed measures

The number is the average of the last 3 seconds, and it updates every second.

- It counts Chrome only, not other apps on the computer.
- It counts downloads, not uploads.
- Page traffic counts when each request ends, because Chrome does not give its
  progress. File downloads count while they run.
- It does not count responses that have no size in their headers, WebSockets or
  video calls.

## Permissions

- **Read and change all your data on all websites:** to add the ball to each
  page and to see the size of each response. The extension does not read page
  content and does not send it anywhere.
- **Manage your downloads:** to see the progress of file downloads.

## Test

`node --test`
