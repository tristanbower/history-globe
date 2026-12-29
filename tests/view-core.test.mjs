// node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { fixedBuffer, usesWebKit, adaptRatio, fitPlan, Tap, resumeAfterScrub, MIN_PR, SLOW_FRAMES } from "../js/view-core.js";

test("adaptRatio keeps the ratio on fast frames", () => {
  const s = { pr: 2, slow: 0 };
  for (let i = 0; i < 500; i++) assert.equal(adaptRatio(s, 1 / 60), 2);
  assert.equal(s.slow, 0);
});

test("adaptRatio drops 20% after sustained slow frames, then resets the counter", () => {
  const s = { pr: 2, slow: 0 }; let pr = 2, n = 0;
  while (pr === 2 && n <= SLOW_FRAMES) { pr = adaptRatio(s, .05); n++; }
  assert.equal(n, SLOW_FRAMES + 1); assert.equal(pr, 1.6); assert.equal(s.slow, 0);
  assert.equal(s.pr, 2, "does not apply the ratio itself; the caller applies it before drawing");
});

test("adaptRatio never goes below MIN_PR and ignores hitches over half a second", () => {
  const s = { pr: .85, slow: 0 }; let pr = s.pr;
  for (let i = 0; i < 200; i++) { pr = adaptRatio(s, .05); s.pr = pr; }
  assert.equal(pr, MIN_PR);
  const t = { pr: 2, slow: 0 }; for (let i = 0; i < 200; i++) adaptRatio(t, .6); assert.equal(t.slow, 0);
});

test("fitPlan skips unchanged sizes and reports what changed", () => {
  assert.deepEqual(fitPlan(null, 800, 600, 2), { sized: true, rated: true });
  const cur = { w: 800, h: 600, pr: 2 };
  assert.equal(fitPlan(cur, 800, 600, 2), null);
  assert.equal(fitPlan(cur, 0, 600, 1.6), null);
  assert.equal(fitPlan(cur, 800, 1, .8), null);
  assert.deepEqual(fitPlan(cur, 799, 601, 1.6), { sized: true, rated: true });
  assert.deepEqual(fitPlan(cur, 800, 600, 1.6), { sized: false, rated: true });
  assert.deepEqual(fitPlan(cur, 1024, 600, 2), { sized: true, rated: false });
});

test("Tap: a still press is a tap", () => {
  const t = new Tap(); t.start(1, 100, 100, 0); t.move(1, 103, 102); assert.equal(t.end(1, 103, 102, 120), true);
});

test("Tap: a drag that returns to its start is not a tap", () => {
  const t = new Tap(); t.start(1, 100, 100, 0); t.move(1, 160, 100); t.move(1, 101, 100); assert.equal(t.end(1, 101, 100, 300), false);
});

test("Tap: long press and far release are not taps", () => {
  let t = new Tap(); t.start(1, 0, 0, 0); assert.equal(t.end(1, 0, 0, 501), false);
  t = new Tap(); t.start(1, 0, 0, 0); assert.equal(t.end(1, 7, 0, 10), false);
});

test("Tap: a pinch is not a tap, whichever finger lifts first", () => {
  for (const first of [1, 2]) {
    const t = new Tap(); t.start(1, 100, 100, 0, true); t.start(2, 300, 300, 10, false);
    assert.equal(t.end(first, 100, 100, 100), false); assert.equal(t.end(3 - first, 300, 300, 120), false);
  }
});

test("Tap: a second finger landing alone on the canvas cannot select", () => {
  const t = new Tap();
  t.start(2, 100, 100, 0, false);
  assert.equal(t.end(2, 100, 100, 50), false);
});

test("Tap: a cancelled gesture never fires a tap, and the next gesture works", () => {
  const t = new Tap(); t.start(1, 0, 0, 0); t.cancel(); assert.equal(t.end(1, 0, 0, 50), false);
  t.start(2, 0, 0, 100); assert.equal(t.end(2, 0, 0, 150), true);
});

test("Tap: a lost pointerup does not block later taps", () => {
  const t = new Tap(); t.start(1, 0, 0, 0); // its pointerup never arrives
  t.start(2, 5, 5, 1000, true); assert.equal(t.end(2, 5, 5, 1050), true);
});

test("resumeAfterScrub resumes unless scrubbed to the end", () => {
  assert.equal(resumeAfterScrub(true, 1500, 2026), true);
  assert.equal(resumeAfterScrub(true, 2026, 2026), false, "play() at the end would restart history");
  assert.equal(resumeAfterScrub(false, 1500, 2026), false);
});

test("retain WebKit frames including iOS browsers, keep Blink and Gecko adaptive", () => {
  const apple = "Mozilla/5.0 AppleWebKit/605.1.15 (KHTML, like Gecko)";
  for (const suffix of ["", " Version/26.5 Safari/605.1.15", " CriOS/144 Mobile/15E148 Safari/604.1", " FxiOS/131 Safari/605.1"])
    assert.equal(usesWebKit(apple + suffix), true);
  for (const browser of ["Chrome", "HeadlessChrome", "Chromium"])
    assert.equal(usesWebKit(apple + " " + browser + "/151.0 Safari/537.36"), false);
  assert.equal(usesWebKit("Mozilla/5.0 Gecko/20100101 Firefox/150.0"), false);
});

test("WebKit preallocation bounds the HDR budget and survives a collapsed initial viewport", () => {
  assert.deepEqual(fixedBuffer(0, 0, 2), { width: 960, height: 720 });
  assert.deepEqual(fixedBuffer(1200, 800, 1), { width: 1200, height: 800 });
  assert.deepEqual(fixedBuffer(375, 812, 3), fixedBuffer(375, 812, 2));
  for (const [w, h] of [[1440, 900], [3840, 2160], [7680, 550], [600, 3840]]) {
    const { width, height } = fixedBuffer(w, h, 2);
    assert.ok(width * height <= 2100000 && Math.max(width, height) <= 2560);
    assert.ok(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0);
  }
});
