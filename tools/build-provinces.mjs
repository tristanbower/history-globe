// Grows every province seed over real land (multi-source Dijkstra; relief + noise = travel cost),
// so borders follow coasts, mountain chains and look organic. Output: assets/provinces.png (R,G = id; B = coast coverage) + data/provinces-meta.js
import { readFileSync as rd, writeFileSync as wr } from "fs"; import { execSync } from "child_process";
import { PROVINCES } from "../data/provinces.js";
const T = "/tmp/hg/", W = 4096, H = 2048, N = W * H, py = a => execSync(`python3 tools/raster.py ${a}`, { stdio: "inherit" });
py("raster");
const land = new Uint8Array(rd(T + "land.raw")), lakes = new Uint8Array(rd(T + "lakes.raw")), elev = new Uint8Array(rd(T + "elev.raw"));
const px = (lon, lat) => [Math.floor(((lon + 180) / 360 * W + W) % W), Math.min(H - 1, Math.floor((90 - lat) / 180 * H))];
const isLand = new Uint8Array(N); const maxRow = Math.floor((90 + 60) / 180 * H);
for (let i = 0; i < N; i++) isLand[i] = land[i] > 70 && i / W < maxRow ? 1 : 0;
// value noise for organic borders
const R = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const vn = (x, y, p) => { const xi = Math.floor(x), yi = Math.floor(y), f = x - xi, g = y - yi, s = f * f * (3 - 2 * f), t = g * g * (3 - 2 * g), m = v => ((v % p) + p) % p; return (R(m(xi), yi) * (1 - s) + R(m(xi + 1), yi) * s) * (1 - t) + (R(m(xi), yi + 1) * (1 - s) + R(m(xi + 1), yi + 1) * s) * t; };
const cost = new Float32Array(N);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x, n = vn(x / 32, y / 32, 128) * .5 + vn(x / 8, y / 8, 512) * .5, l = elev[y * W + (x + W - 2) % W], r = elev[y * W + (x + 2) % W], u = elev[Math.max(0, y - 2) * W + x], d = elev[Math.min(H - 1, y + 2) * W + x];
  cost[i] = .35 + 1.9 * n * n + Math.min(3.5, Math.hypot(l - r, u - d) / 9) + elev[i] / 200;
}
const id = new Uint16Array(N), dist = new Float32Array(N).fill(Infinity);
// binary heap
let hk = new Float32Array(1 << 23), hv = new Int32Array(1 << 23), hn = 0;
const push = (k, v) => { let i = hn++; while (i) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
const pop = () => { const v = hv[0], k = hk[--hn], w = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = w; return v; };
const cov = new Uint8Array(land); let stamped = [];
for (const p of PROVINCES) {
  let [x, y] = px(p.lon, p.lat), best = -1, bd = 1e9; const c = Math.cos(p.lat * Math.PI / 180), rr = 14;
  for (let dy = -rr; dy <= rr; dy++) for (let dx = -Math.ceil(rr / c); dx <= rr / c; dx++) { const yy = y + dy, xx = (x + dx + W) % W, i = yy * W + xx, d = Math.hypot(dx * c, dy); if (yy >= 0 && yy < H && isLand[i] && !id[i] && d < bd) { bd = d; best = i; } }
  if (best < 0 || bd > 12) { // tiny island: stamp a small disc so it exists on the map
    stamped.push(p.id); const r = 4.2;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -9; dx <= 9; dx++) { const d = Math.hypot(dx * c, dy) + (R(x + dx, y + dy) - .5) * 1.2; const i = (y + dy) * W + (x + dx + W) % W; if (d < r + 1) cov[i] = Math.max(cov[i], 255 * Math.min(1, r + 1 - d)); if (d < r) isLand[i] = 1; }
    best = y * W + x;
  }
  id[best] = p.index; dist[best] = 0; push(0, best);
}
const run = () => { while (hn) { const k = hk[0], i = pop(); if (k > dist[i]) continue; const y = i / W | 0, x = i - y * W, c = Math.cos((90 - (y + .5) / H * 180) * Math.PI / 180);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const yy = y + dy; if (yy < 0 || yy >= H) continue; const j = yy * W + (x + dx + W) % W; if (!isLand[j]) continue; const nd = k + Math.hypot(dx * c, dy) * (cost[i] + cost[j]) * .5; if (nd < dist[j]) { dist[j] = nd; id[j] = id[i]; push(nd, j); } } } };
run();
// unreached islands: whole component takes the nearest seed (by great-circle distance)
const V = PROVINCES.map(p => { const a = p.lat * Math.PI / 180, b = p.lon * Math.PI / 180; return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)]; });
const st = []; let comps = 0;
for (let s = 0; s < N; s++) if (isLand[s] && !id[s]) { comps++; const comp = [s]; st.push(s); id[s] = 65535; let mx = 0, my = 0, mz = 0;
  while (st.length) { const i = st.pop(), y = i / W | 0, x = i - y * W, la = (90 - (y + .5) / H * 180) * Math.PI / 180, lo = ((x + .5) / W * 360 - 180) * Math.PI / 180; mx += Math.cos(la) * Math.cos(lo); my += Math.cos(la) * Math.sin(lo); mz += Math.sin(la);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy; if (yy < 0 || yy >= H) continue; const j = yy * W + (x + dx + W) % W; if (isLand[j] && !id[j]) { id[j] = 65535; st.push(j); comp.push(j); } } }
  const m = Math.hypot(mx, my, mz); let b = -2, bi = 0; V.forEach((v, k) => { const d = (v[0] * mx + v[1] * my + v[2] * mz) / m; if (d > b) { b = d; bi = k + 1; } }); if (b < Math.cos(12 * Math.PI / 180)) bi = 0; for (const i of comp) id[i] = bi; }
