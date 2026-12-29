// node tools/gate-view.mjs [site root]   (Node 22+, Chrome, network for the site's CDN imports)
// CHROME_PATH overrides the binary. Set FRAME_DIR to save the before/drop/after PNGs.
import { spawn } from "node:child_process";
import { rmSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, sep } from "node:path";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

const root = await realpath(process.argv[2] || join(import.meta.dirname, ".."));
const W = 1400, H = 860;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json" };
const srv = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(req.url.split("?")[0]);
    const file = await realpath(join(root, path === "/" ? "index.html" : path));
    const type = types[extname(file)];
    if (!file.startsWith(root + sep) || !type) throw Error();
    const body = await readFile(file);
    res.writeHead(200, { "content-type": type }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0, "127.0.0.1");
await once(srv, "listening");
const { port } = srv.address();
const dir = mkdtempSync(join(tmpdir(), "globe-gate-"));
const mac = process.platform === "darwin";
const chrome = process.env.CHROME_PATH || (mac ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const ch = spawn(chrome, [
  "--headless=new", ...(mac ? ["--use-angle=metal"] : []), "--enable-gpu", "--hide-scrollbars",
  "--mute-audio", "--no-first-run", "--disable-extensions", `--user-data-dir=${dir}`,
  "--remote-debugging-port=0", `--window-size=${W},${H}`, "about:blank"
], { stdio: ["ignore", "ignore", "pipe"] });

const timeout = setTimeout(() => { console.error("Chrome gate timed out"); process.exit(2); }, 120000);
process.on("exit", () => {
  ch.kill("SIGKILL");
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch {}
});
const url = await new Promise((resolve, reject) => {
  let log = "";
  ch.once("error", reject);
  ch.once("exit", () => reject(Error(log)));
  ch.stderr.on("data", data => {
    log = (log + data).slice(-4096);
    const match = log.match(/DevTools listening on (ws:\/\/\S+)/);
    if (match) resolve(match[1]);
  });
});
const list = await (await fetch(`http://${new URL(url).host}/json`)).json();
const ws = new WebSocket(list.find(t => t.type === "page").webSocketDebuggerUrl);
await once(ws, "open");
let id = 0;
const pending = new Map(), errors = [];
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject, method });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
ws.onmessage = event => {
  const d = JSON.parse(event.data);
  if (d.id) {
    const request = pending.get(d.id);
    pending.delete(d.id);
    if (d.error) request.reject(Error(request.method + " " + d.error.message));
    else request.resolve(d.result);
  } else if (d.method === "Runtime.exceptionThrown") {
    errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  } else if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") {
    errors.push(d.params.args.map(a => a.value || a.description).join(" ").slice(0, 300));
  }
};
async function ev(expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
const metrics = (w, h) => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: false });
const mouse = (type, x, y, buttons = 0) => send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
const touch = (type, pts) => send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y, i]) => ({ x, y, id: i })) });
const frames = n => ev(`new Promise(r => { let k = 0; const f = () => ++k >= ${n} ? r() : requestAnimationFrame(f); requestAnimationFrame(f); })`);
const results = []; const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); };

