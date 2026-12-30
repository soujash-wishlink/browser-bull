// The details of the internet connection and of the page in front, for developers. It asks
// only after a click, and uses about 15 KB.
import { measureDelays, median } from "./speedtest.js";

const WAIT_MS = 5000;
const SPEED_TRACE = "https://speed.cloudflare.com/cdn-cgi/trace";
const V4_TRACE = "https://1.1.1.1/cdn-cgi/trace";
const V6_TRACE = "https://[2606:4700:4700::1111]/cdn-cgi/trace";
const DNS = "https://cloudflare-dns.com/dns-query?type=TXT&name=";

// Cloudflare answers with lines such as "ip=192.0.2.1".
export const parseTrace = (text) =>
  Object.fromEntries(text.split("\n").filter((line) => line.includes("=")).map((line) => line.split(/=(.*)/s, 2)));

// The name that gives the network of an address. The parts are in reverse.
export function networkName(ip) {
  if (!ip.includes(":")) return `${ip.split(".").reverse().join(".")}.origin.asn.cymru.com`;
  const [head, tail = ""] = ip.split("::");
  const split = (part) => (part ? part.split(":") : []);
  const missing = 8 - split(head).length - split(tail).length;
  const groups = ip.includes("::") ? [...split(head), ...Array(missing).fill("0"), ...split(tail)] : split(ip);
  const digits = groups.map((group) => group.padStart(4, "0")).join("");
  return `${[...digits].reverse().join(".")}.origin6.asn.cymru.com`;
}

// From "55836 | IN | apnic | 2010-01-01 | RELIANCEJIO-IN - Reliance Jio, IN".
export function cleanProvider(text) {
  const name = text.split(" | ").at(-1).replace(/,\s*[A-Z]{2}$/, "");
  return name.replace(/^[A-Z\d_-]+\s+(?:-\s+)?(?=\S)/, "").trim() || name;
}

const get = (url, options) =>
  fetch(url, { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(WAIT_MS), ...options }).then(
    (response) => (response.ok ? response : Promise.reject(new Error(`HTTP ${response.status}`))),
  );
const getTrace = (url) => get(url).then(async (response) => parseTrace(await response.text())).catch(() => null);

async function askDns(name) {
  const response = await get(DNS + name, { headers: { accept: "application/dns-json" } });
  const { Answer: [{ data }] } = await response.json();
  return data.replaceAll('"', "");
}

async function findProvider(ip) {
  try {
    const number = /^\d+/.exec(await askDns(networkName(ip)))[0];
    const name = cleanProvider(await askDns(`AS${number}.asn.cymru.com`));
    return `${name} (AS${number})`;
  } catch {
    return null;
  }
}

function countryName(code) {
  try {
    return new Intl.DisplayNames("en", { type: "region" }).of(code);
  } catch {
    return code ?? null;
  }
}

// How much the delay changes from one request to the next.
export const jitter = (times) =>
  times.slice(1).reduce((sum, time, i) => sum + Math.abs(time - times[i]), 0) / Math.max(1, times.length - 1);

// Calls add(label, value) for each detail. Null means that it is not known.
export async function describeConnection(add) {
  add("Status", navigator.onLine ? "Online" : "Offline");
  if (!navigator.onLine) return;
  // First and alone, because other requests at the same time make it slower.
  const delays = await measureDelays(AbortSignal.timeout(WAIT_MS)).catch(() => null);
  add("Delay", delays && formatMs(median(delays)));
  add("Jitter", delays && formatMs(jitter(delays)));
  const [main, v4, v6] = await Promise.all([SPEED_TRACE, V4_TRACE, V6_TRACE].map(getTrace));
  const known = main ?? v4 ?? v6;
  const ips = [main, v4, v6].filter(Boolean).map(({ ip }) => ip);
  const ipv4 = ips.find((ip) => !ip.includes(":"));
  const ipv6 = ips.find((ip) => ip.includes(":"));
  add("IPv4 address", ipv4 ?? "None");
  add("IPv6 address", ipv6 ?? "None");
  const isWarp = known && known.warp !== "off";
  add("Cloudflare WARP", known ? (isWarp ? "On" : "Off") : null);
  // WARP shows its own address to the internet, so the real provider is not visible.
  add("Provider", isWarp ? "Hidden by WARP" : ipv4 || ipv6 ? await findProvider(ipv4 ?? ipv6) : null);
  add("Country", countryName(known?.loc));
  add("Nearest server", known ? `Cloudflare ${known.colo}` : null);
}

