// Removes known tracking codes from a link. Everything else stays exactly as it
// is, because a page can need any other part. Affiliate codes also stay.
const ANYWHERE =
  /^(utm_\w+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|yclid|ysclid|twclid|ttclid|li_fat_id|igshid|igsh|mc_cid|mc_eid|_hsenc|_hsmi|__hstc|__hssc|__hsfp|hsCtaTracking|mkt_tok|vero_id|oly_anon_id|oly_enc_id|_openstat|srsltid|s_kwcid)$/i;

// Short names mean tracking only on these sites.
const BY_SITE = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, /^(si|pp|feature)$/],
  [/(^|\.)(twitter|x)\.com$/, /^(s|t|ref_src|ref_url)$/],
  [/(^|\.)spotify\.com$/, /^si$/],
  [/(^|\.)facebook\.com$/, /^(mibextid|__tn__|__cft__\[\d+\])$/],
  [/(^|\.)linkedin\.com$/, /^(trk|trackingId|lipi)$/],
  [/(^|\.)tiktok\.com$/, /^(is_from_webapp|sender_device|_t|_r)$/],
  [/(^|\.)amazon(\.[a-z]{2,3}){1,2}$/, /^(pd_rd_\w+|pf_rd_\w+|ref_)$/],
  [/(^|\.)google(\.[a-z]{2,3}){1,2}$/, /^(ved|ei|sxsrf|sca_esv|gs_lcp|gs_lp|sclient|uact)$/],
];

function decode(name) {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

export function cleanLink(link) {
  const [, base, query, hash] = /^([^?#]*)(?:\?([^#]*))?(#.*)?$/s.exec(link);
  if (query === undefined) return link;
  const { hostname } = new URL(link);
  const site = BY_SITE.find(([host]) => host.test(hostname))?.[1];
  const parts = query.split("&");
  const kept = parts.filter((part) => {
    const name = decode(part.split("=")[0]);
    return !ANYWHERE.test(name) && !site?.test(name);
  });
  if (kept.length === parts.length) return link;
  return base + (kept.length ? `?${kept.join("&")}` : "") + (hash ?? "");
}

const escape = (text) =>
  text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

// The title as a link for apps such as Slack, and as plain text for the others.
export function titledLink(title, link) {
  const name = title.replace(/^\(\d+\+?\)\s*/, "").trim() || link; // No unread count.
  return {
    name,
    html: `<a href="${escape(link)}">${escape(name)}</a>`,
    text: name === link ? link : `${name} ${link}`,
  };
}
