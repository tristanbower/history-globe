// Pure rules for Google Analytics 4: where it may run, what consent it starts with and which parts of a URL it may see.
// js/analytics.js applies them in the browser; tests/analytics-core.test.mjs checks them in Node.
export const GA_ID = "G-L26JK1Y8P8";
export const PROD_HOSTS = ["www.globeofages.com", "globeofages.com"];
/** localStorage key for the reader's own choice: "on", "off" or absent (regional default) */
export const CHOICE_KEY = "goa-analytics";
// EU 27, plus Iceland, Liechtenstein and Norway (EEA), the UK and Switzerland: analytics cookies wait for consent.
export const CONSENT_REGIONS = ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO", "GB", "CH"];
// The only query parameters analytics may see. The globe's own view state (y, e, m, c, nointro) and campaign tags.
export const KEEP_PARAMS = ["y", "e", "m", "c", "nointro", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id"];
const EMAILISH = /@|%40/i, LONG_DIGITS = /\d[\d\s().-]{7,}\d/;

/** No analytics off the live site (localhost, Vercel previews), when the browser sends Global Privacy Control, or after "off". */
export function shouldLoad({ hostname, gpc = false, choice = null } = {}) {
  return PROD_HOSTS.includes(hostname) && gpc !== true && choice !== "off";
}

/** Consent Mode v2 defaults. Ads signals are denied everywhere (the site runs no ads); analytics waits for consent in CONSENT_REGIONS. */
export function consentDefaults() {
  const ads = { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" };
  return [
    { ...ads, analytics_storage: "denied", region: CONSENT_REGIONS },
    { ...ads, analytics_storage: "granted" },
  ];
}

/** Consent update for a stored choice, or null to keep the regional default. "off" never gets here: the tag does not load. */
export function consentUpdate(choice) {
  return choice === "on" ? { analytics_storage: "granted" } : null;
}

/** origin + path + allow-listed query parameters. Drops the fragment, unknown parameters and any value that looks like an email or phone number. */
export function cleanUrl(href) {
  let u; try { u = new URL(href); } catch { return ""; }
  if (!/^https?:$/.test(u.protocol)) return "";
  const q = new URLSearchParams();
  for (const [k, v] of u.searchParams) if (KEEP_PARAMS.includes(k) && !EMAILISH.test(v) && !LONG_DIGITS.test(v) && v.length <= 100) q.append(k, v);
  const s = q.toString().replace(/=(?=&|$)/g, ""); // keep "?nointro" rather than "?nointro="
  return `${u.origin}${u.pathname}${s ? "?" + s : ""}`;
}

/** Same-origin referrers are cleaned like page URLs; other sites are cut to their origin. */
export function cleanReferrer(ref, origin) {
  let u; try { u = new URL(ref); } catch { return ""; }
  if (!/^https?:$/.test(u.protocol)) return "";
  return u.origin === origin ? cleanUrl(ref) : u.origin + "/";
}

/**
 * Fields for gtag("set", …), which must run BEFORE gtag("js"). This stream's Google tag fires itself when the container
 * starts, and then drops every on-page gtag("config") as a duplicate (tag setting ignoreDupeGtagConfigCalls). "set" fields
 * pushed before "js" are already in the data model when that first page_view is built, so they apply. Measured with
 * the real gtag.js: page_location, page_referrer and allow_google_signals were honoured this way and ignored in "config".
 * Google signals and ad personalization stay off.
 */
export function pageFields(loc, referrer) {
  return {
    page_location: cleanUrl(loc.href),
    page_referrer: cleanReferrer(referrer, loc.origin),
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  };
}
