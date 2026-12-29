// Pure view logic (no DOM, no three.js) so it can be tested in node.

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
  constructor({ slop = 6, ms = 500 } = {}) { this.slop = slop; this.ms = ms; this.down = new Set(); this.p = null; }
  start(id, x, y, t, primary = true) {
    if (primary) this.down.clear(); // a new gesture: forget pointers whose up we never saw
    this.down.add(id);
    if (this.down.size === 1) this.p = { id, x, y, t, ok: true }; else if (this.p) this.p.ok = false;
  }
  move(id, x, y) { const p = this.p; if (p && p.id === id && Math.hypot(x - p.x, y - p.y) > this.slop) p.ok = false; }
  /** pointer released: true when it was a tap */
  end(id, x, y, t) {
    this.down.delete(id); const p = this.p; if (!p || p.id !== id) return false; this.p = null;
    return p.ok && Math.hypot(x - p.x, y - p.y) <= this.slop && t - p.t <= this.ms;
  }
  cancel(id) { this.down.delete(id); if (this.p?.id === id) this.p = null; else if (this.p) this.p.ok = false; }
}

/** after scrubbing the timeline, resume playback only if it was playing and the playhead is not at the end (play() at the end restarts history) */
export const resumeAfterScrub = (wasPlaying, year, maxYear) => wasPlaying && year < maxYear;
