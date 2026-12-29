// Node 22+, Playwright with WebKit installed, CDN access. No site dependencies.
// npm install --prefix /tmp/globe-test playwright && /tmp/globe-test/node_modules/.bin/playwright install webkit
// NODE_PATH=/tmp/globe-test/node_modules node tools/gate-webkit.mjs [site root]
import { realpath, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { serve } from "./gate-server.mjs";

const { webkit } = createRequire(import.meta.url)("playwright");
const root = await realpath(process.argv[2] || join(import.meta.dirname, ".."));
const out = process.env.FRAME_DIR;
if (out) await mkdir(out, { recursive: true });
const browser = await webkit.launch();
const server = await serve(root);
const errors = [];
function check(name, ok, detail) {
  console.log(ok ? "PASS" : "FAIL", name, JSON.stringify(detail));
  if (!ok) process.exitCode = 1;
}

// Installed after warm-up. Read at render entry, after sizing and after output.
// Deliberately miss one OutputPass to test retention through a late frame.
function probe() {
  const g = app.globe, { el, composer, bloom } = g, gl = g.renderer.getContext();
  const { width, height } = el;
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  ctx.canvas.width = 64; ctx.canvas.height = 40;
  function lit() {
    ctx.clearRect(0, 0, 64, 40);
    ctx.drawImage(el, 0, 0, 64, 40);
    const { data } = ctx.getImageData(0, 0, 64, 40);
    // Bloom can turn the center black while leaving stars and a bright rim.
    let n = 0;
    for (let y = 15; y < 25; y++) for (let x = 24; x < 40; x++) {
      const i = (y * 64 + x) * 4;
      if (Math.max(data[i], data[i + 1], data[i + 2]) > 32) n++;
    }
    return n / 160;
  }
  const stats = window.stats = {
    width, height, attributes: gl.getContextAttributes(), samples: composer.readBuffer.samples,
    frames: 0, writes: 0, disposals: 0, screenClears: 0, badSizes: 0, skipped: 0,
    blankEntry: 0, blankBeforeCompose: 0, blankAfter: 0, minAfter: 1, phases: {}
  };
  new MutationObserver(records => stats.writes += records.length)
    .observe(el, { attributeFilter: ["width", "height"] });
  const targets = [composer.readBuffer, composer.writeBuffer, bloom.renderTargetBright,
    ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical];
  for (const target of targets) target.addEventListener("dispose", () => stats.disposals++);
  const clear = gl.clear.bind(gl);
  gl.clear = mask => {
    if ((mask & gl.COLOR_BUFFER_BIT) && !gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)) stats.screenClears++;
    clear(mask);
  };
  const output = composer.passes.at(-1), present = output.render.bind(output);
  output.render = (...args) => {
    if (window.skipOutput) { window.skipOutput = false; stats.skipped++; return; }
    present(...args);
  };
  const compose = composer.render.bind(composer);
  composer.render = dt => {
    if (lit() < .25) stats.blankBeforeCompose++;
    compose(dt);
  };
  const render = g.render.bind(g);
  window.phase = "paused";
  g.render = dt => {
    if (lit() < .25) stats.blankEntry++;
    g.slow = 60; // challenge the adaptive threshold throughout, including resize
    render(dt);
    stats.frames++;
    stats.phases[window.phase] = (stats.phases[window.phase] || 0) + 1;
    const fraction = lit();
    stats.minAfter = Math.min(stats.minAfter, fraction);
    if (fraction < .25) stats.blankAfter++;
    if (el.width !== width || el.height !== height || composer.readBuffer.width !== width
        || composer.readBuffer.height !== height || gl.isContextLost()) stats.badSizes++;
  };
}

