// Which site an address belongs to, and what is known about it.
const SECOND_LEVEL = /^(ac|co|com|edu|firm|gen|gov|ind|ne|net|nic|or|org|res)$/;

// The part that somebody registered: "cdn.shop.co.in" belongs to "shop.co.in".
export function siteOf(host) {
  const parts = host.split(".");
  if (parts.length < 3 || /^[\d.]+$/.test(host) || host.includes(":")) return host;
  const isLong = parts.at(-1).length === 2 && SECOND_LEVEL.test(parts.at(-2));
  return parts.slice(isLong ? -3 : -2).join(".");
}

// Big companies use many sites. This says that two sites have the same owner.
const COMPANIES = [
  /^(google\.[a-z.]+|gstatic\.com|googleapis\.com|googleusercontent\.com|googlevideo\.com|ggpht\.com|youtube\.com|ytimg\.com|youtube-nocookie\.com|gmail\.com|withgoogle\.com|recaptcha\.net|google-analytics\.com|googletagmanager\.com|googlesyndication\.com|googleadservices\.com|doubleclick\.net)$/,
  /^(facebook\.com|facebook\.net|fbcdn\.net|fbsbx\.com|instagram\.com|cdninstagram\.com|whatsapp\.com|whatsapp\.net|threads\.com|threads\.net|messenger\.com|meta\.com)$/,
  /^(microsoft\.com|microsoftonline\.com|live\.com|office\.com|office\.net|outlook\.com|bing\.com|msn\.com|clarity\.ms|linkedin\.com|licdn\.com|github\.com|githubassets\.com|githubusercontent\.com|sharepoint\.com|azureedge\.net)$/,
  /^(amazon\.[a-z.]+|media-amazon\.com|ssl-images-amazon\.com|amazon-adsystem\.com|primevideo\.com)$/,
  /^(x\.com|twitter\.com|twimg\.com|t\.co|ads-twitter\.com)$/,
  /^(apple\.com|icloud\.com|mzstatic\.com|cdn-apple\.com)$/,
];
export const isSameCompany = (a, b) => a === b || COMPANIES.some((sites) => sites.test(a) && sites.test(b));

// Well-known services that follow what people do. The list is not complete.
const TRACKERS = {
  "adsrvr.org": "The Trade Desk",
  "amazon-adsystem.com": "Amazon Ads",
  "amplitude.com": "Amplitude",
  "appsflyer.com": "AppsFlyer",
  "appsflyersdk.com": "AppsFlyer",
  "branch.io": "Branch",
  "clarity.ms": "Microsoft Clarity",
  "clevertap.com": "CleverTap",
  "clevertap-prod.com": "CleverTap",
  "criteo.com": "Criteo",
  "criteo.net": "Criteo",
  "doubleclick.net": "Google Ads",
  "facebook.net": "Facebook",
  "fullstory.com": "FullStory",
  "google-analytics.com": "Google Analytics",
  "googleadservices.com": "Google Ads",
  "googlesyndication.com": "Google Ads",
  "googletagmanager.com": "Google Tag Manager",
  "heap.io": "Heap",
  "heapanalytics.com": "Heap",
  "hotjar.com": "Hotjar",
  "hotjar.io": "Hotjar",
  "hubspot.com": "HubSpot",
  "mixpanel.com": "Mixpanel",
  "moengage.com": "MoEngage",
  "outbrain.com": "Outbrain",
  "posthog.com": "PostHog",
  "quantserve.com": "Quantcast",
  "rudderstack.com": "RudderStack",
  "scorecardresearch.com": "Comscore",
  "segment.com": "Segment",
  "segment.io": "Segment",
  "taboola.com": "Taboola",
  "webengage.com": "WebEngage",
};
// Other sites that also do other work, so only these hosts count.
const TRACKER_HOSTS = {
  "analytics.google.com": "Google Analytics",
  "analytics.tiktok.com": "TikTok",
  "bat.bing.com": "Microsoft Ads",
  "px.ads.linkedin.com": "LinkedIn Ads",
  "snap.licdn.com": "LinkedIn Ads",
  "static.ads-twitter.com": "X Ads",
  "tr.snapchat.com": "Snapchat",
};

export function trackerName(address) {
  const { hostname, pathname } = new URL(address);
  if (hostname === "www.facebook.com" && /^\/tr\b/.test(pathname)) return "Facebook";
  return TRACKER_HOSTS[hostname] ?? TRACKERS[siteOf(hostname)] ?? null;
}
