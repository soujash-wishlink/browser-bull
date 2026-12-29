# Browser Bull

A Chrome extension (Manifest V3) that shows your current internet speed on its
toolbar icon.

- **The toolbar icon** shows how much data Chrome receives right now, in Mbps. It
  is 0 when nothing loads.
- **Click the icon** to open the tools: current speed and a speed test.

To keep the icon visible, click the puzzle icon in the Chrome toolbar, then the
pin next to Browser Bull.

Browser Bull uses no data of its own until you click **Start** for a speed test.
One test uses at most 56 MB, against Cloudflare's public speed test servers, so
Cloudflare sees your IP address. The test stops if you close the popup.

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

- **Read and change all your data on all websites:** Chrome needs this to show
  the size of each response. The extension adds nothing to pages, does not read
  page content and does not send it anywhere.
- **Manage your downloads:** to see the progress of file downloads.

## Test

`node --test`