try {
  async function open(width, height, deviceScaleFactor, year) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(`http://127.0.0.1:${server.address().port}/?nointro&y=${year}`);
    await page.waitForFunction(() => window.app?.frames > 10 && !app.globe.fly);
    return page;
  }

  // Exact projection and backing dimensions from a black WebKit resize frame.
  // Replay it without resizing, dragging, changing shaders or forcing a drop.
  const replay = await open(1848, 1135, 1, 1965);
  const pose = await replay.evaluate(() => {
    const g = app.globe;
    g.slow = 0;
    g.camera.position.set(1.5529659448353648, 2.1879417291416954, 1.4504164105738906);
    g.shiftT = g.shift = -44.179943494345245;
    g.shiftYT = g.shiftY = 33.99997650303926;
    g.camera.setViewOffset(1191, 755, g.shift, g.shiftY, 1191, 755);
    g.render(.016);
    g.render(.016);
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.drawImage(g.el, 0, 0, 100, 100);
    const { data } = ctx.getImageData(40, 40, 20, 20);
    let lit = 0;
    for (let i = 0; i < data.length; i += 4)
      if (Math.max(data[i], data[i + 1], data[i + 2]) > 32) lit++;
    return { lit: lit / 400, width: g.el.width, height: g.el.height, bloom: g.bloom.enabled,
      jpeg: g.el.toDataURL("image/jpeg", .9) };
  });
  if (out) await writeFile(join(out, "replay.jpg"), Buffer.from(pose.jpeg.split(",")[1], "base64"));
  delete pose.jpeg;
  check("replayed WebKit pose retains the center with bloom", pose.bloom && pose.lit > .8
    && pose.width === 1848 && pose.height === 1135, pose);
  await replay.close();

  const page = await open(1400, 860, 2, 1279);
  console.log(root, browser.version(), await page.evaluate(() => [navigator.userAgent, devicePixelRatio]));
  const frames = n => page.evaluate(count => new Promise(resolve => {
    function step() { if (--count <= 0) resolve(); else requestAnimationFrame(step); }
    requestAnimationFrame(step);
  }), n);

  // Sample the browser image without WebGL readbacks first. Check the center,
  // away from the HUD, so text on a blank stage cannot pass the pixel test.
  async function screenshot(name) {
    const path = out && join(out, name + ".png");
    const png = await page.screenshot({ path, scale: "css" });
    const fraction = await page.evaluate(async data => {
      const img = new Image();
      img.src = "data:image/png;base64," + data;
      await img.decode();
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.drawImage(img, img.width * .4, img.height * .4, img.width * .2, img.height * .2, 0, 0, 64, 40);
      const pixels = ctx.getImageData(0, 0, 64, 40).data;
      let n = 0;
      for (let i = 0; i < pixels.length; i += 4)
        if (Math.max(pixels[i], pixels[i+1], pixels[i+2]) > 32) n++;
      return n / (64 * 40);
    }, png.toString("base64"));
    check(name + " browser center lit", fraction > .2, fraction);
  }
  await screenshot("desktop");
  await page.evaluate(probe);
  await frames(4);
  const phase = name => page.evaluate(p => { window.phase = p; }, name);
  await phase("rotate");
  const camera = () => page.evaluate(() => app.globe.camera.position.toArray());
  const before = await camera();
  await page.mouse.move(700, 430); await page.mouse.down();
  await page.mouse.move(990, 490, { steps: 20 });
  await frames(4);
  await page.mouse.up();
  const after = await camera();
  check("drag rotated camera", Math.hypot(...before.map((x, i) => x - after[i])) > .1, after);
  await screenshot("rotated");

  await phase("scrub");
  const tl = await page.locator("#tl").boundingBox();
  const move = t => page.mouse.move(tl.x + t * tl.width, tl.y + tl.height / 2, { steps: 12 });
  await move(.12); await page.mouse.down();
  const start = await page.evaluate(() => app.year);
  await move(.95); await frames(4); await page.mouse.up();
  const end = await page.evaluate(() => app.year);
  check("scrub changed year", end - start > 1000, [start, end]);

  await phase("resize");
  const sizes = Array.from({ length: 16 }, (_, i) => [1377 - i * 31, 809 - i * 9]);
  sizes.push([375, 812], [812, 375], [1400, 860]);
  const mismatches = [];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await frames(3);
    const ok = await page.evaluate(([w, h]) => {
      const g = app.globe, box = g.el.getBoundingClientRect();
      return g.w === w && g.h === h && g.camera.aspect === w / h && box.width === w && box.height === h
        && !!g.hit(w / 2, h / 2);
    }, [width, height]);
    if (!ok) mismatches.push([width, height]);
    if (width === 375) await screenshot("portrait");
  }
  check("viewport, projection and picking follow all resizes", !mismatches.length, mismatches);
  await phase("playing");
  await page.evaluate(() => { app.play(true); window.skipOutput = true; });
  await frames(10);
  const s = await page.evaluate(() => ({ ...window.stats, glError: app.globe.renderer.getContext().getError() }));
  console.log("WebKit probe", JSON.stringify(s));
  check("preserved, single-sample, bounded buffers", s.attributes.preserveDrawingBuffer
    && !s.attributes.antialias && s.samples === 0 && s.width * s.height <= 2100000, [s.width, s.height]);
  check("no canvas mutations or target reallocations", !s.writes && !s.disposals && !s.badSizes, [s.writes, s.disposals, s.badSizes]);
  check("no default framebuffer color clears", !s.screenClears, s.screenClears);
  check("previous globe retained at entry and before compose", !s.blankEntry && !s.blankBeforeCompose, [s.blankEntry, s.blankBeforeCompose]);
  check("no blank output including missed presentation", s.skipped === 1 && !s.blankAfter, [s.skipped, s.blankAfter]);
  check("all phases exercised", ["paused", "rotate", "scrub", "resize", "playing"].every(p => s.phases[p] > 0), s.phases);
  check("no WebGL or page errors", !s.glError && !errors.length, [s.glError, errors.slice(0, 5)]);
} finally {
  await browser.close();
  server.close();
}
