// Runs in every page: finds all videos, also those inside of web components (shadow DOM),
// where querySelectorAll does not look. Some sites, such as Reddit, have their player there.
globalThis.browserBullVideos = (root = document) => {
  const videos = [...root.querySelectorAll("video")];
  for (const element of root.querySelectorAll("*")) {
    const shadow = element instanceof HTMLElement && chrome.dom.openOrClosedShadowRoot(element);
    if (shadow) videos.push(...globalThis.browserBullVideos(shadow));
  }
  return videos;
};