// stats
const area = new Float64Array(PROVINCES.length + 1), sx = [...area], sy = [...area], sz = [...area], nb = PROVINCES.map(() => new Set()); nb.unshift(new Set());
for (let i = 0; i < N; i++) { const p = id[i]; if (!p) continue; const y = i / W | 0, x = i - y * W, la = (90 - (y + .5) / H * 180) * Math.PI / 180, lo = ((x + .5) / W * 360 - 180) * Math.PI / 180, a = Math.cos(la) * (40030 / W) * (20015 / H); area[p] += a; sx[p] += a * Math.cos(la) * Math.cos(lo); sy[p] += a * Math.cos(la) * Math.sin(lo); sz[p] += a * Math.sin(la);
  for (const j of [y * W + (x + 1) % W, i + W]) if (j < N && id[j] && id[j] !== p) { nb[p].add(id[j]); nb[id[j]].add(p); } }
const meta = PROVINCES.map((_, k) => { const p = k + 1, m = Math.hypot(sx[p], sy[p], sz[p]) || 1; return [Math.round(area[p] / 1000), +(Math.atan2(sy[p], sx[p]) * 180 / Math.PI).toFixed(1), +(Math.asin(sz[p] / m) * 180 / Math.PI).toFixed(1), [...nb[p]]]; });
wr("data/provinces-meta.js", "// generated by tools/build-provinces.mjs: [area in 1000 km2, centroid lon, centroid lat, [neighbour indices]] in PROVINCES order\nexport default " + JSON.stringify(meta) + ";\n");
// dilate ids into the sea so bilinear taps at the coast always find an owner
let src = id; for (let k = 0; k < 4; k++) { const o = new Uint16Array(src); for (let y = 1; y < H - 1; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (src[i]) continue; const a = src[i - W] || src[i + W] || src[y * W + (x + 1) % W] || src[y * W + (x + W - 1) % W]; if (a) o[i] = a; } src = o; }
const out = new Uint8Array(N * 3); for (let i = 0; i < N; i++) { out[i * 3] = src[i] & 255; out[i * 3 + 1] = src[i] >> 8; let b = cov[i]; if (lakes[i]) b = Math.round(b * (1 - lakes[i] / 255)); out[i * 3 + 2] = Math.round(b / 17) * 17; }
wr(T + "prov.raw", out); py("pack");
console.log("stamped:", stamped.join(" ")); console.log("orphan island comps", comps, "total area Mkm2", (area.reduce((a, b) => a + b) / 1e6).toFixed(1));
console.log("tiny:", meta.map((m, k) => [PROVINCES[k].id, m[0]]).filter(m => m[1] < 4).map(m => m.join(":")).join(" ")); console.log("huge:", meta.map((m, k) => [PROVINCES[k].id, m[0]]).filter(m => m[1] > 900).map(m => m.join(":")).join(" "));