await send("Runtime.enable"); await send("Page.enable"); await metrics(W, H); await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
await send("Page.navigate", { url: `http://127.0.0.1:${port}/?nointro&y=1279` });
for (let i = 0; i < 120 && !(await ev("!!window.app?.ready")); i++) await sleep(250);
if (!(await ev("!!window.app?.ready"))) throw Error("App failed to boot: " + errors.join(", "));
await sleep(1500); // intro fly-in
console.log(await ev("({title: document.title, lede: document.querySelector('#ilede').textContent, browser: navigator.userAgent})"));
// Runs in the page. Copy at the end of the actual draw callback, before WebGL
// discards its drawing buffer. A screenshot taken on a later tick misses the flash.
function installProbe() {
  const g = app.globe;
  let phase = "outside", writes = [], samples;
  const bad = [];
  for (const key of ["width", "height"]) {
    const prop = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, key);
    Object.defineProperty(g.el, key, {
      get() { return prop.get.call(this); },
      set(v) {
        writes.push(key);
        if (phase !== "before") bad.push([phase, key]);
        prop.set.call(this, v);
      }
    });
  }
  const bloom = g.bloom.setSize.bind(g.bloom);
  g.bloom.setSize = (...args) => { writes.push("bloom"); return bloom(...args); };
  const compose = g.composer.render.bind(g.composer);
  g.composer.render = dt => { phase = "drawing"; compose(dt); phase = "after"; };
  const draw = g.render.bind(g);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  g.render = dt => {
    phase = "before";
    // Keep the test independent of machine speed between forced transitions.
    if (g.slow < 60) g.slow = 0;
    if (samples?.length === 1) g.slow = 60; // force the threshold on the middle frame
    draw(dt);
    phase = "outside";
    if (!samples) return;
    const { el, pr, w, h } = g, target = g.composer.readBuffer;
    canvas.width = Math.round(w / 2);
    canvas.height = Math.round(h / 2);
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let lit = 0;
    for (let i = 0; i < data.length; i += 4)
      if (Math.max(data[i], data[i+1], data[i+2]) > 32) lit++;
    const synced = w === innerWidth && h === innerHeight && g.camera.aspect === w / h
      && el.width === Math.floor(w * pr) && el.height === Math.floor(h * pr)
      && target.width === el.width && target.height === el.height
      && g.starU.uPR.value === pr && app.markers.capU.pr.value === pr;
    samples.push({ frame: app.frames, pr, lit: lit / (data.length / 4), synced, png: canvas.toDataURL() });
    if (samples.length === 3) { finish(samples); samples = null; }
  };
  let finish;
  app.layers.rotate = false;
  return {
    bad,
    reset() { writes = []; g.slow = 0; },
    sizes() { return { writes, w: g.w, h: g.h, pr: g.pr }; },
    capture() { this.reset(); samples = []; return new Promise(resolve => { finish = resolve; }); }
  };
}
await ev(`window.probe = (${installProbe})(), true`);
const single = ({ writes }) => writes.slice().sort().join() === "bloom,height,width";
const out = process.env.FRAME_DIR;
if (out) mkdirSync(out, { recursive: true });
async function capture(name) {
  const samples = await ev("probe.capture()");
  for (const [i, s] of samples.entries()) {
    if (out) writeFileSync(join(out, name + "-" + i + ".png"), Buffer.from(s.png.split(",")[1], "base64"));
    delete s.png;
  }
  console.log(name, JSON.stringify(samples));
  const [before, drop, after] = samples;
  check(name + " retains globe pixels on the drop frame",
    before.lit > .05 && after.lit > .05 && drop.lit > .8 * Math.min(before.lit, after.lit)
    && before.frame + 1 === drop.frame && drop.frame + 1 === after.frame, samples);
  check(name + " updates targets and uniforms together", samples.every(s => s.synced), samples);
  const sizes = await ev("probe.sizes()");
  check(name + " resizes once", drop.pr < before.pr && after.pr === drop.pr && single(sizes), sizes);
}

await capture("paused");
if (out) {
  const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 88 });
  writeFileSync(join(out, "viewport.jpg"), Buffer.from(shot.data, "base64"));
}
await ev('probe.reset(), dispatchEvent(new Event("resize"))');
await frames(2);
const unchanged = await ev("probe.sizes()");
check("unchanged resize is skipped", !unchanged.writes.length, unchanged);

// Force a real viewport change and an adaptive drop in the same frame.
await ev('probe.reset(), addEventListener("resize", () => { app.globe.slow = 60; }, { once: true })');
await metrics(W - 201, H - 61);
await frames(4);
const combined = await ev("probe.sizes()");
check("combined resize and drop size buffers once", single(combined) && combined.w === W - 201
  && combined.h === H - 61 && combined.pr < unchanged.pr, combined);
await ev("probe.reset()");
await metrics(W, H);
await frames(4);
const restored = await ev("probe.sizes()");
check("viewport resize sizes buffers once", single(restored) && restored.w === W && restored.h === H, restored);

await mouse("mousePressed", W/2, H/2, 1);
await mouse("mouseMoved", W/2 + 50, H/2, 1);
await capture("drag");
await mouse("mouseReleased", W/2 + 50, H/2);
await ev("app.layers.events = app.layers.wonders = false");

