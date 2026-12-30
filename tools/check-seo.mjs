// Checks the crawlable side of the site: generated pages up to date, canonical/OG/Twitter meta and the analytics tag on every page,
// sitemap and robots consistent, every internal link and deep link resolves, share image is 1200x630.
// Usage: node tools/check-seo.mjs
import { readFileSync, existsSync, statSync } from "fs"; import { join } from "path";
import { build, SITE, OG_IMAGE, HONEST, empireUrl } from "./build-seo.mjs";
const root = join(import.meta.dirname, ".."); let errs = 0; const E = (f, m) => { errs++; console.log(`ERROR ${f}: ${m}`); };
const fileFor = u => { const p = decodeURIComponent(u.split(/[?#]/)[0]); const f = join(root, p.endsWith("/") ? p + "index.html" : p); return existsSync(f) && statSync(f).isFile() ? f : null; };
const unesc = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const metas = (h, attr, key) => [...h.matchAll(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`, "g"))].map(m => unesc(m[1]));
const VOID = new Set("area base br col embed hr img input link meta source track wbr".split(" "));

const { files, urls, data } = await build();
for (const [f, s] of files) if (!existsSync(join(root, f)) || readFileSync(join(root, f), "utf8") !== s) E(f, "out of date: run node tools/build-seo.mjs");

// robots and sitemap
const robots = readFileSync(join(root, "robots.txt"), "utf8"); if (!robots.includes(`Sitemap: ${SITE}/sitemap.xml`)) E("robots.txt", "no Sitemap line"); if (/^Disallow:\s*\/\s*$/m.test(robots)) E("robots.txt", "disallows everything");
const locs = [...readFileSync(join(root, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
if (new Set(locs).size !== locs.length) E("sitemap.xml", "duplicate URLs"); if (locs.length !== urls.length) E("sitemap.xml", `${locs.length} URLs, expected ${urls.length}`);
for (const l of locs) { if (!l.startsWith(SITE + "/")) E("sitemap.xml", `not on ${SITE}: ${l}`); else if (!fileFor(l.slice(SITE.length))) E("sitemap.xml", `no file for ${l}`); }
for (const o of data.empires) if (!locs.includes(SITE + empireUrl(o))) E("sitemap.xml", `missing empire ${o.id}`);

// every page in the sitemap
const ids = new Set([...data.empires, ...data.peoples].map(o => o.id)), titles = new Map();
for (const l of locs) {
  const path = l.slice(SITE.length), f = fileFor(path), short = f.replace(root + "/", ""), h = readFileSync(f, "utf8");
  const canon = [...h.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map(m => m[1]);
  if (canon.length !== 1 || canon[0] !== l) E(short, `canonical ${canon.join(",") || "missing"}, expected ${l}`);
  const title = unesc(h.match(/<title>([^<]*)<\/title>/)?.[1] || ""); if (!title) E(short, "no title"); else if (titles.has(title)) E(short, `same title as ${titles.get(title)}`); else titles.set(title, short);
  const desc = metas(h, "name", "description")[0] || ""; if (desc.length < 50 || desc.length > 170) E(short, `description is ${desc.length} chars`);
  for (const k of ["og:title", "og:description", "og:url", "og:image", "og:type", "og:site_name"]) if (metas(h, "property", k).length !== 1) E(short, `needs exactly one ${k}`);
  for (const k of ["twitter:card", "twitter:title", "twitter:description", "twitter:image"]) if (metas(h, "name", k).length !== 1) E(short, `needs exactly one ${k}`);
  if (metas(h, "property", "og:url")[0] !== l) E(short, "og:url differs from canonical");
  if (metas(h, "name", "twitter:card")[0] !== "summary_large_image") E(short, "twitter:card should be summary_large_image");
  for (const img of [...metas(h, "property", "og:image"), ...metas(h, "name", "twitter:image")]) if (!img.startsWith(SITE + "/") || !fileFor(img.slice(SITE.length))) E(short, `share image ${img} not found`);
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) E(short, "needs exactly one h1");
  if ((h.match(/<script type="module" src="\/js\/analytics\.js"><\/script>/g) || []).length !== 1) E(short, "needs exactly one /js/analytics.js tag");
  if (/googletagmanager\.com|gtag\(/.test(h)) E(short, "inline Google tag: load it through /js/analytics.js only");
  if (/\b(undefined|NaN)\b|\[object Object\]|>null</.test(h.replace(/<script[\s\S]*?<\/script>/g, ""))) E(short, "undefined/null/NaN leaked into the page");
  // internal links
  for (const [, href] of h.matchAll(/href="([^"]+)"/g)) {
    const u = unesc(href); if (!u.startsWith("/") || u.startsWith("//")) continue;
    const e = u.match(/[#&]e=([^&]+)/)?.[1]; if (e && !ids.has(decodeURIComponent(e))) E(short, `deep link to unknown id ${e}`);
    if (!fileFor(u)) { E(short, `broken link ${u}`); continue; }
    const frag = u.split("#")[1]; if (frag && !frag.includes("=") && !readFileSync(fileFor(u), "utf8").includes(`id="${frag}"`)) E(short, `missing anchor ${u}`);
  }
  if (path.startsWith("/empires/") && !h.includes(HONEST.replace(/'/g, "&#39;"))) E(short, "missing the approximate-borders disclaimer");
  // tag balance (cheap well-formedness check)
  if (path !== "/") { const st = []; for (const [, close, tag, self] of h.replace(/<!--[\s\S]*?-->/g, "").replace(/<script[\s\S]*?<\/script>/g, "").matchAll(/<(\/?)([a-zA-Z][\w-]*)[^>]*?(\/?)>/g)) { const t = tag.toLowerCase(); if (VOID.has(t) || self) continue; if (!close) st.push(t); else if (st.pop() !== t) { E(short, `unbalanced </${t}>`); break; } } if (st.length) E(short, `unclosed <${st.join("><")}>`); }
}
// empire facts on each page come straight from the data
for (const o of data.empires) { const h = readFileSync(fileFor(empireUrl(o)), "utf8"), enc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); for (const k of ["name", "summary", "tagline", "rise", "fall", "legacy", "population"]) if (!h.includes(enc(o[k]))) E(empireUrl(o), `${k} not shown as in data`); }

// share image size from the JPEG header
const jpg = readFileSync(join(root, OG_IMAGE.path)); let w = 0, hgt = 0; for (let i = 2; i < jpg.length;) { const m = jpg[i + 1], len = jpg.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { hgt = jpg.readUInt16BE(i + 5); w = jpg.readUInt16BE(i + 7); break; } i += 2 + len; }
if (w !== OG_IMAGE.w || hgt !== OG_IMAGE.h) E(OG_IMAGE.path, `is ${w}x${hgt}, meta says ${OG_IMAGE.w}x${OG_IMAGE.h}`);
if (jpg.length > 5e6) E(OG_IMAGE.path, "over 5 MB");

// the globe page links to the crawlable pages
const home = readFileSync(join(root, "index.html"), "utf8"); for (const p of ["/empires/", "/about/", "/privacy/", "/contact/"]) if (!home.includes(`href="${p}"`)) E("index.html", `no link to ${p}`);
console.log(`${locs.length} pages checked. ${errs} errors.`); process.exit(errs ? 1 : 0);
