// node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GA_ID, CONSENT_REGIONS, shouldLoad, consentDefaults, consentUpdate, cleanUrl, cleanReferrer, pageFields } from "../js/analytics-core.js";

const SITE = "https://www.globeofages.com";

test("measurement id", () => assert.equal(GA_ID, "G-L26JK1Y8P8"));

test("loads only on the live hosts", () => {
  assert.equal(shouldLoad({ hostname: "www.globeofages.com" }), true);
  assert.equal(shouldLoad({ hostname: "globeofages.com" }), true);
  for (const h of ["localhost", "127.0.0.1", "history-globe-git-x-tristan.vercel.app", "globeofages.com.evil.test", ""]) assert.equal(shouldLoad({ hostname: h }), false, h);
});

test("Global Privacy Control and 'off' stop it loading; 'on' does not", () => {
  assert.equal(shouldLoad({ hostname: "www.globeofages.com", gpc: true }), false);
  assert.equal(shouldLoad({ hostname: "www.globeofages.com", choice: "off" }), false);
  assert.equal(shouldLoad({ hostname: "www.globeofages.com", choice: "on" }), true);
  assert.equal(shouldLoad({ hostname: "www.globeofages.com", gpc: true, choice: "on" }), false);
});

test("consent defaults: ads denied everywhere, analytics denied in EEA/UK/CH and granted elsewhere", () => {
  const [regional, global] = consentDefaults();
  for (const c of [regional, global]) for (const k of ["ad_storage", "ad_user_data", "ad_personalization"]) assert.equal(c[k], "denied", k);
  assert.equal(regional.analytics_storage, "denied"); assert.equal(global.analytics_storage, "granted"); assert.equal(global.region, undefined);
  assert.equal(new Set(regional.region).size, 32); // EU 27 + IS, LI, NO + GB + CH
  for (const cc of ["DE", "FR", "IE", "GB", "CH", "NO", "IS", "LI", "GR"]) assert.ok(regional.region.includes(cc), cc);
  for (const cc of ["US", "CA", "UK", "EL", "EU"]) assert.ok(!regional.region.includes(cc), cc); // GB not UK, GR not EL
  assert.ok(CONSENT_REGIONS.every(cc => /^[A-Z]{2}$/.test(cc)));
});

test("consent update only for an explicit 'on'", () => {
  assert.deepEqual(consentUpdate("on"), { analytics_storage: "granted" });
  assert.equal(consentUpdate(null), null); assert.equal(consentUpdate("off"), null); assert.equal(consentUpdate("junk"), null);
});

test("cleanUrl drops the fragment and keeps the globe's view parameters", () => {
  assert.equal(cleanUrl(`${SITE}/#y=1279&e=mongol_empire&m=peo`), `${SITE}/`);
  assert.equal(cleanUrl(`${SITE}/?nointro#e=rome`), `${SITE}/?nointro`);
  assert.equal(cleanUrl(`${SITE}/?y=-44&e=rome&m=peo&c=12.5,41.9`), `${SITE}/?y=-44&e=rome&m=peo&c=12.5%2C41.9`);
  assert.equal(cleanUrl(`${SITE}/empires/mali/`), `${SITE}/empires/mali/`);
});

test("cleanUrl keeps campaign tags but removes unknown parameters and personal-looking values", () => {
  assert.equal(cleanUrl(`${SITE}/?utm_source=news&utm_medium=email&utm_campaign=launch`), `${SITE}/?utm_source=news&utm_medium=email&utm_campaign=launch`);
  assert.equal(cleanUrl(`${SITE}/?email=a@b.com&name=Ann&token=abc&fbclid=x&gclid=y&y=100`), `${SITE}/?y=100`);
  assert.equal(cleanUrl(`${SITE}/?utm_content=ann%40example.com&utm_source=x`), `${SITE}/?utm_source=x`);
  assert.equal(cleanUrl(`${SITE}/?utm_content=ann@example.com`), `${SITE}/`);
  assert.equal(cleanUrl(`${SITE}/?utm_term=%2B1%20(555)%20123-4567`), `${SITE}/`);
  assert.equal(cleanUrl(`${SITE}/?e=${"x".repeat(101)}`), `${SITE}/`);
  assert.equal(cleanUrl(`${SITE}/?y=2026`), `${SITE}/?y=2026`); // a year is not a phone number
});

test("cleanUrl rejects odd input", () => {
  assert.equal(cleanUrl("not a url"), ""); assert.equal(cleanUrl("javascript:alert(1)"), ""); assert.equal(cleanUrl(undefined), "");
});

test("cleanReferrer: same origin cleaned, other sites cut to origin", () => {
  assert.equal(cleanReferrer(`${SITE}/empires/rome/?email=a@b.c`, SITE), `${SITE}/empires/rome/`);
  assert.equal(cleanReferrer("https://www.google.com/search?q=ann+smith+history", SITE), "https://www.google.com/");
  assert.equal(cleanReferrer("https://mail.example.com/inbox/ann@example.com/msg/1", SITE), "https://mail.example.com/");
  assert.equal(cleanReferrer("", SITE), ""); assert.equal(cleanReferrer("android-app://com.google.android.gm/", SITE), "");
});

test("pageFields: cleaned location and referrer, Google signals and ad personalization off", () => {
  const p = pageFields(new URL(`${SITE}/?nointro&email=a@b.c#y=1`), "https://news.example/a?email=a%40b.c");
  assert.deepEqual(p, { page_location: `${SITE}/?nointro`, page_referrer: "https://news.example/", allow_google_signals: false, allow_ad_personalization_signals: false });
  assert.equal(pageFields(new URL(`${SITE}/`), "").page_referrer, "");
});

test("analytics.js: consent first, fields set before 'js', no on-page config", () => {
  const src = readFileSync(new URL("../js/analytics.js", import.meta.url), "utf8");
  const at = s => { const i = src.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(at('gtag("consent", "default"') < at('gtag("set", pageFields'), "consent before set");
  assert.ok(at('gtag("set", pageFields') < at('gtag("js"'), "set before js");
  assert.ok(!/gtag\("config"/.test(src), "no gtag config call");
});

test("the report fallback to GitHub is a button, not a link analytics would record", () => {
  const src = readFileSync(new URL("../js/report.js", import.meta.url), "utf8");
  assert.ok(!/<a [^>]*>post it on GitHub/.test(src));
  assert.ok(/window\.open\(gh, "_blank", "noopener"\)/.test(src));
  assert.ok(!/\.href = `\$\{REPO\}\/issues\/new/.test(src));
});