// timeline geometry
const tl = await ev(`(() => { const r = document.querySelector("#tl").getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; })()`);
const tx = f => tl.x + tl.w * f;
// 4. scrub to the end while playing: stay at the end, do not restart history
await ev("app.setYear(1279, false), app.play(true), true"); await mouse("mousePressed", tx(.5), tl.y, 1); await mouse("mouseMoved", tx(.8), tl.y, 1); await mouse("mouseMoved", tl.x + tl.w + 40, tl.y, 1); await mouse("mouseReleased", tl.x + tl.w + 40, tl.y); await frames(2);
const d = await ev("({ playing: app.playing, year: app.year })");
check("scrub to end while playing stays at the end", !d.playing && d.year === 2026, d);
// 5. scrub mid-way while playing resumes
await ev("app.setYear(1279, false), app.play(true), true"); await mouse("mousePressed", tx(.5), tl.y, 1); await mouse("mouseMoved", tx(.6), tl.y, 1); await mouse("mouseReleased", tx(.6), tl.y); await frames(2);
const e = await ev("({ playing: app.playing, year: app.year })"); await ev("app.play(false), true");
check("scrub mid-way while playing resumes", e.playing && e.year < 2026 && e.year > 0, e);
// 6. cancelled touch scrub ends the drag (hover must not keep scrubbing) and resumes playback
await ev("app.setYear(1279, false), app.play(true), true"); await touch("touchStart", [[tx(.5), tl.y, 1]]); await touch("touchMove", [[tx(.55), tl.y, 1]]); await touch("touchCancel", []); await frames(2);
const f1 = await ev("({ playing: app.playing, t: app.t })"); await ev("app.play(false), true"); const t0 = await ev("app.t");
await mouse("mouseMoved", tx(.2), tl.y); await mouse("mouseMoved", tx(.25), tl.y); await frames(2); const t1 = await ev("app.t");
check("cancelled scrub resumes playback", f1.playing, f1);
check("cancelled scrub stops scrubbing (hover does not move time)", Math.abs(t1 - t0) < 1e-9, { t0, t1 });

// globe: find a still point over an owned territory
const spot = async () => ev(`(() => { const g = app.globe; for (let r = 0; r < 300; r += 15) for (let k = 0; k < 16; k++) { const x = innerWidth / 2 + Math.cos(k / 16 * 6.283) * r, y = innerHeight / 2 + Math.sin(k / 16 * 6.283) * r, h = g.hit(x, y); if (!h) continue; const p = g.provAt(...h); if (p && app.own[p]) return [x, y]; } return null; })()`);
await ev("app.setYear(1279, false), app.select(null), true"); await sleep(1500); const p = await spot();
check("found a territory to click", !!p, { p });
if (p) {
  const [x, y] = p, sel = () => ev("app.sel?.id ?? null"), reset = async () => { await ev("app.select(null), true"); await sleep(1600); return spot(); };
  // 7. a drag that comes back to its start is not a click
  await mouse("mousePressed", x, y, 1); await mouse("mouseMoved", x + 90, y, 1); await mouse("mouseMoved", x + 1, y, 1); await mouse("mouseReleased", x + 1, y); await frames(2);
  check("drag returning to start does not select", (await sel()) === null, { sel: await sel() });
  // 8. a plain click still selects
  let q = await reset(); await mouse("mousePressed", q[0], q[1], 1); await mouse("mouseReleased", q[0], q[1]); await frames(2);
  const s8 = await sel(); check("plain click still selects", s8 !== null, { sel: s8 });
  // 9. a two-finger pinch is not a tap
  q = await reset(); await touch("touchStart", [[q[0], q[1], 1]]); await touch("touchStart", [[q[0], q[1], 1], [q[0] + 120, q[1] + 60, 2]]); await touch("touchMove", [[q[0] - 3, q[1], 1], [q[0] + 123, q[1] + 60, 2]]); await touch("touchEnd", []); await frames(2);
  check("pinch does not select", (await sel()) === null, { sel: await sel() });
  // 10. a cancelled touch is not a tap, and the next tap works
  q = await reset(); await touch("touchStart", [[q[0], q[1], 3]]); await touch("touchCancel", []); await frames(1);
  check("cancelled touch does not select", (await sel()) === null, { sel: await sel() });
  await touch("touchStart", [[q[0], q[1], 4]]); await touch("touchEnd", []); await frames(2);
  check("tap after a cancelled touch still selects", (await sel()) !== null, { sel: await sel() });
}
await ev("app.select(null), app.layers.events = app.layers.wonders = true, app.setYear(1279, false), app.play(true), true");
await capture("playing");
await ev("app.play(false)");
await metrics(375, 812);
await frames(10);
await touch("touchStart", [[180, 380, 1]]);
await touch("touchMove", [[215, 380, 1]]);
await capture("portrait");
await touch("touchEnd", []);
await ev("probe.reset(), app.globe.slow = 60");
await frames(3);
const floor = await ev("probe.sizes()");
check("stays at the resolution floor without further clears", floor.pr === .8 && !floor.writes.length, floor);
const bad = await ev("probe.bad");
check("canvas writes only occur before drawing within render()", bad.length === 0, bad);
check("no page errors", errors.length === 0, errors.slice(0, 5));

console.log(`\nView gate: ${root}\n`);
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.ok ? "" : "  " + JSON.stringify(r.detail)}`);
const nf = results.filter(r => !r.ok).length;
console.log(`\n${results.length - nf}/${results.length} passed. pr ${await ev("app.globe.pr")}`);
process.exitCode = nf ? 1 : 0;
clearTimeout(timeout);
ws.close();
srv.close();
ch.kill();
