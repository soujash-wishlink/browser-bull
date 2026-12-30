// Makes an address safe to paste: values that can be secret become "…".
import { cleanLink } from "./link.js";

const HIDDEN = "…";
const MAX_VALUE = 80;
const MAX_ADDRESS = 500;
const SECRET_PART = /token|secret|passw|passcode|signature|session|e-?mail|credential|jwt|oauth|apikey|assertion|verifier|challenge/i;
const SECRET_WORD =
  /^(key|keys|code|codes|auth|authorization|authuser|sess|sid|pass|pwd|sig|sign|state|mail|otp|pin|nonce|ticket|hash|hmac|phone|mobile|user|username|login|invite|magic)$/i;

function decode(text) {
  try {
    return decodeURIComponent(text.replace(/\+/g, " "));
  } catch {
    return text;
  }
}

function isSecretName(name) {
  const words = name.replace(/([a-z\d])([A-Z])/g, "$1 $2").split(/[^A-Za-z\d]+/);
  return SECRET_PART.test(name) || words.some((word) => SECRET_WORD.test(word));
}

const hasEmail = (text) => /[^\s@/]+@[^\s@/]+\.[a-z]/i.test(text);

// Such as an id in a link to reset a password. Words with hyphens are not random.
function isRandom(segment) {
  if (segment.length < 20) return false;
  const changes = segment.match(/\d(?=[a-z])|[a-z](?=\d)/gi)?.length ?? 0;
  const cases = segment.match(/[a-z](?=[A-Z])|[A-Z](?=[a-z])/g)?.length ?? 0;
  return changes >= 3 || /^[a-f\d]{32,}$/i.test(segment) || (cases >= 6 && !/[-_. ]/.test(segment));
}

function cleanPairs(query) {
  return query
    .split("&")
    .map((pair) => {
      const at = pair.indexOf("=");
      if (at < 0) return isRandom(decode(pair)) || pair.length > MAX_VALUE || hasEmail(decode(pair)) ? HIDDEN : pair;
      const value = decode(pair.slice(at + 1));
      if (!value) return pair;
      // The value can be an address with its own secrets.
      const inner = [...value.matchAll(/[?&#;]([^=&?#;]+)=/g)].some(([, name]) => isSecretName(decode(name)));
      const hide = isSecretName(decode(pair.slice(0, at))) || value.length > MAX_VALUE || inner || hasEmail(value);
      return hide ? `${pair.slice(0, at)}=${HIDDEN}` : pair;
    })
    .join("&");
}

const cleanPath = (path) =>
  path
    .split("/")
    .map((segment) => {
      const text = decode(segment);
      return isRandom(text) || hasEmail(text) ? HIDDEN : segment;
    })
    .join("/");

// The part after "#" can be a path, values, or both.
function cleanHash(hash) {
  const [, path, query] = /^([^?]*)(?:\?(.*))?$/s.exec(hash);
  const first = path.includes("=") ? cleanPairs(path) : cleanPath(path);
  return first + (query === undefined ? "" : `?${cleanPairs(query)}`);
}

// A place on a map can be the home of the user. Such as "@12.34567,65.43210" or "!3d12.3!4d65.4".
const PLACE = /-?\d{1,3}\.\d{2,}(,|%2C)(\+|%20)?-?\d{1,3}\.\d{2,}/gi;
const PLACE_PART = /(![1-4]d)-?\d{1,3}\.\d+/g;
// Anyone with the code can ask to join the meeting.
const MEETING = /(meet\.google\.com\/)[a-z]{3}-[a-z]{4}-[a-z]{3}\b/;
const hidePrivate = (text) =>
  text.replace(PLACE, HIDDEN).replace(PLACE_PART, `$1${HIDDEN}`).replace(MEETING, `$1${HIDDEN}`);

export function cleanAddress(address) {
  const [, scheme] = /^([a-z][a-z\d+.-]*):/i.exec(address) ?? [];
  if (/^(data|blob|javascript)$/i.test(scheme ?? "")) return `${scheme}:${HIDDEN}`;
  let link = address;
  try {
    link = cleanLink(address);
  } catch {
    // Not a normal address.
  }
  const [, start, path, query, hash] =
    /^([a-z][a-z\d+.-]*:\/\/[^/?#]*)?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/is.exec(link);
  const cleaned = hidePrivate(
    (start ?? "").replace(/\/\/.*@/, "//") + // A name and a password before the site.
      cleanPath(path) +
      (query === undefined ? "" : `?${cleanPairs(query)}`) +
      (hash === undefined ? "" : `#${cleanHash(hash)}`),
  );
  return cleaned.length > MAX_ADDRESS ? cleaned.slice(0, MAX_ADDRESS - 1) + HIDDEN : cleaned;
}