// Runs in the page. The browser measured all of this when the page loaded.
function readTimes() {
  const [page] = performance.getEntriesByType("navigation");
  if (!page) return null;
  const files = performance.getEntriesByType("resource");
  const slowest = files.reduce((a, b) => (b.duration > (a?.duration ?? 0) ? b : a), null);
  const all = [page, ...files];
  return {
    protocol: page.nextHopProtocol,
    status: page.responseStatus,
    dns: page.domainLookupEnd - page.domainLookupStart,
    connect: page.connectEnd - page.connectStart,
    tls: page.secureConnectionStart ? page.connectEnd - page.secureConnectionStart : 0,
    wait: page.responseStart ? page.responseStart - page.requestStart : null,
    paint: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null,
    load: page.loadEventEnd || null,
    requests: all.length,
    isFull: files.length >= 250, // Chrome keeps no more, unless the page asks for it.
    cached: all.filter((item) => item.transferSize === 0 && item.decodedBodySize > 0).length,
    failed: all.filter((item) => item.responseStatus >= 400).length,
    bytes: all.reduce((sum, item) => sum + (item.transferSize || 0), 0),
    isHidden: all.some((item) => item.transferSize === 0 && item.decodedBodySize === 0),
    slowest: slowest && { url: slowest.name, time: slowest.duration },
  };
}

const PROTOCOLS = { "http/1.1": "HTTP/1.1", h2: "HTTP/2", h3: "HTTP/3" };
export const formatMs = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} sec` : `${Math.round(ms)} ms`);
export function formatBytes(bytes) {
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${Math.round(bytes / 1000)} KB`;
}

function fileName(address) {
  try {
    const { hostname, pathname } = new URL(address);
    return pathname.split("/").filter(Boolean).at(-1) ?? hostname;
  } catch {
    return "a file";
  }
}

// What the panel shows for the page in front, from its times and its server.
export function formatPage(times, server) {
  if (!times) return null;
  const status = times.status || server?.status;
  const ms = (time) => (time === null ? null : formatMs(time));
  // Without a new connection, the first three take no time.
  const steps = [
    ["DNS", times.dns],
    ["Connect", times.connect - times.tls],
    ["TLS", times.tls],
    ["Answer", times.wait ?? 0],
  ];
  const cached = times.cached ? `, ${times.cached} from cache` : "";
  return {
    state: [status || null, PROTOCOLS[times.protocol] ?? times.protocol].filter(Boolean).join(" · "),
    numbers: [
      ["First answer", ms(times.wait)],
      ["First content", ms(times.paint)],
      ["Page loaded", ms(times.load)],
    ],
    steps: times.connect > 0 ? steps.map(([label, time]) => [label, time, formatMs(time)]) : [],
    rows: [
      ["Requests", `${times.requests}${times.isFull ? " or more" : ""}${cached}`],
      ["Failed", times.failed ? String(times.failed) : null],
      ["Size", `${times.isHidden || times.isFull ? "At least " : ""}${formatBytes(times.bytes)}`],
      ["Slowest file", times.slowest && `${formatMs(times.slowest.time)}, ${fileName(times.slowest.url)}`],
      ["Server", server?.ip ?? null],
    ].filter(([, value]) => value !== null),
  };
}

// Uses no internet. Null means that Chrome does not let extensions read the page.
export async function describePage({ id, url }) {
  if (!/^https?:/.test(url)) return null;
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: id }, func: readTimes });
    const server = await chrome.runtime.sendMessage({ pageServer: id });
    return formatPage(result, server);
  } catch {
    return null;
  }
}
