# Browser Bull

A Chrome extension (Manifest V3) that shows your internet speed.

Click the toolbar button to start a test. The popup shows download speed,
upload speed and ping. The toolbar button keeps the last download speed in Mbps
until you close Chrome.

## Load it in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder (`browser-bull`).

There is no build step. After you change a file, click the reload icon on the
extension card.

## How it measures

- The test uses Cloudflare's public speed test servers
  (`speed.cloudflare.com`), so Cloudflare sees your IP address.
- Each direction stops after 6 seconds. One test uses at most 100 MB of
  download and 40 MB of upload.
- Ping is the median time of 8 small web requests, so it is a little higher than
  a network ping.
- A test runs only while the popup is open. The extension asks for no
  permissions.

## Test

`node --test`
