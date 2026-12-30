// Looks if the page in front seems to have a video, and what its title is. This
// is only a hint for the panel: yt-dlp can find videos that this does not see.
const ANSWER_MS = 1000;

// Runs in the page and its frames.
function seesVideo() {
  const isBig = ({ clientWidth, clientHeight }) => clientWidth >= 200 && clientHeight >= 100;
  const players = 'iframe[src*="youtube.com/embed"], iframe[src*="player.vimeo.com"]';
  return (
    [...document.querySelectorAll(`video, ${players}`)].some(isBig) ||
    globalThis.browserBullVideos?.().some(isBig) ||
    document.querySelector('meta[property^="og:video"]') !== null
  );
}

export async function hasVideo(tabId) {
  const answers = chrome.scripting
    .executeScript({ target: { tabId, allFrames: true }, func: seesVideo })
    .then((frames) => frames.some(({ result }) => result), () => false);
  const late = new Promise((resolve) => setTimeout(resolve, ANSWER_MS, false));
  return Promise.race([answers, late]);
}

// The title of the tab without the unread count and the name of the site.
export function videoTitle(title) {
  return title
    .replace(/^\(\d+\+?\)\s*/, "")
    .replace(/\s+[-–|•]\s+(YouTube|Vimeo|Instagram|Facebook|TikTok|Dailymotion)$/i, "")
    .trim();
}

// The part of an address that says which page it is. A site can also change the address for
// the time in the video, or for a place on the page.
export function pageOf(url) {
  const { origin, pathname, searchParams, hash } = new URL(url);
  for (const name of ["t", "time", "start"]) searchParams.delete(name);
  return `${origin}${pathname}?${searchParams}${/^#[/!]/.test(hash) ? hash : ""}`;
}
