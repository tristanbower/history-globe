// Pure logic (runs in browser and node): who owns which province in which year, and the non-linear time scale.
import { PROVINCES, PROV_INDEX, expand } from "../data/provinces.js";
export const MIN_Y = -3500, MAX_Y = 2026;
// History speeds up: antiquity is compressed, recent centuries get more room.
const K = [[-3500, 0], [-2000, .10], [-1000, .19], [-500, .26], [1, .36], [500, .46], [1000, .57], [1500, .70], [1800, .83], [1900, .895], [2026, 1]];
const lerpK = (v, a, b) => { if (v <= K[0][a]) return K[0][b]; for (let i = 1; i < K.length; i++) if (v <= K[i][a]) { const p = K[i - 1], q = K[i]; return p[b] + (v - p[a]) / (q[a] - p[a]) * (q[b] - p[b]); } return K[K.length - 1][b]; };
export const yearToT = y => lerpK(y, 0, 1), tToYear = t => lerpK(t, 1, 0);
export const intYear = y => { const r = Math.floor(y); return r === 0 ? 1 : r; };
export const fmtYear = y => y < 0 ? `${-y} BCE` : y < 1000 ? `AD ${y}` : `${y}`;
export const span = o => `${fmtYear(o.start)} – ${o.end >= 2026 ? "present" : fmtYear(o.end)}`;
/** the splash lede once data is loaded; tools/build-seo.mjs writes the same text into index.html so the page does not change it after load */
export const introLede = d => `All of human history and civilization across the globe. ${d.empires.length} empires and states. ${d.peoples.length} peoples. ${d.events.length} events. Fifty-five centuries of everyone wanting that hill.`;
export const alive = (o, y) => y >= o.start && (y < o.end || o.end >= 2026);

/** list: entities with start,end,territory. Owner values are 1-based indexes into list (0 = nobody). */
export function buildOwnership(list) {
  const P = PROVINCES.length, segs = Array.from({ length: P + 1 }, () => []);
  list.forEach((o, li) => {
    const e = li + 1, held = new Map(), close = (p, y) => { segs[p].push({ a: held.get(p), b: y, e }); held.delete(p); };
    for (const k of o.territory || []) {
      const idx = l => expand(l).map(x => PROV_INDEX[x]).filter(Boolean);
      if (k.set) { const s = new Set(idx(k.set)); for (const p of [...held.keys()]) if (!s.has(p)) close(p, k.y); for (const p of s) if (!held.has(p)) held.set(p, k.y); }
      for (const p of idx(k.drop)) if (held.has(p)) close(p, k.y);
      for (const p of idx(k.add)) if (!held.has(p)) held.set(p, k.y);
    }
    const end = o.end >= 2026 ? 1e9 : o.end; for (const p of [...held.keys()]) close(p, end);
  });
  // flatten to breakpoints; the most recent acquirer wins
  const ys = [], os = [];
  for (let p = 0; p <= P; p++) {
    const S = segs[p].filter(s => s.b > s.a), b = [...new Set(S.flatMap(s => [s.a, s.b]))].sort((x, y) => x - y), yy = [], oo = []; let last = 0;
    for (const y of b) { let w = null; for (const s of S) if (s.a <= y && s.b > y && (!w || s.a > w.a || (s.a === w.a && list[s.e - 1].start > list[w.e - 1].start))) w = s; const e = w ? w.e : 0; if (e !== last) { yy.push(y); oo.push(e); last = e; } }
    ys.push(yy); os.push(oo);
  }
  return {
    ys, os,
    at(y, out = new Uint16Array(P + 1)) { for (let p = 1; p <= P; p++) { const a = ys[p]; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= y) lo = m + 1; else hi = m; } out[p] = lo ? os[p][lo - 1] : 0; } return out; }
  };
}
/** area (1000 km2) of every entity sampled along the timeline, plus peaks.
 * Same sums in the same province order as calling own.at() per sample, so results are bit-identical, but:
 * sample years only increase, so each province's breakpoints are walked once; and peak checks at an entity's
 * keyframe years only look at the provinces that entity ever holds. */
export function areaSeries(list, own, meta, N = 480) {
  const P = PROVINCES.length, { ys, os } = own, s = list.map(() => new Float32Array(N + 1)), peak = list.map(() => ({ a: 0, y: 0 })), ptr = new Int32Array(P + 1);
  for (let i = 0; i <= N; i++) { const y = intYear(tToYear(i / N)); for (let p = 1; p <= P; p++) { const a = ys[p]; let k = ptr[p]; while (k < a.length && a[k] <= y) k++; ptr[p] = k; const e = k ? os[p][k - 1] : 0; if (e) s[e - 1][i] += meta[p - 1][0]; } }
  const held = list.map(() => []); for (let p = 1; p <= P; p++) for (const e of new Set(os[p])) if (e) held[e - 1].push(p);
  const ownerAt = (p, y) => { const a = ys[p]; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= y) lo = m + 1; else hi = m; } return lo ? os[p][lo - 1] : 0; };
  list.forEach((o, k) => { const seen = new Set([o.start, ...(o.territory || []).map(t => t.y)]); for (let i = 0; i <= N; i++) if (s[k][i] > peak[k].a) peak[k] = { a: s[k][i], y: intYear(tToYear(i / N)) };
    for (const y of seen) { let a = 0; for (const p of held[k]) if (ownerAt(p, y) === k + 1) a += meta[p - 1][0]; if (a > peak[k].a) peak[k] = { a, y }; } });
  return { s, peak, N };
}
