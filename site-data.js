// What the browser gives to the site in front. It reads only names, numbers and settings,
// never the values of cookies or what the user typed. It uses no internet.
import { describeBrowser, formatBytes } from "./internet.js";
import { siteOf } from "./sites.js";

const DAY_MS = 86_400_000;
const MOST_SITES = 8;

// Runs in the page, because each site has its own storage and permissions.
async function readSite() {
  const PERMISSIONS = {
    geolocation: "Location",
    camera: "Camera",
    microphone: "Microphone",
    notifications: "Notifications",
    "clipboard-read": "Read the clipboard",
    "local-network-access": "Local network",
    "window-management": "Window places",
    "idle-detection": "When you are away",
    "local-fonts": "Your fonts",
    midi: "MIDI devices",
  };
  const permissions = {};
  for (const [name, label] of Object.entries(PERMISSIONS)) {
    try {
      permissions[label] = (await navigator.permissions.query({ name })).state;
    } catch {
      // This Chrome or this page does not have it.
    }
  }
  const sizeOf = (read) => {
    try {
      // Two bytes for each letter.
      return Object.entries(read()).reduce((sum, [key, value]) => sum + (key.length + value.length) * 2, 0);
    } catch {
      return 0; // The page can't use it.
    }
  };
  const graphics = () => {
    const context = new OffscreenCanvas(1, 1).getContext("webgl");
    const info = context?.getExtension("WEBGL_debug_renderer_info");
    const name = info && context.getParameter(info.UNMASKED_RENDERER_WEBGL);
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return name || null;
  };
  return {
    isEncrypted: location.protocol === "https:",
    permissions,
    pageStorage: sizeOf(() => localStorage) + sizeOf(() => sessionStorage),
    database: (await navigator.storage?.estimate().catch(() => null))?.usage ?? 0,
    languages: [...navigator.languages],
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    screen: [screen.width, screen.height, devicePixelRatio],
    isDark: matchMedia("(prefers-color-scheme: dark)").matches,
    cores: navigator.hardwareConcurrency ?? null,
    memory: navigator.deviceMemory ?? null,
    graphics: graphics(),
    speed: navigator.connection?.downlink ?? null,
    from: document.referrer && new URL(document.referrer).hostname,
  };
}

// From "ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)".
export function cleanGraphics(text) {
  if (!text) return null;
  const parts = /^ANGLE \([^,]+, (?:ANGLE Metal Renderer: )?(.+)\)$/.exec(text);
  return (parts?.[1] ?? text).split(/,| \(0x| Direct3D/)[0].trim();
}

export function formatCookies(cookies, now) {
  if (cookies.length === 0) return [["Cookies", "None"]];
  const kept = cookies.filter(({ expirationDate }) => expirationDate);
  const days = Math.round((Math.max(0, ...kept.map(({ expirationDate }) => expirationDate)) * 1000 - now) / DAY_MS);
  const bytes = cookies.reduce((sum, { name, value }) => sum + name.length + value.length + 3, 0);
  const longest = days > 0 ? `, up to ${days} ${days === 1 ? "day" : "days"}` : "";
  return [
    ["Cookies", `${cookies.length}, ${formatBytes(bytes)} with each request`],
    ["Stay after closing", kept.length > 0 ? `${kept.length}${longest}` : "None"],
    ["Cookie names", cookies.map(({ name }) => name).sort().join(", ")],
  ];
}

// Trackers first, then the sites that get the most requests. Without a log from the start
// of the page, nobody knows them.
export function listOthers(sites, own) {
  if (!sites) return { count: null, trackers: null, rows: [["Not known", "Reload the page to see them"]] };
  const all = Object.entries(sites)
    .filter(([site]) => site !== own)
    .sort(([, a], [, b]) => Boolean(b.tracker) - Boolean(a.tracker) || b.count - a.count);
  const rows = all.slice(0, MOST_SITES).map(([site, { count, tracker }]) => {
    const requests = `${count} ${count === 1 ? "request" : "requests"}`;
    return [site, tracker ? `Tracker: ${tracker}` : requests, Boolean(tracker)];
  });
  const more = all.length - rows.length;
  if (more > 0) rows.push(["And", `${more} more`]);
  return { count: all.length, trackers: all.filter(([, { tracker }]) => tracker).length, rows };
}

export function formatSite(site, cookies, others, browser, now) {
  const { permissions: states, screen: [width, height, scale] } = site;
  const byState = (state) => Object.keys(states).filter((label) => states[label] === state);
  const [allowed, blocked, asks] = ["granted", "denied", "prompt"].map(byState);
  const stored = site.pageStorage + site.database;
  return {
    state: site.isEncrypted ? "Encrypted" : "Not encrypted",
    isEncrypted: site.isEncrypted,
    numbers: [
      ["Cookies", String(cookies.length)],
      ["Other sites", others.count?.toString()],
      ["Trackers", others.trackers?.toString()],
    ],
    others: others.rows,
    allowed: [
      ["Allowed", allowed.join(", ") || "Nothing", allowed.length > 0],
      ["Blocked", blocked.join(", ")],
      ["Must ask you", asks.join(", ")],
    ].filter(([, value]) => value),
    saved: [...formatCookies(cookies, now), ["Other storage", stored > 0 ? formatBytes(stored) : "None"]],
    readable: [
      ["IP address", "Always sent"],
      ["Browser", browser],
      ["Languages", site.languages.join(", ")],
      ["Time zone", site.timeZone],
      ["Screen", `${width} × ${height}${scale === 1 ? "" : `, ${Number(scale.toFixed(2))}x`}`],
      ["Look", site.isDark ? "Dark" : "Light"],
      ["Processor", site.cores && `${site.cores} cores`],
      ["Memory", site.memory && `About ${site.memory} GB`],
      ["Graphics", cleanGraphics(site.graphics)],
      ["Internet speed", site.speed && `About ${site.speed} Mbps`],
      ["You came from", site.from],
    ].filter(([, value]) => value),
  };
}

// Null means that Chrome does not let extensions read the page.
export async function describeSite({ id, url }) {
  if (!/^https?:/.test(url)) return null;
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: id }, func: readSite });
    const { origin, hostname } = new URL(url);
    const log = await chrome.runtime.sendMessage({ pageRequests: id, origin });
    const cookies = await chrome.cookies.getAll({ url, partitionKey: {} });
    const others = listOthers(log?.isWhole ? log.sites : null, siteOf(hostname));
    return formatSite(result, cookies, others, await describeBrowser().catch(() => null), Date.now());
  } catch (error) {
    console.log("Shared data is not readable:", error);
    return null;
  }
}
