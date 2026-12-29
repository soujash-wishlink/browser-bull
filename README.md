# Browser Bull

A Chrome extension (Manifest V3) that shows your internet speed.

- **On every web page:** a small label in the bottom right corner shows your
  download speed. Clicks go through it. You can turn it off in the popup.
- **In the toolbar popup:** click the button to start a full test of download
  speed, upload speed and ping.

Chrome does not let extensions add a label to its own pages, such as the new tab
page, `chrome://` pages and the Chrome Web Store. The number on the toolbar
button shows there.

## Load it in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder (`browser-bull`).

There is no build step. After you change a file, click the reload icon on the
extension card.

## How it measures

- The test uses Cloudflare's public speed test servers
  (`speed.cloudflare.com`), so Cloudflare sees your IP address.
- The label comes from a light check: one 2 MB download, at most every 5 minutes
  for all tabs together, and only while you use a web page. That is at most
  about 24 MB for each hour of use. It is an estimate, and the full test is more
  accurate.
- In the full test, each direction stops after 6 seconds. One test uses at most 100 MB of
  download and 40 MB of upload.
- Ping is the median time of 8 small web requests, so it is a little higher than
  a network ping.
- A full test runs only while the popup is open.

## Permissions

Chrome says that the extension can "read and change all your data on all
websites", because it adds the label to every page. The extension does not read
page content and does not send it anywhere.

## Test

`node --test`
