// node tools/gate-analytics.mjs [site root]   (Node 22+, Chrome, network for gtag.js, fonts and the 3D library)
// Serves the site locally under the live hostname, loads the real gtag.js and pauses every other outgoing request.
// Analytics hits are recorded and then FAILED, so nothing reaches the Google Analytics property.
// Checks: page_location, page_referrer and Google signals are set on the page (gtag "set" before "js", no "config");
// hits carry no fragment, report text, email or unknown parameters; ads signals are off; the report's GitHub fallback is not recorded as an outbound link; no tag on other hosts, under Global Privacy Control or after "off".
// CHROME_PATH overrides the binary. VERBOSE=1 prints every recorded hit.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile, realpath } from "node:fs/promises";
import { rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname, sep } from "node:path";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

const root = await realpath(process.argv[2] || join(import.meta.dirname, ".."));
const HOST = "www.globeofages.com", REF_HOST = "ref.probe.test", LEAK = "leak.probe@example.com";
let port;
const landing = () => `http://${HOST}:${port}/?nointro&email=${encodeURIComponent(LEAK)}&utm_source=gate#y=1279&e=mongol_empire`;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".txt": "text/plain" };
const srv = createServer(async (req, res) => {
  // another site that links here and sends its full address (with an email in it) as the referrer
  if (req.headers.host?.startsWith(REF_HOST)) return res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><title>ref</title><a id="go" referrerpolicy="unsafe-url" href="${landing()}">to the globe</a>`);
  try {
    let p = decodeURIComponent(req.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
    const f = await realpath(join(root, p)); if (!f.startsWith(root + sep) || !types[extname(f)]) throw Error();
    res.writeHead(200, { "content-type": types[extname(f)] }).end(await readFile(f));
  } catch { res.writeHead(404, { "content-type": "application/json" }).end('{"error":"gate: no api here"}'); }
}).listen(0, "127.0.0.1");
await once(srv, "listening");
port = srv.address().port;
const SITE = `http://${HOST}:${port}`, REF = `http://${REF_HOST}:${port}/article?email=${encodeURIComponent(LEAK)}&q=ann+smith`;

const dir = mkdtempSync(join(tmpdir(), "globe-ga-gate-")), mac = process.platform === "darwin";
const chrome = process.env.CHROME_PATH || (mac ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const ch = spawn(chrome, ["--headless=new", "--mute-audio", "--no-first-run", "--disable-extensions", "--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable",
  `--host-resolver-rules=MAP ${HOST} 127.0.0.1, MAP ${REF_HOST} 127.0.0.1`, `--user-data-dir=${dir}`, "--remote-debugging-port=0", "--window-size=1400,900", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const timeout = setTimeout(() => { console.error("analytics gate timed out"); process.exit(2); }, 180000);
process.on("exit", () => { ch.kill("SIGKILL"); srv.close(); try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch {} });
const wsUrl = await new Promise((ok, no) => { let log = ""; ch.once("exit", () => no(Error(log))); ch.stderr.on("data", d => { log = (log + d).slice(-4096); const m = log.match(/DevTools listening on (ws:\/\/\S+)/); if (m) ok(m[1]); }); });
const ws = new WebSocket((await (await fetch(`http://${new URL(wsUrl).host}/json`)).json()).find(t => t.type === "page").webSocketDebuggerUrl);
await once(ws, "open");

let id = 0; const pending = new Map(), hits = [], other = [], gtagLoads = [];
const send = (method, params = {}) => new Promise((ok, no) => { pending.set(++id, { ok, no, method }); ws.send(JSON.stringify({ id, method, params })); });
// Allowed through: the local site, the referring test site, fonts, the 3D library and gtag.js itself. Everything else is recorded and failed.
const pass = u => [HOST, REF_HOST].includes(u.hostname) || ["fonts.googleapis.com", "fonts.gstatic.com", "cdn.jsdelivr.net"].includes(u.hostname) || (u.hostname === "www.googletagmanager.com" && u.pathname === "/gtag/js");
ws.onmessage = ({ data }) => {
  const d = JSON.parse(data);
  if (d.id) { const r = pending.get(d.id); pending.delete(d.id); d.error ? r.no(Error(`${r.method} ${d.error.message}`)) : r.ok(d.result); return; }
  if (d.method !== "Fetch.requestPaused") return;
  const { requestId, request } = d.params, u = new URL(request.url);
  if (u.hostname === "www.googletagmanager.com" && u.pathname === "/gtag/js") gtagLoads.push(request.url);
  if (pass(u)) { send("Fetch.continueRequest", { requestId }).catch(() => {}); return; }
  (/google-analytics\.com$|analytics\.google\.com$|googletagmanager\.com$|doubleclick\.net$|google\.com$/.test(u.hostname) ? hits : other).push({ url: request.url, body: request.postData || "" });
  send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }).catch(() => {});
};
const ev = async expression => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const until = async (expr, ms = 20000) => { for (const t = Date.now() + ms; Date.now() < t; await sleep(200)) if (await ev(expr)) return true; return false; };
const go = async url => { await send("Page.navigate", { url }); await until("document.readyState === 'complete'"); };
// warn: depends on GA admin settings for the stream, not on site code
const results = []; const check = (name, ok, detail = "", level = "fail") => results.push({ name, ok: !!ok, detail, level });
/** every event in recorded hits, as { url params merged with body line params } */
const events = list => list.filter(h => /\/g\/collect/.test(h.url)).flatMap(h => { const q = Object.fromEntries(new URL(h.url).searchParams); return (h.body ? h.body.split("\r\n").filter(Boolean) : [""]).map(l => ({ ...q, ...Object.fromEntries(new URLSearchParams(l)) })); });

await send("Runtime.enable"); await send("Page.enable"); await send("Network.enable"); await send("Network.setCacheDisabled", { cacheDisabled: true });
await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });

// 1. Arrive from another site (full referrer with an email) at the globe with a fragment, a personal query parameter and a campaign tag
await go(REF); await ev("document.getElementById('go').click(), 1"); await sleep(500);
await until(`location.host === '${HOST}:${port}' && document.readyState === 'complete'`);
check("document.referrer is the full referring URL (so the referrer test is real)", (await ev("document.referrer")) === REF, await ev("document.referrer"));
check("gtag.js requested once with the measurement id", gtagLoads.length === 1 && gtagLoads[0].includes("id=G-L26JK1Y8P8"), gtagLoads.join(" "));
await until("!!window.app?.ready", 40000);
await sleep(3000); // let the first page_view go out
const cookies = await ev("document.cookie");
check("_ga cookie set outside consent regions (gate runs from a non-EEA IP)", /(^|; )_ga=/.test(cookies), cookies.replace(/=[^;]+/g, "=…"));
// history change, as the globe does while scrubbing
await ev("history.replaceState(null, '', location.pathname + location.search + '#y=1500&e=ottoman'), 1"); await sleep(800);
await ev("history.replaceState(null, '', '/?nointro#y=1600'), 1"); await sleep(800);
// Report a mistake with personal text; /api/report 404s here, so the GitHub fallback appears
await ev("document.querySelector('#bReport').click(), 1");
await until("!!document.querySelector('#r-wrong')");
await ev(`(() => { const f = document.querySelector('form.report'); f.elements.wrong.value = 'Wrong border. Email me at ${LEAK} or +1 555 123 4567'; f.elements.name.value = 'Probe Person'; f.requestSubmit(); return 1; })()`);
const fallback = await until("!!document.querySelector('.report .status button.linkish')");
check("report failure shows the GitHub fallback as a button", fallback);
// stub window.open so the gate never opens GitHub; record what would have opened
if (fallback) await ev("window.__opened = []; window.open = (...a) => (window.__opened.push(a), null); document.querySelector('.report .status button.linkish').click(), 1");
const opened = await ev("JSON.stringify(window.__opened || [])");
check("the fallback opens a prefilled GitHub issue in a new tab", /issues\/new\?title=.*&body=/.test(opened) && opened.includes('"_blank","noopener"'), opened.slice(0, 120));
await sleep(1500);
// a real outbound link (Ko-fi), to see whether outbound-click measurement is on
await ev("document.querySelector('#modal') && document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), 1");
await ev("(() => { const a = document.querySelector('#bSupport'); a.addEventListener('click', e => e.preventDefault(), { once: true }); a.click(); return 1; })()");
await sleep(1200);
// 2. A static page, scrolled to the end, then leave so batched events flush
await go(`${SITE}/empires/mongol-empire/`);
await ev("window.scrollTo(0, document.body.scrollHeight), 1"); await sleep(1500);
await go(`${SITE}/privacy/`); await sleep(1500);

const evs = events(hits), all = JSON.stringify(hits);
check("analytics hits were sent (and blocked)", evs.length > 0, `${hits.length} requests, ${evs.length} events: ${[...new Set(evs.map(e => e.en))].join(", ")}`);
check("every hit is for G-L26JK1Y8P8", evs.every(e => e.tid === "G-L26JK1Y8P8"));
check("no hit carries the probe email, phone or name", !/leak\.probe|leak%2Eprobe|555[%+ 20]*123|Probe(%20|\+| )Person/i.test(all) && !all.includes(encodeURIComponent(LEAK)));
check("no hit carries report text or the GitHub issue URL", !/Wrong(%20|\+| )border|issues%2Fnew|issues\/new/i.test(all));
check("no hit carries a URL fragment", evs.every(e => !/#/.test(e.dl || "") && !/#/.test(e.dr || "")), evs.map(e => e.dl).filter(d => d?.includes("#")).join(" "));
const noPort = u => (u || "").replace(`:${port}/`, "/"), first = evs.find(e => e.en === "page_view");
check("address cleaned before the tag: first page_view keeps nointro and utm_source, has no email parameter", noPort(first?.dl) === `http://${HOST}/?nointro&utm_source=gate`, first?.dl);
check("no page_location or referrer carries an email parameter, even redacted", evs.every(e => !/email/i.test(e.dl || "") && !/email/i.test(e.dr || "")), [...new Set(evs.flatMap(e => [e.dl, e.dr]).filter(u => /email/i.test(u || "")))].join(" | "));
check("page_location set on the page is applied (gtag keeps the port only when it uses ours)", first?.dl === `http://${HOST}:${port}/?nointro&utm_source=gate`, `first page_view dl=${first?.dl}`);
check("first page_view: referrer cut to the other site's origin, no path or email", first?.dr === `http://${REF_HOST}:${port}/`, `dr=${first?.dr}`);
// gaf=1 marks gtag resending a hit the gate failed (same _s and _p): not a second page_view
check("exactly one page_view for the landing page (no on-page config, so no duplicate)", evs.filter(e => e.en === "page_view" && e.gaf !== "1" && noPort(e.dl) === `http://${HOST}/?nointro&utm_source=gate`).length === 1, evs.filter(e => e.en === "page_view" && e.gaf !== "1").map(e => e.dl).join(" | "));
check("Google signals off on every hit (ngs=1, set on the page)", evs.every(e => e.ngs === "1"), [...new Set(evs.map(e => e.ngs))].join(","));
check("ads storage denied, analytics granted (gcs=G101)", evs.every(e => e.gcs === "G101"), [...new Set(evs.map(e => e.gcs))].join(","));
check("Google signals off (no google.com/doubleclick ads requests)", !hits.some(h => /doubleclick|google\.com\/(ads|pagead)/.test(h.url)), hits.filter(h => !/\/g\/collect/.test(h.url)).map(h => h.url.slice(0, 80)).join(" "));
const views = evs.filter(e => e.en === "page_view");
check("history changes on the globe do not add page_views (Enhanced measurement > Page changes based on browser history events: OFF)", views.filter(e => /^http:\/\/[^/]+\/(\?|$)/.test(noPort(e.dl)) && e.gaf !== "1").length === 1, views.filter(e => e.gaf !== "1").map(e => e.dl).join(" | "), "warn");
const out = evs.filter(e => e.en === "click");
check("no outbound click event carries a GitHub issue URL", out.every(e => !/github/.test(e["ep.link_url"] || "")), out.map(e => e["ep.link_url"]).join(" ") || "no outbound click events seen (the Ko-fi click is cancelled so no tab opens)");
check("no hashed user-provided data (em/ec params) is sent", !/[?&](em|ec_mode|_upd)=|%26em%3D/.test(all) && evs.every(e => !e.em), "", "fail");
check("no other third parties contacted", other.length === 0, other.map(o => o.url.slice(0, 90)).join(" "));

// 3. Privacy page control: turn analytics off, cookies go, the tag stays away on the next load
check("privacy page shows the analytics control", await ev("!document.querySelector('#analytics-choice').hidden && !!document.querySelector('[data-status]').textContent"));
// the privacy page's own page_view (sent before the reader chose) must be out before we count
for (let i = 0; i < 50 && !events(hits).some(e => e.en === "page_view" && /\/privacy\//.test(e.dl || "")); i++) await sleep(200);
await sleep(500);
await ev("document.querySelector('[data-choice=off]').click(), 1");
check("turning off removes _ga cookies", !/(^|; )_ga/.test(await ev("document.cookie")), await ev("document.cookie"));
const n1 = gtagLoads.length, h1 = hits.length; await go(`${SITE}/`); await sleep(2500);
check("after 'off', gtag.js does not load and nothing is sent", gtagLoads.length === n1 && hits.length === h1, events(hits.slice(h1)).map(e => `${e.en} ${e.dl}`).join(" | ") + (gtagLoads.length !== n1 ? " gtag.js loaded" : ""));
await go(`${SITE}/privacy/`); await ev("document.querySelector('[data-choice=on]').click(), 1"); await go(`${SITE}/about/`); await sleep(2000);
check("after 'on', the tag loads again", gtagLoads.length === n1 + 1);

// 4. Global Privacy Control, then another host
await ev("localStorage.clear(), 1");
const gpc = await send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })" });
const n2 = gtagLoads.length, h2 = hits.length; await go(`${SITE}/about/`); await sleep(2500);
check("with Global Privacy Control, gtag.js does not load and nothing is sent", gtagLoads.length === n2 && hits.length === h2);
await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: gpc.identifier });
await go(`http://127.0.0.1:${port}/about/`); await sleep(2500);
check("on another host (localhost, previews) gtag.js does not load", gtagLoads.length === n2);

if (process.env.VERBOSE) for (const e of evs) console.log(JSON.stringify(e));
clearTimeout(timeout);
for (const r of results) console.log(`${r.ok ? "PASS" : r.level === "warn" ? "WARN" : "FAIL"} ${r.name}${r.detail ? `\n     ${r.detail}` : ""}`);
const bad = results.filter(r => !r.ok && r.level !== "warn").length, warn = results.filter(r => !r.ok && r.level === "warn").length;
console.log(`${results.length - bad - warn}/${results.length} analytics checks passed, ${warn} warning(s) for GA admin settings, ${bad} failure(s).`); process.exit(bad ? 1 : 0);
