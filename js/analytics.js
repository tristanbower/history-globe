// Google Analytics 4, loaded on every page. Rules live in analytics-core.js.
// Only runs on the live site, never when the browser sends Global Privacy Control, never after the reader turns it off.
// Also wires the on/off control on /privacy/ (#analytics-choice), which works on any host.
import { GA_ID, CHOICE_KEY, shouldLoad, consentDefaults, consentUpdate, pageFields, cleanUrl } from "./analytics-core.js";

const store = {
  get() { try { return localStorage.getItem(CHOICE_KEY); } catch { return null; } },
  set(v) { try { v ? localStorage.setItem(CHOICE_KEY, v) : localStorage.removeItem(CHOICE_KEY); } catch { /* private mode: choice lasts this page only */ } },
};
const gpc = navigator.globalPrivacyControl === true;

if (shouldLoad({ hostname: location.hostname, gpc, choice: store.get() })) {
  // Clean the address itself before gtag.js reads it. page_location is also set below, but the Google
  // tag's history-change page_views read the live URL, so this is what keeps unknown parameters out of every hit.
  const clean = cleanUrl(location.href);
  if (clean && clean !== location.href.split("#")[0]) history.replaceState(history.state, "", clean.slice(location.origin.length) + location.hash);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); }; // gtag.js needs the arguments object, not an array
  for (const c of consentDefaults()) gtag("consent", "default", c);
  const up = consentUpdate(store.get()); if (up) gtag("consent", "update", up);
  gtag("set", "ads_data_redaction", true);
  gtag("set", pageFields(location, document.referrer)); // before "js": see pageFields in analytics-core.js
  gtag("js", new Date());
  // No "config" command: the stream's Google tag fires itself when the container starts and sends the page_view.
  // An on-page config would be dropped today, and would risk a second page_view if that tag setting changes.
  const s = document.createElement("script"); s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`; document.head.append(s);
}

/** Stop measuring now and remove Google Analytics cookies for this site. */
function stop() {
  window[`ga-disable-${GA_ID}`] = true;
  window.gtag?.("consent", "update", { analytics_storage: "denied" });
  const host = location.hostname, domains = ["", host, "." + host, "." + host.replace(/^www\./, "")];
  for (const [name] of document.cookie.split(/;\s*/).map(c => c.split("="))) if (/^_ga(_|$)/.test(name)) for (const d of domains) document.cookie = `${name}=; Max-Age=0; path=/${d ? "; domain=" + d : ""}`;
}

const box = document.getElementById("analytics-choice");
if (box) {
  const msg = box.querySelector("[data-status]"), btnOn = box.querySelector("[data-choice=on]"), btnOff = box.querySelector("[data-choice=off]");
  const show = () => {
    const c = store.get();
    msg.textContent = gpc ? "Your browser sends Global Privacy Control, so analytics is off on this device."
      : c === "off" ? "Analytics is off on this device."
      : c === "on" ? "You allowed analytics on this device."
      : "You have not chosen. Analytics cookies are off by default in the EEA, UK and Switzerland and on elsewhere.";
    btnOn.disabled = gpc || c === "on"; btnOff.disabled = gpc || c === "off";
  };
  btnOn.onclick = () => { store.set("on"); window[`ga-disable-${GA_ID}`] = false; window.gtag?.("consent", "update", { analytics_storage: "granted" }); show(); };
  btnOff.onclick = () => { store.set("off"); stop(); show(); };
  box.hidden = false; show();
}
