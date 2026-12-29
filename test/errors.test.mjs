import assert from "node:assert/strict";
import test from "node:test";
import { shortError } from "../errors.js";

const CASES = {
  "No video on this page": [
    "[generic] changes#diff-1: Unable to download webpage: HTTP Error 404: Not Found (caused by <HTTPError 404: Not Found>)",
    "[generic] Unable to download webpage: HTTP Error 403: Forbidden",
    "Unsupported URL: https://example.com/",
    "[Instagram] abc: There is no video in this post",
    "No video was saved from this page.",
  ],
  "This video needs a login": [
    "[Instagram] abc: Requested content is not available, rate-limit reached or login required. Use --cookies",
    "[youtube] abc: Sign in to confirm your age. This video may be inappropriate for some users.",
  ],
  "This video is private": [
    "[youtube] abc: Private video. Sign in if you've been granted access to this video",
  ],
  "Try again later": ["[youtube] abc: Sign in to confirm you’re not a bot. Use --cookies"],
  "Can't reach the site": [
    "Update failed: curl: (6) Could not resolve host: formulae.brew.sh",
    "[generic] Unable to download webpage: [Errno 8] nodename nor servname provided, or not known",
    "[youtube] abc: Unable to download API page: The read operation timed out",
  ],
  "Blocked in your country": [
    "[youtube] abc: The uploader has not made this video available in your country",
  ],
  "This video is protected": ["[x] abc: This video is DRM protected"],
  "Video not available": ["[youtube] abc: Video unavailable. This video has been removed by the uploader"],
  "Downloader may be out of date": [
    "unable to download video data: HTTP Error 403: Forbidden",
    "[x] abc: Unable to extract title; please report this issue. Confirm you are on the latest version",
  ],
  "Update failed": ["Update failed: Error: something"],
  "Your disk is full": ["unable to write data: [Errno 28] No space left on device"],
  "Video moved or deleted": ["The video was moved or deleted."],
  "This video has no sound": ["Postprocessing: WARNING: unable to obtain file audio codec with ffprobe"],
  "Interrupted, try again": ["fragment 1 not found, unable to continue"],
  "Nothing saved": ["No size was chosen."],
  "Download failed": ["Something else"],
};

for (const [line, texts] of Object.entries(CASES)) {
  test(line, () => {
    for (const text of texts) assert.equal(shortError(text), line, text);
  });
}
