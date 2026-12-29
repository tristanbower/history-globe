// Pure view logic (no DOM, no three.js) so it can be tested in node.

// Safari, WKWebView and iOS browsers. Desktop Blink also advertises AppleWebKit.
export function usesWebKit(ua) {
  return /AppleWebKit\//.test(ua) && !/(?:Chrome|Chromium|HeadlessChrome)\//.test(ua);
}

// Preallocate once. Bound the cost of preserved color, HDR, depth and bloom on
// Retina displays, and leave room to grow from a narrow window or a phone.
export function fixedBuffer(w, h, dpr) {
  const width = Math.max(960, w * Math.min(dpr || 1, 2));
  const height = Math.max(720, h * Math.min(dpr || 1, 2));
  const scale = Math.min(1, Math.sqrt(2100000 / (width * height)), 2560 / Math.max(width, height));
  return { width: Math.floor(width * scale), height: Math.floor(height * scale) };
}

/** adaptive resolution: the lowest pixel ratio we will drop to, and how many slow frames trigger a drop */
export const MIN_PR = .8, SLOW_FRAMES = 50;
/** count slow frames on s ({ pr, slow }) and return the pixel ratio the next frame should draw at */
export function adaptRatio(s, dt) {
  if (dt > .030 && dt < .5) s.slow++; else s.slow = Math.max(0, s.slow - .5);
  if (s.slow > SLOW_FRAMES && s.pr > MIN_PR) { s.slow = 0; return Math.max(MIN_PR, s.pr * .8); }
  return s.pr;
}
/** what has to be resized to go from the applied size cur ({ w, h, pr } or null) to w x h at pr; null when nothing changed */
export function fitPlan(cur, w, h, pr) {
  if (w * pr < 1 || h * pr < 1) return null; // keep the last frame during a collapsed viewport
  const sized = !cur || cur.w !== w || cur.h !== h, rated = !cur || cur.pr !== pr;
  return sized || rated ? { sized, rated } : null;
}

/** tells a tap from a drag or a pinch: a tap is one pointer, pressed briefly, that never strayed past slop */
export class Tap {
  constructor({ slop = 6, ms = 500 } = {}) {
    this.slop = slop;
    this.ms = ms;
    this.p = null;
  }
  start(id, x, y, t, primary = true) {
    // A second finger cancels the whole tap, even if the first landed off the globe.
    this.p = primary ? { id, x, y, t } : null;
  }
  move(id, x, y) {
    const p = this.p;
    if (p?.id === id && Math.hypot(x - p.x, y - p.y) > this.slop) this.cancel();
  }
  end(id, x, y, t) {
    const p = this.p;
    this.cancel();
    return p?.id === id && Math.hypot(x - p.x, y - p.y) <= this.slop && t - p.t <= this.ms;
  }
  cancel() { this.p = null; }
}

/** after scrubbing the timeline, resume playback only if it was playing and the playhead is not at the end (play() at the end restarts history) */
export const resumeAfterScrub = (wasPlaying, year, maxYear) => wasPlaying && year < maxYear;
