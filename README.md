# Enhanced Browser

A Chrome extension (Manifest V3) that shows your current internet speed on its
toolbar icon.

- **The toolbar icon** shows how much data Chrome receives right now, in Mbps. It
  shows no number when nothing loads.
- **Click the icon** to open the tools in Chrome's side panel: a speed test, and a button
  that downloads the video on the page. The panel stays open and follows the tab in
  front. Click the icon again to close it. **Tabs** at the top changes to the tab search.
- **Press Option+O** (Alt+O on Windows and Linux) to open or close the tools.
- **Press Option+S** (Alt+S on Windows and Linux) to take a screenshot of the
  whole page, not only the visible part. It is copied, so you can paste it into any app.
- **Press Option+C** (Alt+C on Windows and Linux) to copy the page title as a
  link, for apps such as Slack. Known tracking codes, such as `utm_source`, are
  removed from the link. This key works while the page or the side panel has the keyboard.
- **Press Option+W** (Alt+W on Windows and Linux) to close duplicate tabs. To open
  a closed tab again, press Chrome's own key: Cmd+Shift+T (Ctrl+Shift+T).
- **Press Option+T** (Alt+T on Windows and Linux) to search the open tabs of all windows in
  the side panel. The same key closes it. Esc closes it too, or goes back to the tools if
  they were open. Type a few letters of the title or the address, choose with the arrow
  keys, and press Enter to go to the tab. Enter alone goes back to the last tab of the
  window. A click goes to a tab too, and the list stays open for the next one. The newest
  tab, at the right end of the browser, is at the top, and the one in front is highlighted.
  Tabs of your window show the key of the browser that goes to them, such as ⌘1, or ⌥⌘→ and
  ⌥⌘← for the next and the previous tab. **✕** closes a tab. A tab with a video or music
  also has a button that plays or pauses it, and buttons for the next and the previous video
  if the site has them, such as YouTube. Drag a tab to change its place, also to another
  window. Each window has a number, in the order in which you opened them, a **+** for a new
  tab in the background, and a **✕** that asks before it closes all tabs. The pencil gives a
  window your own name, which stays after a restart if the browser opens the same tabs
  again. Click the name of a window to fold it in the list. It stays folded until you open
  it, and you can drop a tab on it. **+ New window** opens a window that stays behind. From
  full screen on a Mac, it waits in the Dock, and opens in full screen when you click it in
  the list. Drop a tab on it to move the tab to a new window. When you type, the best fit is
  first, and small typos are fine. If no open tab fits, the list shows pages from your history and
  bookmarks, and a search on the web. A tab that plays sound has a speaker that turns its sound off and on, a pinned tab
  has a pin, and tabs of a group have its colour. **Recently closed** at the bottom opens a
  closed tab or window again.
