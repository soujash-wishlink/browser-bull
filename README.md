# Browser Bull

A Chrome extension (Manifest V3) that shows your current internet speed on its
toolbar icon.

- **The toolbar icon** shows how much data Chrome receives right now, in Mbps. It
  is 0 when nothing loads.
- **Click the icon** to open the tools: a speed test, and a button that downloads
  the video on the page.
- **Press Option+C** (Alt+C on Windows and Linux) to copy the page title as a
  link, for apps such as Slack. Known tracking codes, such as `utm_source`, are
  removed from the link.
- **Keyboard shortcuts**, at the bottom of the panel, opens a page with all the
  shortcuts. You can change them in Chrome from there.

To keep the icon visible, click the puzzle icon in the Chrome toolbar, then the
pin next to Browser Bull.

Browser Bull uses no data of its own until you click **Start** for a speed test.
One test uses at most 56 MB, against Cloudflare's public speed test servers, so
Cloudflare sees your IP address. The test stops if you close the popup.

Download only videos that you have the right to save.

## Load it in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder (`browser-bull`).

There is no build step. After you change a file, click the reload icon on the
extension card.

## Set up video downloads (macOS)

Chrome extensions cannot run programs, so video downloads need a small helper
program. It runs [yt-dlp](https://github.com/yt-dlp/yt-dlp).

1. `brew install yt-dlp ffmpeg`
2. `/usr/bin/python3 helper/install.py`, from this folder
3. Click the reload icon on the extension card.

Videos go to your Downloads folder, as MP4. When a download is finished, the
button changes to **Show**, which opens the video in Finder. The full video uses your data.
Closing the popup does not stop a download, but quitting Chrome does.

The helper accepts requests only from the extension in this folder. It takes one
web address, checks it, and never accepts options, commands or file paths. Run the
installer again if you move the folder or if the helper changes. To remove the helper, run
`/usr/bin/python3 helper/install.py --uninstall`.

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
  the size of each response. The extension also uses it for the title
  and address of the page, and for the short "Copied" message. It does not read
  page content and does not send anything anywhere.
- **Modify data you copy and paste:** to copy the title as a link.
- **Manage your downloads:** to see the progress of file downloads.
- **Communicate with cooperating native applications:** to start the helper when
  you click Save.

## Ideas

New ideas start in [review required](ideas/review-required.md), then move to [accepted](ideas/accepted.md) or [rejected](ideas/rejected.md).

## Test

`node --test` and `python3 test/helper_test.py`
