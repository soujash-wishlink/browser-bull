// Turns the text of a yt-dlp or helper error into one short line for the popup.
// The first match wins, so the special cases come before the general ones.
export const OUTDATED = "Downloader may be out of date";
const RULES = [
  [/moved or deleted|only the last saved/i, "Video moved or deleted"],
  [/update .* yourself/i, "Update yt-dlp in Terminal"],
  [/ffmpeg was not found/i, "Install ffmpeg first"],
  [/yt-dlp was not found/i, "Install the helper again"],
  [/no size was chosen/i, "Nothing saved"],
  [/audio codec|no audio/i, "This video has no sound"],
  [/fragment.*not found|unable to continue/i, "Interrupted, try again"],
  [/no space left/i, "Your disk is full"],
  [/getaddrinfo|name resolution|nodename nor servname|could not resolve|failed to resolve|network is unreachable|connection (refused|reset)|timed out/i, "Can't reach the site"],
  [/not a bot|HTTP Error 429|too many requests/i, "Try again later"],
  [/\bDRM\b/, "This video is protected"],
  [/in your (country|region|location)|geo.?restrict/i, "Blocked in your country"],
  [/private (video|account)|(video|account|post) is private/i, "This video is private"],
  [/unsupported url|no video|no media|not a video|\[generic\]|only http and https|page address/i, "No video on this page"],
  [/log.?in|sign in|cookies|authenticat|registered users|members.only/i, "This video needs a login"],
  [/unavailable|not available in|has been removed|does ?n.t exist|HTTP Error 4(04|10)/i, "Video not available"],
  [/HTTP Error 403|unable to extract|latest version|requested format/i, OUTDATED],
  [/update failed/i, "Update failed"],
];

export function shortError(text) {
  return RULES.find(([pattern]) => pattern.test(text))?.[1] ?? "Download failed";
}