- **Press Option+Shift+C** (Alt+Shift+C on Windows and Linux), or click **Copy screen text**
  under **Shortcuts** in the panel, to copy what is on the screen as short text. Paste it into any AI chat
  instead of a screenshot. See [Copy for AI](#copy-for-ai).
- **Press Option+M** (Alt+M on Windows and Linux), or click **Mark page** under **Shortcuts**
  in the panel, to put numbered marks on the page. See [Marker](#marker).
- **Press Option with `>` or `<`** (Alt on Windows and Linux) to play the video on the
  page faster or slower, from 0.25x to 3x. **Option+0** is the normal speed. The
  speed stays for the next videos on the same page. These keys do nothing while you
  type, or without a video. The panel has the same as buttons, under **Multimedia**.
- **Press Option+D** (Alt+D on Windows and Linux) to download the video of the page in the
  best quality up to 1080p, without a question. For 4K and 8K, use **Check** in the panel. Messages on the page show the start and the end. Press
  it again to see how far it is. The key does nothing while you type.
- **Press Option+P** (Alt+P on Windows and Linux) to float the video in a small window that
  stays on top while you use other tabs and apps. Press it again, in any tab, to put the
  video back. If the video is in a frame from another site, click it first. On YouTube, the
  browser does not float the video by itself when you go to another tab.
- **The keys** are under **Shortcuts** in the panel. The first three rows also work with a click. Click **Change** to see all of them and
  to change them.

To have the side panel on the left, open Chrome's settings, **Appearance**, **Side panel
position**. Chrome uses it for all side panels.

To keep the icon visible, click the puzzle icon in the Chrome toolbar, then the
pin next to Enhanced Browser.

Enhanced Browser uses no data of its own until you click **Start** for a speed test.
One test uses at most 56 MB, against Cloudflare's public speed test servers, so
Cloudflare sees your IP address. **Stop** ends the test, and it also stops if you close the
tools. The **Internet** card uses about 15 KB when you click it. If Cloudflare gets too many tests
from your internet address, the speed test says how long to wait. With a VPN, others can share it.

Save and record only videos that you have the right to save.

## Load it in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.

There is no build step. When `version` in `manifest.json` changes, for example after
`git pull`, the extension loads itself again within a few seconds of using Chrome. It
waits for a save, a recording and a slow tab, and it closes the side panel. After a change without a new
version, click the reload icon on the extension card.

On Chrome's own pages, such as Settings, Chrome does not let an extension show a message. Then the
message is in the side panel, or the icon shows ✓ or ! for a moment. Point at the icon to read
the message. The keys that are not Chrome shortcuts, such as Option+C, do not work there, unless the
side panel has the keyboard.

## Full page screenshots

Enhanced Browser scrolls the page, takes one picture for each screen and joins them.
Nothing leaves the computer.

- Keep the tab in front until it is finished. It takes about half a second for
  each screen. Press the key again to stop it.
- **Screenshot page**, under **Shortcuts** in the side panel, does the same. It shows the
  percent, and a click on it stops it. While the panel is open, the page and its picture are narrower.
- Bars that stay on the screen show once, at the top. Bars at the bottom, such as
  cookie messages, are left out.
- The picture goes to the clipboard, not to a file. Chrome needs the keyboard in the page or in
  the panel for that. If you are in the address bar, a message asks you to click the page.
- A page without `https` can't copy a picture. Then it is saved to Downloads, and a message says so.
- It takes the first 30,000 pixels of a very long page. On a Retina screen, a page
  longer than about 16,000 pixels gets a smaller picture.
- Pictures that load late are loaded first, which can use some data.

## Copy for AI

Enhanced Browser describes the part of the page that you see: headings, text, links,
buttons, fields and images, with the address, the last thing that you clicked and the
text that you selected. It does this on your computer, without an AI and without the
internet.

- It never copies what you typed. A field is only "empty" or "filled in". A checkbox
  is "on" or "off", and a dropdown shows only its label.
- Secret values in the address, such as a token or an email address, become `…`.
- All other text on the screen is copied, also the title and names or numbers that the
  page shows. Read it before you paste it.
- It says what is on the page, not how it looks. For a question about the design, use a
  screenshot.
- It remembers the name of the last button, field or link that you clicked in each tab,
  in memory only. It forgets it when you close the tab or Chrome.
- The number of tokens is an estimate: one for each 3 characters.
- Chrome lets an extension suggest only four shortcuts, so this key works in the page
  itself, also while you type. It does nothing on Chrome's own pages. You can also set
  a key for it in Chrome.

## Videos that yt-dlp does not find

yt-dlp does not know every site. Then **Check** uses the video lists (HLS or DASH)
that the page loaded, with the title of the page. It loads 16 parts at the same time,
so this is fast. The helper gets the address of the list, and the browser details that
the site needs, such as cookies. They stay on your computer, in memory and in a
temporary folder, and go only to the site that has the video.

## Get a video from the player

If this does not work either, **Check** becomes **Get**.
A player loads a video in small parts. Enhanced Browser loads the page again, jumps
through the video so that the player loads all of it, copies the parts, and joins them.

- You get the original picture and sound, without lost frames. The time depends on
  your internet and the site, not on the length of the video.
- If the video does not start by itself, press play on it.
- It uses about the same internet as watching the video once.
- If the player changes the quality in the middle, all of the picture gets the best
  size. This takes longer at the end.
- It works for players that use MP4 parts, which most players do. For other players,
  use **Record**.
- It refuses copy-protected videos (DRM), such as Netflix, and live videos.

## Record a video

**Record video** is in the **Multimedia** section of the panel, for videos that **Check** cannot get. Click
**Record**, select a speed and, for a part, the start and the end. Then click **Record at**. Enhanced Browser plays the video at this speed in the
tab and reads its pictures and sound. The helper program puts them together at the
normal speed, as an MP4 in Downloads.

| Speed | A 1 hour video takes | Movement | Sound |
| --- | --- | --- | --- |
| 2x | 30 minutes | Smooth | Good, only the highest tones are softer |
| 4x | 15 minutes | Less smooth | Clear, a little dull |
| 8x | 8 minutes | Jumpy | Like a telephone |
| 16x | 4 minutes | Like a slide show | Very dull |

Chrome cannot play faster than 16x. A faster screen gives more pictures at the high
speeds.

- Keep the tab in front, and do not cover its window. The recording pauses when you
  go to another tab, and continues when you come back.
- If pictures get lost at 2x, for example with 60 pictures per second, it starts again
  at 1.5x or at the normal speed. At the higher speeds it does not start again.
- You do not hear the video during the recording, but the file has the sound.
- A high speed needs fast internet. If the video has to load, it takes longer.
- The quality is the one that the player shows, so choose it in the player first.
- It uses the same internet as watching the video once.
- It does not record copy-protected videos (DRM), such as Netflix, or live videos.

## Internet

Click the **Internet** card of the panel to see:

- **Your connection:** the delay, the jitter, your browser and system, your IPv4 and IPv6
  address, your provider, the country, the nearest Cloudflare server, and if Cloudflare WARP
  is on.
- **The page in front:** its protocol, the times of DNS, connect, TLS, the first answer, the
  first and the largest content and the full load, the number and the size of the requests,
  the slowest file, its server, the cache status and the request ID. It also says if the page
  came from a service worker or from the cache of your browser.
- **Failed requests:** the last five, with the status or the reason, such as "DNS failed".
  "Blocked" means that an extension stopped it, such as an ad blocker.
- **Slowest API calls:** the three slowest `fetch` and `XMLHttpRequest` calls.

The page part follows the tab in front, and it changes when more requests end. **Copy all**
copies everything as text, with the time. It has your IP address, so look where you paste it.

- The first part asks Cloudflare. To find the provider, it looks up your IP address in the
  public DNS list of Team Cymru, through Cloudflare. The other parts use no internet.
- With Cloudflare WARP on, the addresses belong to WARP, so your real provider is hidden.
- The failed requests of each page stay in the memory of Chrome, without the part of the
  address after "?", because that part can be secret.
- Pages that were open before the extension show less, until you reload them. "At least"
  means that some sizes are not known.

## Marker

The marker shows somebody else what you mean, for example in an AI chat.

- **Click** something to mark it, or **drag** a box around an area. The page does not notice it.
- Type a short note and press Enter, or press Enter for a mark without a note. Click a note to
  change it, and a number to remove its mark.
- **Copy picture** copies what you see, with the marks. On a page without `https`, it saves the
  picture to Downloads. A full page screenshot has the marks too.
- **Copy text** copies the screen as text, with a list of the marks: what each one is, where it
  is in the code, its size and your note.
- Esc, Option+M or **✕** closes the marker. Nothing is saved, and a reload removes the marks.

## Page errors

The **Page errors** card, under **Developer**, shows how many errors the page in front has made.
Click it to see them: uncaught errors, failed promises, `console.error`, and what the
security policy of the page refused. The same error again only counts up. **Copy all** in
this card and in the **Internet** card copies them as text.

- Failed requests are in the **Internet** card.
- Some red lines of Chrome's Console, such as those about CORS, are visible only there.
- The errors stay in the memory of Chrome until the page changes. Email addresses, login
  tokens and secret parts of addresses are replaced with "…", but other private words in an
  error can stay, so look where you paste it.
- A page that was open before the extension must be loaded again.

## Shared data

Click the **Shared data** card, under **Developer**, to see what the site in front
gets from your browser:

- **Other sites that get data:** the page contacts them too, and they see at least your IP
  address and browser. Known trackers come first. Sites of the same company come last, and
  they are not in the numbers. The list of trackers in `sites.js` is short,
  so a site without a mark can still be one.
- **Permissions:** what you allowed, what you blocked, and what the site must ask for. What you
  allowed also shows as small icons on the closed card.
- **Saved on your computer:** the number, the size and the names of its cookies, and the size
  of its other storage. The values of cookies are never shown, because they can be a login.
- **Can read without asking:** such as your languages, time zone, screen and graphics chip.

It uses no internet, and it stays on your computer. It can't show what the site does with the
data on its server, and it does not look at what you type.

## Slow APIs

To see how a page behaves with a slow server, click the
**Slow APIs** card of the panel and type how long each call
must wait, in milliseconds up to 60000, or click **Fail**. The icon shows `slow` or `fail`.

- It changes only this tab. It stays after a reload, until you click **Stop** in
  the card or close the tab.
- It delays the calls that the page makes with `fetch` and `XMLHttpRequest`. The time
  limit of a call and `abort()` work as with a slow server.
- Images, scripts, WebSockets, service workers and the page itself stay fast.
- Reload the page after you set it, so that its first calls wait too.

## Duplicate tabs

Two tabs are duplicates only if the full address is the same, also the part after
`#`. Enhanced Browser keeps the tab that you opened last and closes the
older copies that you do not use.

- It looks only in the window that you use now.
- Empty new tabs and Chrome's own pages, such as Extensions, count too.
- It never closes a tab where you typed or changed something, such as a comment
  that you did not send or a form. Text in a search box does not count.
- It never closes the tab in front, a pinned tab or a tab that plays sound.
- It cannot see work in apps that draw their own text, such as Google Docs and
  Figma. These apps save your work by themselves.

## Set up video downloads (macOS)

Chrome extensions cannot run programs, so video downloads need a small helper
program. It runs [yt-dlp](https://github.com/yt-dlp/yt-dlp).

1. `brew install yt-dlp ffmpeg`
2. `/usr/bin/python3 helper/install.py`, from this folder
3. Click the reload icon on the extension card.

When you click **Check**, Enhanced Browser looks up the video and shows what you can
save: the qualities up to 8K, and only the sound, as M4A. Each choice
has its size, which is an estimate. The lookup uses a little data, and it runs only
after you click **Check**.

Click a quality to select it. 1080p, or the best one below it, is selected first. Then
click **Save** below.

To save only a part, drag the two handles, or type the start and the end, such as `1:20`
and `2:05`. Leave a field empty for the start or the end of the video.
While you drag, the video on the page shows that place. Let go of the start to play the
part, or of the end to play its last 3 seconds. **Reset** selects the whole
video again. After **Save**, **Cancel** or **Reset**, or if you close the panel, the video goes back to where you were. The preview loads a little of the
video, like a jump in the player.

Enhanced Browser then loads only this part. Some videos start up to a few seconds earlier,
because a video can be cut only at certain pictures without a loss of quality.

Up to 1080p, a video plays in every Mac app. YouTube has 4K and 8K only in newer
formats. AV1 plays on Macs with an M3 chip or newer, and other files may need an app
such as VLC.

Sites change often, and then an old yt-dlp cannot find their videos. If **Check** fails
for this reason and your yt-dlp is more than 3 days old, the button becomes **Update**.
It runs `brew upgrade yt-dlp`, or yt-dlp's own update if it did not come from Homebrew.
It uses the internet only after you click. Homebrew can also update the programs that
yt-dlp needs. Then press **Check** again. If there is no newer version yet, the panel
says so.

Each tab has its own download, and the panel shows only the one of the tab in front.
Several tabs can save at the same time, and they share your internet speed. A download
continues if you go to another tab or close its tab. **Get** and **Record** work in only
one tab at a time, because they play the video.

Videos go to your Downloads folder, as MP4, with the quality in the file name. When a download is finished, the
button changes to **Open**, which shows the video in Finder.
Closing the panel does not stop a download, but quitting Chrome does.

The helper accepts requests only from the extension in this folder. It takes one
web address and the number of a size, or a video from a page and the title of the page. It
checks them, and never accepts options, commands or file paths. Run the installer
again if you move the folder or if the helper changes. To remove the helper, run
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
  and address of the page, for screenshots, for Copy for AI, to remember the last button, field or link that
  you clicked, and for short messages such as "Copied". To protect your work, it
  checks in each page if you typed something, and keeps only yes or no. It does
  not send page content anywhere.
- **Modify data you copy and paste:** to copy the title as a link, the page as text, and screenshots.
- **Cookies:** to count the cookies of a site for Shared data. It uses only their names, sizes and
  end dates.
- **Manage your downloads:** to see the progress of file downloads, and to
  save a screenshot if the page can't copy it.
- **Communicate with cooperating native applications:** to start the helper when
  you click Check.
- **Read your browsing history:** Chrome uses this name for the `tabs` permission.
  Tab search needs it for titles and addresses, and duplicate tabs needs it to see
  empty new tabs.
- **Read and change your browsing history** and **bookmarks:** tab search looks there, only
  when no open tab fits what you type. It changes nothing, and nothing leaves the browser until you
  open a row.

## Ideas

New ideas start in [review required](ideas/review-required.md), then move to [accepted](ideas/accepted.md) or [rejected](ideas/rejected.md).

## Test

`node --test` and `python3 test/helper_test.py`
