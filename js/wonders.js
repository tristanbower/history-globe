// Miniature world wonders that rise out of the globe. See WonderLayer at the bottom for the runtime API.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import DATA from "../data/extras/wonders-data.js";

/* ------------------------------------------------------------------ materials (shared by every wonder) */

// Colours live in vertex attributes. A little self-light keeps models legible on the night side.
function selfLit(mat, amount) {
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * ${amount.toFixed(3)};`
    );
  };
  mat.customProgramCacheKey = () => "wonder-selflit-" + amount;
  return mat;
}
let MATS = null;
function materials() {
  if (MATS) return MATS;
  const common = { vertexColors: true, flatShading: true, side: THREE.DoubleSide };
  MATS = {
    s: selfLit(new THREE.MeshStandardMaterial({ ...common, roughness: 0.86, metalness: 0 }), 0.12),
    m: selfLit(new THREE.MeshStandardMaterial({ ...common, roughness: 0.36, metalness: 0.5 }), 0.2),
    g: new THREE.MeshStandardMaterial({ color: 0x3a2208, emissive: 0xffb45a, emissiveIntensity: 1.6, roughness: 1 }),
  };
  return MATS;
}

const C = {
  sand: 0xd8bd85, sandD: 0xb8945c, sandstone: 0xc98f5a, stone: 0xaaa497, stoneD: 0x7e786d, basalt: 0x6d6963,
  marble: 0xf0eadc, marbleD: 0xd6ccb8, white: 0xf6f3ea, gold: 0xe3b23f, bronze: 0xb47c3e, brick: 0xa8623f,
  terra: 0xbd6a40, red: 0xa2352b, grass: 0x71854f, leaf: 0x4f7040, earth: 0x94795a, water: 0x3b6f86, wood: 0x6b4c31,
  dark: 0x2c231c, slate: 0x5d6873, lead: 0x8b979f, rose: 0xc98068, verd: 0x74ae9c, copper: 0xb0683d, iron: 0x7a5f4a,
  tileGold: 0xd49a35, blue: 0x2f6f9f, adobe: 0xc09463, glass: 0x8fa9ba,
};

/* ------------------------------------------------------------------ geometry kit
   Everything is bottom-based: y is where a part starts, not its centre (except sph/blob). */

const Y_UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;
const LIFT = 0.03; // model floor above the globe surface, so ground discs never z-fight with it

class Kit {
  constructor() { this.items = []; this.stack = [new THREE.Matrix4()]; this.range = null; this.seed = 7; }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  push(x = 0, y = 0, z = 0, ry = 0, s = 1) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y_UP, ry), new THREE.Vector3(s, s, s));
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
  }
  pop() { this.stack.pop(); }
  /** Parts added inside fn only show for from <= year < to. */
  phase(from, to, fn) { this.range = [from ?? -Infinity, to ?? Infinity]; fn(); this.range = null; }

  put(geo, color, x = 0, y = 0, z = 0, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const n of Object.keys(g.attributes)) if (n !== "position" && n !== "normal") g.deleteAttribute(n);
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position, tris = p.count / 3, cols = new Float32Array(p.count * 3);
    const a = new THREE.Color(color), b = o.c2 !== undefined ? new THREE.Color(o.c2) : null;
    const partTint = 1 + (this.rnd() - 0.5) * 0.06;
    for (let t = 0; t < tris; t++) {
      let c = a;
      if (b) { // alternating gores, optionally twisted
        const i = t * 3, cx = p.getX(i) + p.getX(i + 1) + p.getX(i + 2), cz = p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2);
        const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
        const k = Math.floor((Math.atan2(cx, cz) / TAU + 0.5) * (o.n || 8) + cy * (o.tw || 0) + 100);
        if (k % 2) c = b;
      }
      const f = partTint * (1 + (this.rnd() - 0.5) * 0.04);
      for (let v = 0; v < 3; v++) { const j = (t * 3 + v) * 3; cols[j] = c.r * f; cols[j + 1] = c.g * f; cols[j + 2] = c.b * f; }
    }
    g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    const q = o.q || new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0, "YXZ"));
    const local = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(o.sx || 1, o.sy || 1, o.sz || 1));
    g.applyMatrix4(this.stack[this.stack.length - 1].clone().multiply(local));
    this.items.push({ g, m: o.m || "s", range: this.range });
  }

  box(c, w, h, d, x, y, z, o) { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, h / 2, 0); this.put(g, c, x, y, z, o); }
  cyl(c, rt, rb, h, x, y, z, seg = 8, o) { const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(0, h / 2, 0); this.put(g, c, x, y, z, o); }
  cone(c, r, h, x, y, z, seg = 8, o) { this.cyl(c, 0, r, h, x, y, z, seg, o); }
  sph(c, r, x, y, z, o, seg = 10) { this.put(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)), c, x, y, z, o); }
  blob(c, r, x, y, z, o) { this.put(new THREE.IcosahedronGeometry(r, 0), c, x, y, z, o); }
  dome(c, r, h, x, y, z, seg = 12, o = {}) { this.put(new THREE.SphereGeometry(r, seg, 5, 0, TAU, 0, Math.PI / 2), c, x, y, z, { ...o, sy: h / r }); }
  lathe(c, pts, x, y, z, seg = 12, o = {}) {
    this.put(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg, o.start || 0, o.arc || TAU), c, x, y, z, o);
  }
  /** Stack of centred rectangles [w, d, y, offX, offZ] joined into one solid. */
  loft(c, secs, x = 0, y = 0, z = 0, o) {
    const v = [], quad = (a, b, d, e) => v.push(...a, ...b, ...d, ...a, ...d, ...e);
    const rings = secs.map(([w, d, h, ox = 0, oz = 0]) => [[ox - w / 2, h, oz + d / 2], [ox + w / 2, h, oz + d / 2], [ox + w / 2, h, oz - d / 2], [ox - w / 2, h, oz - d / 2]]);
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < 4; k++) quad(rings[i][k], rings[i][(k + 1) % 4], rings[i + 1][(k + 1) % 4], rings[i + 1][k]);
    quad(rings[0][3], rings[0][2], rings[0][1], rings[0][0]);
    quad(...rings[rings.length - 1]);
    this.tris(c, v, x, y, z, o);
  }
  tris(c, flat, x = 0, y = 0, z = 0, o) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(flat, 3));
    this.put(g, c, x, y, z, o);
  }
  pyr(c, w, h, x, y, z, top = 0, o) { this.loft(c, [[w, w, 0], [w * top, w * top, h]], x, y, z, o); }
  /** Triangular prism, gable end facing +z. */
  gable(c, w, h, d, x, y, z, ry = 0) { this.loft(c, [[w, d, 0], [0.004, d, h]], x, y, z, { ry }); }
  /** Tapered round limb between two points. */
  limb(c, a, b, r1, r2, seg = 6, o = {}) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), len = d.length();
    this.cyl(c, r2, r1, len, a[0], a[1], a[2], seg, { ...o, q: new THREE.Quaternion().setFromUnitVectors(Y_UP, d.normalize()) });
  }
  /** Flat arch-shaped panel facing +z (used for doors, portals, iwans). */
  arch(c, w, h, t, x, y, z, ry = 0, pointed = false, o = {}) {
    const s = new THREE.Shape(), r = w / 2, spring = Math.max(h - r * (pointed ? 1.25 : 1), 0.001);
    s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, spring);
    if (pointed) { s.quadraticCurveTo(r, spring + r * 0.75, 0, h); s.quadraticCurveTo(-r, spring + r * 0.75, -r, spring); }
    else s.absarc(0, spring, r, 0, Math.PI, false);
    const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 4 });
    g.translate(0, 0, -t / 2);
    this.put(g, c, x, y, z, { ...o, ry });
  }
  /** fn(i, angle) in a frame at radius r with local +z pointing outward. */
  ring(n, r, fn, a0 = 0, arc = TAU, sz = 1) {
    for (let i = 0; i < n; i++) { const a = a0 + (arc * i) / n; this.push(Math.cos(a) * r, 0, Math.sin(a) * r * sz, Math.PI / 2 - a); fn(i, a); this.pop(); }
  }
  /** Solid steps, high end at z=0 falling toward +z. */
  stair(c, w, h, len, n, x, y, z, ry = 0) {
    this.push(x, y, z, ry);
    for (let i = 0; i < n; i++) this.box(c, w, (h * (n - i)) / n, len / n, 0, 0, ((i + 0.5) * len) / n);
    this.pop();
  }
  crenels(c, w, d, x, y, z, s = 0.025, gap = 2.2) {
    const nx = Math.max(2, Math.round(w / (s * gap))), nz = Math.max(2, Math.round(d / (s * gap)));
    for (let i = 0; i <= nx; i++) for (const e of [-1, 1]) this.box(c, s, s, s, x - w / 2 + (w * i) / nx, y, z + (e * d) / 2);
    for (let i = 1; i < nz; i++) for (const e of [-1, 1]) this.box(c, s, s, s, x + (e * w) / 2, y, z - d / 2 + (d * i) / nz);
  }
  ground(c, r = 0.62, seg = 28) { this.cyl(c, r, r * 1.04, 0.1, 0, -0.1, 0, seg); }
  tree(x, y, z, s = 0.1, c = C.leaf) { this.cyl(C.wood, s * 0.1, s * 0.14, s * 0.5, x, y, z, 5); this.blob(c, s * 0.45, x, y + s * 0.75, z); }
  cypress(x, y, z, s = 0.14) { this.cone(C.leaf, s * 0.2, s, x, y, z, 6); }
  palm(x, y, z, s = 0.14) {
    this.cyl(C.wood, s * 0.05, s * 0.08, s * 0.8, x, y, z, 5);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; this.limb(C.leaf, [x, y + s * 0.8, z], [x + Math.cos(a) * s * 0.42, y + s * 0.66, z + Math.sin(a) * s * 0.42], s * 0.1, 0.002, 4); }
  }
  /** Hipped East Asian roof, ridge along x. */
  asianRoof(c, w, d, h, x, y, z, ridge = 0.5, o) {
    this.loft(c, [[w * 0.97, d * 0.97, -h * 0.08], [w, d, 0], [w * 0.86, d * 0.8, h * 0.18], [w * 0.7, d * 0.48, h * 0.5], [w * ridge, d * 0.06, h]], x, y, z, o);
    this.box(c, w * ridge + 0.02, h * 0.12, 0.018, x, y + h * 0.95, z, o);
    for (const i of [-1, 1]) for (const k of [-1, 1]) this.limb(c, [x + i * w * 0.44, y + h * 0.05, z + k * d * 0.43], [x + i * w * 0.53, y + h * 0.24, z + k * d * 0.53], h * 0.08, 0.002, 4, o);
  }
  onion(c, R, x, y, z, seg = 12, o = {}) {
    const p = [[0.72, 0], [1, 0.3], [1.02, 0.6], [0.82, 0.95], [0.45, 1.28], [0.16, 1.55], [0.001, 1.9]];
    this.lathe(c, p.map(([r, h]) => [r * R, h * R]), x, y, z, seg, o);
  }

  /** One mesh per (material, year range). */
  finish() {
    const buckets = new Map();
    for (const it of this.items) {
      const key = it.m + (it.range ? it.range.join() : "");
      if (!buckets.has(key)) buckets.set(key, { m: it.m, range: it.range, list: [] });
      buckets.get(key).list.push(it.g);
    }
    const meshes = [], M = materials();
    for (const b of buckets.values()) {
      const geo = mergeGeometries(b.list, false);
      for (const g of b.list) g.dispose();
      geo.translate(0, LIFT, 0);
      const p = geo.attributes.position, c = geo.attributes.color; // contact shading near the ground
      for (let i = 0; i < p.count; i++) { const f = 0.72 + 0.28 * THREE.MathUtils.smoothstep(p.getY(i), 0.0, 0.26); c.setXYZ(i, c.getX(i) * f, c.getY(i) * f, c.getZ(i) * f); }
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, M[b.m]);
      mesh.userData.range = b.range;
      meshes.push(mesh);
    }
    this.items.length = 0;
    return meshes;
  }
}

/* ------------------------------------------------------------------ models */
const BUILD = {};

BUILD.stonehenge = (k) => {
  k.ground(C.grass, 0.62);
  const n = 18, r = 0.46, missing = new Set([5, 6, 10, 13]);
  k.ring(n, r, (i) => { if (!missing.has(i)) k.box(C.stone, 0.085, 0.23, 0.05, 0, 0, 0, { rz: (k.rnd() - 0.5) * 0.05 }); });
  k.ring(n, r * 0.985, (i) => { if (![4, 5, 6, 9, 10, 12, 13, 16].includes(i)) k.box(C.stone, 0.165, 0.045, 0.055, 0, 0.23, 0); }, Math.PI / n);
  // horseshoe of five trilithons, open to the north-east
  k.ring(5, 0.24, (i) => {
    const h = [0.29, 0.32, 0.36, 0.32, 0.29][i];
    for (const s of [-1, 1]) k.box(C.stoneD, 0.07, h, 0.05, s * 0.055, 0, 0);
    if (i !== 1) k.box(C.stoneD, 0.2, 0.05, 0.06, 0, h, 0);
  }, Math.PI * 0.27, Math.PI * 1.35);
  k.box(C.stone, 0.19, 0.045, 0.07, 0.1, 0, 0.52, { ry: 0.5 });
  k.box(C.stone, 0.17, 0.045, 0.06, -0.3, 0, -0.3, { ry: -0.8 });
};

BUILD.giza = (k) => {
  k.ground(C.sand, 0.72);
  const p = (x, z, w, h, casing) => {
    k.pyr(C.sandD, w, h * 0.85, x, 0, z, 0.15);
    if (casing) k.pyr(C.marble, w * 0.41, h * 0.22, x, h * 0.63, z, 0.4); // surviving smooth casing
    k.pyr(C.gold, w * 0.165, h * 0.165, x, h * 0.85, z, 0, { m: "m" });
  };
  p(0.27, -0.23, 0.5, 0.36, false);
  p(-0.17, 0.08, 0.46, 0.34, true);
  p(-0.42, 0.38, 0.23, 0.16, false);
  for (let i = 0; i < 3; i++) k.pyr(C.sandD, 0.075, 0.05, 0.58, 0, -0.33 + i * 0.1, 0);
  // Sphinx, facing east
  k.box(C.sandstone, 0.17, 0.05, 0.065, 0.32, 0, 0.32);
  k.box(C.sandstone, 0.1, 0.02, 0.018, 0.44, 0, 0.345); k.box(C.sandstone, 0.1, 0.02, 0.018, 0.44, 0, 0.295);
  k.loft(C.sandstone, [[0.045, 0.075, 0], [0.05, 0.06, 0.045], [0.03, 0.035, 0.07]], 0.385, 0.045, 0.32);
};

BUILD.ur = (k) => {
  k.ground(C.sand, 0.68);
  const z0 = -0.12;
  k.loft(C.brick, [[0.96, 0.66, 0], [0.9, 0.6, 0.23]], 0, 0, z0);
  k.box(C.sandD, 0.9, 0.018, 0.6, 0, 0.23, z0);
  k.loft(C.brick, [[0.62, 0.42, 0], [0.57, 0.38, 0.15]], 0, 0.248, z0);
  k.box(C.sandD, 0.57, 0.015, 0.38, 0, 0.398, z0);
  k.loft(C.brick, [[0.37, 0.27, 0], [0.34, 0.24, 0.11]], 0, 0.413, z0);
  k.box(C.blue, 0.2, 0.14, 0.15, 0, 0.523, z0); k.box(C.sandD, 0.22, 0.02, 0.17, 0, 0.663, z0);
  k.arch(C.dark, 0.05, 0.09, 0.01, 0, 0.523, z0 + 0.078);
  for (let i = 0; i < 11; i++) { const x = -0.42 + i * 0.084; if (Math.abs(x) > 0.09) k.box(C.brick, 0.03, 0.21, 0.03, x, 0, z0 + 0.315); }
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) k.box(C.brick, 0.03, 0.21, 0.03, s * 0.465, 0, z0 - 0.26 + i * 0.104);
  k.stair(C.sandD, 0.13, 0.25, 0.36, 10, 0, 0, z0 + 0.3);
  for (const s of [-1, 1]) k.stair(C.sandD, 0.09, 0.24, 0.36, 10, s * 0.06, 0, z0 + 0.375, (s * Math.PI) / 2);
  k.stair(C.sandD, 0.1, 0.165, 0.1, 6, 0, 0.248, z0 + 0.19);
  for (const s of [-1, 1]) k.box(C.brick, 0.05, 0.31, 0.07, s * 0.09, 0, z0 + 0.33);
};

BUILD.knossos = (k) => {
  k.ground(C.earth, 0.64);
  const frieze = (x, y, z, w, d) => { k.box(C.red, w + 0.012, 0.025, d + 0.012, x, y, z); k.box(C.marble, w + 0.03, 0.016, d + 0.03, x, y + 0.025, z); };
  const col = (x, y, z, h) => { k.cyl(C.red, 0.02, 0.013, h, x, y, z, 7); k.cyl(C.dark, 0.026, 0.022, 0.018, x, y + h, z, 7); };
  const horns = (x, y, z, s = 1) => { k.box(C.marble, 0.09 * s, 0.018 * s, 0.03 * s, x, y, z); for (const e of [-1, 1]) k.limb(C.marble, [x + e * 0.032 * s, y + 0.01, z], [x + e * 0.05 * s, y + 0.085 * s, z], 0.016 * s, 0.002, 4); };
  k.box(C.sandD, 1.02, 0.05, 0.86, 0, 0, 0);
  const block = (x, z, w, d, h) => { k.box(C.marbleD, w, h, d, x, 0.05, z); frieze(x, 0.05 + h, z, w, d); };
  block(-0.33, 0.0, 0.3, 0.74, 0.2); block(-0.36, -0.06, 0.2, 0.44, 0.34);
  block(0.34, -0.02, 0.28, 0.72, 0.17); block(0.38, -0.12, 0.18, 0.34, 0.31);
  block(0, -0.3, 0.4, 0.2, 0.26); block(0, -0.32, 0.24, 0.14, 0.42);
  // columned upper loggia and north-entrance style portico
  for (let i = 0; i < 4; i++) col(-0.44 + i * 0.075, 0.05, 0.41, 0.17);
  k.box(C.marbleD, 0.3, 0.03, 0.07, -0.33, 0.24, 0.4); k.box(C.dark, 0.26, 0.15, 0.01, -0.33, 0.06, 0.372);
  for (let i = 0; i < 4; i++) col(0.23 + i * 0.075, 0.05, 0.38, 0.14);
  k.box(C.marbleD, 0.3, 0.03, 0.07, 0.34, 0.21, 0.37); k.box(C.dark, 0.24, 0.12, 0.01, 0.34, 0.06, 0.343);
  for (let i = 0; i < 4; i++) col(-0.14 + i * 0.093, 0.35, -0.2, 0.1);
  k.box(C.red, 0.36, 0.022, 0.1, 0, 0.462, -0.22);
  horns(-0.33, 0.272, 0.36); horns(0.34, 0.242, 0.34); horns(0, 0.512, -0.26, 1.5); horns(-0.36, 0.432, 0.12); horns(0.38, 0.4, 0.02);
  k.stair(C.marbleD, 0.24, 0.12, 0.16, 6, 0, 0.05, -0.2);
};

BUILD.karnak = (k) => {
  k.ground(C.sand, 0.68);
  for (const s of [-1, 1]) {
    k.loft(C.sandstone, [[0.42, 0.15, 0], [0.36, 0.1, 0.44]], s * 0.28, 0, 0.18);
    k.loft(C.sandD, [[0.36, 0.1, 0], [0.4, 0.14, 0.035]], s * 0.28, 0.44, 0.18);
    k.box(C.dark, 0.012, 0.36, 0.012, s * 0.2, 0, 0.27); k.box(C.dark, 0.012, 0.36, 0.012, s * 0.36, 0, 0.27);
    for (const x of [0.2, 0.36]) { k.cyl(C.wood, 0.005, 0.008, 0.6, s * x, 0, 0.285, 5); k.box(C.red, 0.055, 0.028, 0.004, s * x + 0.03, 0.56, 0.285); }
    k.loft(C.rose, [[0.055, 0.055, 0], [0.034, 0.034, 0.5]], s * 0.13, 0, 0.36);
    k.pyr(C.gold, 0.034, 0.05, s * 0.13, 0.5, 0.36, 0, { m: "m" });
    for (let i = 0; i < 3; i++) { k.box(C.sandD, 0.05, 0.03, 0.08, s * 0.1, 0, 0.44 + i * 0.09); k.box(C.sandstone, 0.03, 0.04, 0.05, s * 0.1, 0.03, 0.44 + i * 0.09); }
    k.box(C.sandstone, 0.03, 0.2, 0.68, s * 0.42, 0, -0.2);
  }
  k.box(C.sandstone, 0.16, 0.31, 0.1, 0, 0, 0.17); k.loft(C.sandD, [[0.16, 0.1, 0], [0.19, 0.14, 0.03]], 0, 0.31, 0.17);
  k.box(C.dark, 0.075, 0.24, 0.01, 0, 0, 0.225);
  // hypostyle hall: taller central nave
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) {
    const mid = i === 2 || i === 3, h = mid ? 0.32 : 0.23, x = -0.33 + i * 0.132, z = 0.0 - j * 0.115;
    k.cyl(C.sandstone, mid ? 0.027 : 0.022, mid ? 0.03 : 0.025, h, x, 0, z, 8);
    k.cyl(C.terra, mid ? 0.045 : 0.03, 0.026, 0.03, x, h, z, 8);
  }
  for (let i = 0; i < 6; i++) { const mid = i === 2 || i === 3; k.box(C.sandD, 0.05, 0.03, 0.54, -0.33 + i * 0.132, mid ? 0.35 : 0.26, -0.23); }
  for (let j = 0; j < 5; j++) if (j !== 1) k.box(C.sandD, 0.2, 0.022, 0.06, 0, 0.38, -j * 0.115);
  k.box(C.sandstone, 0.5, 0.18, 0.08, 0, 0, -0.55);
};

BUILD.abu_simbel = (k) => {
  k.ground(C.sand, 0.64);
  k.loft(C.sandD, [[1.12, 0.62, 0], [1.04, 0.5, 0.4, 0, -0.03], [0.86, 0.36, 0.7, -0.02, -0.07], [0.5, 0.18, 0.82, 0.03, -0.1]], 0, 0, -0.18);
  k.loft(C.sandstone, [[0.94, 0.16, 0], [0.86, 0.1, 0.66]], 0, 0, 0.1);
  k.loft(C.sandD, [[0.86, 0.1, 0], [0.9, 0.15, 0.04]], 0, 0.64, 0.1);
  for (let i = 0; i < 16; i++) k.box(C.sandstone, 0.03, 0.045, 0.03, -0.41 + i * 0.0547, 0.68, 0.13);
  k.box(C.sandD, 0.96, 0.06, 0.26, 0, 0, 0.27);
  k.box(C.dark, 0.08, 0.2, 0.02, 0, 0.06, 0.18);
  k.box(C.sandstone, 0.05, 0.11, 0.03, 0, 0.31, 0.16);
  const colossus = (x, broken) => {
    k.push(x, 0.06, 0.25);
    k.box(C.sandD, 0.17, 0.17, 0.13, 0, 0, -0.03);
    for (const s of [-1, 1]) { k.box(C.sandstone, 0.055, 0.185, 0.05, s * 0.035, 0, 0.085); k.box(C.sandstone, 0.058, 0.02, 0.09, s * 0.035, 0, 0.1); k.box(C.sandstone, 0.062, 0.05, 0.15, s * 0.035, 0.15, 0.035); }
    if (!broken) {
      k.loft(C.sandstone, [[0.11, 0.08, 0], [0.16, 0.085, 0.13], [0.14, 0.07, 0.16]], 0, 0.17, -0.035);
      for (const s of [-1, 1]) { k.limb(C.sandstone, [s * 0.08, 0.31, -0.03], [s * 0.078, 0.2, -0.01], 0.022, 0.018); k.limb(C.sandstone, [s * 0.078, 0.21, -0.01], [s * 0.04, 0.205, 0.085], 0.018, 0.014); }
      k.loft(C.sandstone, [[0.125, 0.05, 0], [0.115, 0.06, 0.05], [0.07, 0.05, 0.1]], 0, 0.33, -0.045);
      k.box(C.sandD, 0.062, 0.075, 0.03, 0, 0.345, -0.012); k.box(C.sandD, 0.018, 0.04, 0.016, 0, 0.315, 0.004);
      k.cyl(C.sandstone, 0.026, 0.036, 0.085, 0, 0.43, -0.04, 8);
    } else k.box(C.sandstone, 0.1, 0.07, 0.07, 0.04, -0.06, 0.2, { rz: 0.4, ry: 0.5 });
    k.pop();
  };
  colossus(-0.34); colossus(-0.145, true); colossus(0.145); colossus(0.34);
};

BUILD.olmec_head = (k) => {
  k.ground(C.grass, 0.56);
  const b = C.basalt, d = 0x5b5752;
  k.sph(b, 0.38, 0, 0.4, 0, { sx: 1.02, sy: 1.08, sz: 0.95 }, 14);
  k.sph(b, 0.3, 0, 0.23, 0.07, { sx: 1.12, sy: 0.78, sz: 1.0 }, 12);
  k.dome(d, 0.415, 0.36, 0, 0.54, -0.01, 14);                         // helmet
  k.cyl(d, 0.42, 0.425, 0.075, 0, 0.5, -0.01, 14);
  for (let i = -1; i <= 1; i++) k.box(b, 0.07, 0.09, 0.03, i * 0.13, 0.6, 0.375 - Math.abs(i) * 0.03, { ry: i * 0.3, rx: -0.25 });
  for (const s of [-1, 1]) {
    k.box(d, 0.05, 0.3, 0.16, s * 0.385, 0.24, 0.0);                   // ear flaps
    k.cyl(b, 0.05, 0.05, 0.05, s * 0.415, 0.33, 0.02, 10, { rz: Math.PI / 2 });
    k.sph(d, 0.075, s * 0.145, 0.425, 0.325, { sy: 0.5, sz: 0.5 }, 8);
    k.sph(0x89847b, 0.05, s * 0.145, 0.425, 0.345, { sy: 0.45, sz: 0.5 }, 8);
    k.sph(b, 0.05, s * 0.065, 0.315, 0.375, { sy: 0.75, sz: 0.9 }, 7);  // nostrils
    k.box(b, 0.17, 0.03, 0.05, s * 0.145, 0.475, 0.335, { rz: s * -0.12, ry: s * 0.25 });
  }
  k.loft(b, [[0.13, 0.11, 0], [0.06, 0.06, 0.18]], 0, 0.3, 0.355);
  k.sph(d, 0.13, 0, 0.225, 0.335, { sy: 0.32, sz: 0.62 }, 10);
  k.sph(d, 0.12, 0, 0.17, 0.325, { sy: 0.34, sz: 0.62 }, 10);
  k.box(C.dark, 0.18, 0.012, 0.02, 0, 0.192, 0.4);
};

BUILD.hanging_gardens = (k) => {
  k.ground(C.sand, 0.68);
  const tiers = [[1.0, 0.78, 0.0, 0.18], [0.8, 0.6, 0.18, 0.16], [0.6, 0.43, 0.34, 0.15], [0.38, 0.27, 0.49, 0.14]];
  const back = -0.4, greens = [C.leaf, 0x64843f, 0x7d9a50];
  for (const [w, d, y, h] of tiers) {
    const z = back + d / 2;
    k.box(C.sandD, w, h, d, 0, y, z); k.box(C.sand, w + 0.02, 0.02, d + 0.02, 0, y + h - 0.01, z);
    const n = Math.round(w / 0.11);
    for (let i = 0; i < n; i++) k.arch(C.dark, 0.055, h * 0.66, 0.012, -w / 2 + (w * (i + 0.5)) / n, y, z + d / 2 + 0.002);
    const m = Math.round(d / 0.12);
    for (const s of [-1, 1]) for (let i = 0; i < m; i++) k.arch(C.dark, 0.05, h * 0.62, 0.012, s * (w / 2 + 0.002), y, z - d / 2 + (d * (i + 0.5)) / m, Math.PI / 2);
    for (let i = 0; i < w * 22; i++) k.blob(greens[i % 3], 0.028 + k.rnd() * 0.022, -w / 2 + k.rnd() * w, y + h + 0.02, z + d / 2 - 0.02 - k.rnd() * 0.06);
    for (const s of [-1, 1]) for (let i = 0; i < d * 12; i++) k.blob(greens[i % 3], 0.026 + k.rnd() * 0.02, s * (w / 2 - 0.03), y + h + 0.02, z - d / 2 + k.rnd() * d);
    for (let i = 0; i < w * 9; i++) { const l = 0.04 + k.rnd() * 0.07; k.box(greens[i % 3], 0.022, l, 0.018, -w / 2 + k.rnd() * w, y + h - l, z + d / 2 + 0.012); }
  }
  for (const [x, y, z, s] of [[-0.42, 0.18, 0.2, 0.17], [0.42, 0.18, 0.22, 0.18], [0.33, 0.34, 0.1, 0.17], [-0.32, 0.34, 0.08, 0.16], [-0.23, 0.49, -0.04, 0.16], [0.24, 0.49, -0.03, 0.17], [-0.08, 0.63, -0.26, 0.2], [0.1, 0.63, -0.3, 0.17]]) k.palm(x, y, z, s);
  for (const [x, y] of [[-0.12, 0.63], [0.02, 0.63]]) k.tree(x, y, -0.2, 0.14);
  for (const [y, z] of [[0.49, -0.12], [0.34, 0.04], [0.18, 0.21], [0, 0.39]]) k.box(0x7fb4c6, 0.045, y === 0 ? 0.18 : 0.15, 0.012, 0.0, y, z + 0.004);
  k.box(C.water, 0.2, 0.012, 0.12, 0, 0, 0.47);
};

BUILD.parthenon = (k) => {
  k.ground(0xa79c84, 0.64);
  const W = 0.5, D = 1.0, y0 = 0.075, h = 0.225;
  for (let i = 0; i < 3; i++) k.box(C.marbleD, W + 0.1 - i * 0.03, 0.025, D + 0.1 - i * 0.03, 0, i * 0.025, 0);
  const col = (x, z, f = 1) => { k.cyl(C.marble, 0.017, 0.022, h * f, x, y0, z, 8); if (f === 1) k.box(C.marble, 0.05, 0.016, 0.05, x, y0 + h - 0.008, z); };
  const nx = 8, nz = 16, X = (i) => -W / 2 + 0.025 + (i * (W - 0.05)) / (nx - 1), Z = (i) => -D / 2 + 0.025 + (i * (D - 0.05)) / (nz - 1);
  const yE = y0 + h + 0.008;
  k.phase(null, 1687, () => {
    for (let i = 0; i < nx; i++) { col(X(i), Z(0)); col(X(i), Z(nz - 1)); }
    for (let j = 1; j < nz - 1; j++) { col(X(0), Z(j)); col(X(nx - 1), Z(j)); }
    k.box(C.marbleD, W * 0.66, h, D * 0.76, 0, y0, 0);
    k.box(C.marble, W, 0.03, D, 0, yE, 0); k.box(0x7f8fa3, W + 0.004, 0.026, D + 0.004, 0, yE + 0.03, 0); k.box(C.marble, W + 0.05, 0.014, D + 0.05, 0, yE + 0.056, 0);
    k.gable(0xcdb894, W + 0.05, 0.12, D + 0.03, 0, yE + 0.07, 0);
    for (const s of [-1, 1]) k.gable(C.marble, W + 0.05, 0.12, 0.012, 0, yE + 0.07, s * (D / 2 + 0.02));
    for (const s of [-1, 1]) k.gable(C.red, W - 0.07, 0.084, 0.01, 0, yE + 0.08, s * (D / 2 + 0.026));
    k.arch(C.dark, 0.09, 0.17, 0.01, 0, y0, D * 0.38 + 0.004);
  });
  k.phase(1687, null, () => { // roofless ruin with a gap blown in both flanks
    for (let i = 0; i < nx; i++) { col(X(i), Z(0)); col(X(i), Z(nz - 1)); }
    for (let j = 1; j < nz - 1; j++) { const gap = j > 5 && j < 10; if (!gap) { col(X(0), Z(j)); col(X(nx - 1), Z(j)); } else if (j % 2) { col(X(0), Z(j), 0.35); col(X(nx - 1), Z(j), 0.5); } }
    for (const s of [-1, 1]) {
      k.box(C.marble, W, 0.055, 0.045, 0, yE, s * (D / 2 - 0.025));
      for (const e of [-1, 1]) k.box(C.marble, 0.045, 0.05, D * 0.32, e * (W / 2 - 0.022), yE, s * D * 0.34);
      for (const e of [-1, 1]) k.loft(C.marble, [[0.17, 0.04, 0, e * 0.165, 0], [0.004, 0.04, 0.055, e * 0.085, 0]], 0, yE + 0.055, s * (D / 2 - 0.025));
    }
    for (const e of [-1, 1]) k.box(C.marbleD, 0.03, h * 0.75, D * 0.2, e * 0.15, y0, -D * 0.26);
    k.box(C.marbleD, 0.33, h * 0.9, 0.03, 0, y0, -D * 0.36);
    for (let i = 0; i < 9; i++) k.box(C.marbleD, 0.05, 0.03, 0.035, (k.rnd() - 0.5) * 0.36, y0, (k.rnd() - 0.4) * 0.5, { ry: k.rnd() * 3 });
  });
};

BUILD.persepolis = (k) => {
  k.ground(C.sand, 0.68);
  k.box(C.sandD, 1.08, 0.1, 0.78, 0, 0, -0.08);
  k.crenels(C.sand, 1.06, 0.76, 0, 0.1, -0.08, 0.02, 3);
  for (const s of [-1, 1]) k.stair(C.stone, 0.09, 0.1, 0.26, 8, -0.28 + s * 0.03, 0, 0.355, (s * Math.PI) / 2);
  k.box(C.stone, 0.12, 0.1, 0.09, -0.28, 0, 0.355);
  // Apadana: columned hall with corner towers and an open portico
  const ax = 0.14, az = -0.14, y = 0.1;
  k.box(C.stone, 0.62, 0.045, 0.56, ax, y, az);
  k.box(C.adobe, 0.42, 0.29, 0.34, ax, y + 0.045, az - 0.07);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box(C.adobe, 0.1, 0.37, 0.1, ax + sx * 0.25, y + 0.045, az + sz * 0.215); k.crenels(C.sand, 0.09, 0.09, ax + sx * 0.25, y + 0.415, az + sz * 0.215, 0.022, 2); }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) { const x = ax - 0.165 + i * 0.066, z = az + 0.15 + j * 0.085; k.cyl(C.marble, 0.01, 0.014, 0.265, x, y + 0.045, z, 7); k.box(C.marbleD, 0.045, 0.022, 0.02, x, y + 0.3, z); }
  k.box(C.red, 0.41, 0.025, 0.55, ax, y + 0.325, az); k.box(C.gold, 0.42, 0.014, 0.56, ax, y + 0.35, az, { m: "m" });
  k.box(C.dark, 0.36, 0.25, 0.01, ax, y + 0.045, az + 0.105);
  k.stair(C.stone, 0.22, 0.045, 0.08, 4, ax, y, az + 0.28);
  // Gate of All Nations with winged bulls
  k.box(C.adobe, 0.2, 0.25, 0.18, -0.35, y, 0.12); k.crenels(C.sand, 0.19, 0.17, -0.35, y + 0.25, 0.12, 0.02, 2);
  k.box(C.dark, 0.075, 0.18, 0.01, -0.35, y, 0.213);
  for (const s of [-1, 1]) { k.box(C.stone, 0.036, 0.1, 0.08, -0.35 + s * 0.06, y, 0.235); k.box(C.stone, 0.032, 0.05, 0.034, -0.35 + s * 0.06, y + 0.1, 0.262); }
  // free-standing columns with double-bull capitals
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const x = -0.45 + i * 0.09, z = -0.4 + j * 0.1; k.cyl(C.marble, 0.011, 0.015, 0.3, x, y, z, 7); k.box(C.marbleD, 0.055, 0.03, 0.022, x, y + 0.3, z); }
};
BUILD.colossus = (k) => {
  k.ground(C.water, 0.56); k.cyl(C.stoneD, 0.34, 0.42, 0.06, 0, 0, 0, 9);
  k.loft(C.marble, [[0.36, 0.36, 0], [0.33, 0.33, 0.04]], 0, 0.06, 0); k.loft(C.marble, [[0.28, 0.28, 0], [0.26, 0.26, 0.14]], 0, 0.1, 0); k.box(C.marbleD, 0.31, 0.025, 0.31, 0, 0.24, 0);
  const B = C.bronze, m = { m: "m" }, P = 0.265;
  const L = (a, b, r1, r2, n = 8) => k.limb(B, [a[0], a[1] + P, a[2]], [b[0], b[1] + P, b[2]], r1, r2, n, m);
  L([-0.055, 0, 0.03], [-0.05, 0.19, 0.035], 0.024, 0.036); L([-0.05, 0.18, 0.035], [-0.045, 0.37, 0], 0.036, 0.05);
  L([0.06, 0, -0.01], [0.055, 0.19, 0.0], 0.024, 0.036); L([0.055, 0.18, 0], [0.045, 0.37, 0], 0.036, 0.05);
  for (const [x, z] of [[-0.055, 0.05], [0.06, 0.01]]) k.box(B, 0.045, 0.025, 0.095, x, P, z, m);
  k.cyl(B, 0.075, 0.105, 0.11, 0, P + 0.3, 0, 9, { ...m, sz: 0.8 });
  k.loft(B, [[0.14, 0.095, 0], [0.13, 0.09, 0.07], [0.21, 0.12, 0.19], [0.2, 0.09, 0.235], [0.07, 0.06, 0.255]], 0, P + 0.39, 0, m);
  L([0, 0.63, 0], [0, 0.69, 0.005], 0.03, 0.028); k.sph(B, 0.055, 0, P + 0.725, 0.01, { ...m, sy: 1.18 });
  for (let i = -4; i <= 4; i++) { const a = i * 0.36, s = Math.sin(a), c = Math.cos(a); k.limb(C.gold, [s * 0.05, P + 0.745 + c * 0.05, 0], [s * 0.125, P + 0.745 + c * 0.125, -0.005], 0.012, 0.001, 4, m); }
  L([0.1, 0.6, 0], [0.18, 0.7, 0.03], 0.032, 0.026); L([0.18, 0.7, 0.03], [0.17, 0.86, 0.04], 0.026, 0.018);
  L([-0.1, 0.6, 0], [-0.17, 0.46, 0], 0.032, 0.026); L([-0.17, 0.46, 0], [-0.14, 0.34, 0.07], 0.026, 0.018);
  k.loft(B, [[0.03, 0.05, 0], [0.05, 0.07, 0.36], [0.03, 0.04, 0.46]], -0.165, P + 0.05, 0.01, m);
  k.cone(C.gold, 0.035, 0.07, 0.17, P + 0.87, 0.04, 7, { ...m, rx: Math.PI }); k.cyl(C.gold, 0.035, 0.015, 0.05, 0.17, P + 0.86, 0.04, 8, m);
  k.cone(C.gold, 0.032, 0.09, 0.17, P + 0.905, 0.04, 6, { m: "g" });
};

BUILD.lighthouse = (k) => {
  k.ground(C.water, 0.56); k.cyl(C.stoneD, 0.42, 0.48, 0.045, 0, 0, 0, 9);
  k.box(C.marbleD, 0.56, 0.075, 0.56, 0, 0.045, 0); k.crenels(C.marbleD, 0.54, 0.54, 0, 0.12, 0, 0.022, 2.4);
  k.stair(C.marbleD, 0.1, 0.075, 0.14, 5, 0, 0.045, 0.28);
  k.loft(C.marble, [[0.28, 0.28, 0], [0.22, 0.22, 0.5]], 0, 0.12, 0); k.box(C.marbleD, 0.255, 0.025, 0.255, 0, 0.62, 0);
  for (const a of [0, 1, 2, 3]) { k.push(0, 0, 0, (a * Math.PI) / 2); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) k.box(C.dark, 0.018, 0.035, 0.01, s * 0.05, 0.2 + i * 0.085, 0.133 - i * 0.0052); k.pop(); }
  k.arch(C.dark, 0.06, 0.1, 0.02, 0, 0.12, 0.14);
  for (const s of [-1, 1]) for (const t of [-1, 1]) k.cone(C.bronze, 0.016, 0.06, s * 0.11, 0.645, t * 0.11, 5, { m: "m" });
  k.cyl(C.marble, 0.075, 0.09, 0.25, 0, 0.645, 0, 8); k.cyl(C.marbleD, 0.092, 0.092, 0.02, 0, 0.895, 0, 8);
  k.cyl(C.marble, 0.05, 0.055, 0.07, 0, 0.915, 0, 10);
  k.ring(6, 0.045, () => k.cyl(C.marble, 0.008, 0.008, 0.09, 0, 0.985, 0, 5));
  k.cone(C.gold, 0.032, 0.085, 0, 0.985, 0, 7, { m: "g" });
  k.cyl(C.marbleD, 0.06, 0.06, 0.014, 0, 1.075, 0, 10); k.cone(C.marbleD, 0.055, 0.045, 0, 1.089, 0, 10);
  k.limb(C.bronze, [0, 1.12, 0], [0, 1.2, 0], 0.018, 0.012, 6, { m: "m" }); k.sph(C.bronze, 0.014, 0, 1.212, 0, { m: "m" }, 6);
};

BUILD.sanchi = (k) => {
  k.ground(C.grass, 0.64);
  k.cyl(C.sandD, 0.43, 0.45, 0.11, 0, 0, 0, 24); k.cyl(C.sand, 0.445, 0.445, 0.014, 0, 0.11, 0, 24);
  k.ring(28, 0.43, () => k.box(C.sand, 0.014, 0.05, 0.014, 0, 0.124, 0)); k.lathe(C.sand, [[0.424, 0.16], [0.44, 0.16], [0.44, 0.178], [0.424, 0.178]], 0, 0, 0, 24);
  k.lathe(C.marbleD, [[0.38, 0], [0.385, 0.08], [0.35, 0.2], [0.27, 0.3], [0.17, 0.355], [0.001, 0.36]], 0, 0.124, 0, 20);
  k.box(C.sand, 0.15, 0.07, 0.15, 0, 0.48, 0); k.box(C.sandD, 0.17, 0.014, 0.17, 0, 0.545, 0);
  k.cyl(C.sandD, 0.01, 0.012, 0.22, 0, 0.55, 0, 6);
  [0.085, 0.065, 0.045].forEach((r, i) => k.cyl(C.sand, r * 0.75, r, 0.018, 0, 0.61 + i * 0.055, 0, 12));
  k.ring(40, 0.55, (i) => { if (i % 10 > 0) k.box(C.sandD, 0.018, 0.085, 0.018, 0, 0, 0); });
  for (let q = 0; q < 4; q++) k.lathe(C.sandD, [[0.543, 0.05], [0.557, 0.05], [0.557, 0.072], [0.543, 0.072]], 0, 0, 0, 7, { start: q * Math.PI / 2 + 0.17, arc: Math.PI / 2 - 0.34 });
  k.ring(4, 0.57, () => { // toranas
    for (const s of [-1, 1]) { k.box(C.sandstone, 0.03, 0.27, 0.03, s * 0.065, 0, 0); k.box(C.sandstone, 0.042, 0.03, 0.042, s * 0.065, 0.2, 0); }
    for (let i = 0; i < 3; i++) { const y = 0.23 + i * 0.05; k.box(C.sandstone, 0.21, 0.018, 0.022, 0, y + 0.008, 0); for (const s of [-1, 1]) { k.box(C.sandstone, 0.05, 0.018, 0.024, s * 0.115, y + 0.002, 0, { rz: s * -0.22 }); k.cyl(C.sandstone, 0.015, 0.015, 0.024, s * 0.14, y + 0.004, 0.012, 8, { rx: -Math.PI / 2 }); } }
    for (const s of [-1, 1]) k.box(C.sandstone, 0.012, 0.1, 0.016, s * 0.03, 0.24, 0);
    k.cyl(C.sandstone, 0.022, 0.022, 0.012, 0, 0.385, 0.006, 10, { rx: -Math.PI / 2 });
  });
};

BUILD.great_wall = (k) => {
  k.ground(C.grass, 0.68);
  const P = [[-0.62, 0.2, 0.13], [-0.36, -0.02, 0.34], [-0.05, 0.12, 0.2], [0.26, -0.1, 0.42], [0.6, 0.06, 0.2]];
  P.forEach(([x, z, y], i) => { const r = [0.2, 0.32, 0.3, 0.36, 0.22][i]; k.cyl(i % 2 ? 0x62794a : 0x7a8b57, 0.07, r, y, x * 0.93, 0, z, 7, { ry: i }); });
  for (const [x, z, r, h] of [[-0.15, -0.34, 0.26, 0.26], [0.12, 0.38, 0.24, 0.13], [0.42, -0.36, 0.2, 0.22], [-0.42, -0.3, 0.2, 0.16], [-0.3, 0.38, 0.2, 0.1]]) k.cyl(0x66804c, 0.03, r, h, x, 0, z, 7, { ry: x * 9 });
  for (let i = 0; i + 1 < P.length; i++) {
    const [x0, z0, y0] = P[i], [x1, z1, y1] = P[i + 1], len = Math.hypot(x1 - x0, z1 - z0), n = 7, ry = -Math.atan2(z1 - z0, x1 - x0);
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n, sag = Math.sin(t * Math.PI) * 0.025, y = y0 + (y1 - y0) * t - sag + 0.03;
      k.push(x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t, ry);
      k.box(C.stone, len / n + 0.012, y, 0.085, 0, 0, 0);
      for (const s of [-1, 1]) for (const e of [-1, 1]) k.box(C.marbleD, len / n / 3.4, 0.026, 0.014, (e * len) / n / 4, y, s * 0.036);
      k.pop();
    }
  }
  P.forEach(([x, z, y], i) => {
    const big = i % 2 === 1, w = big ? 0.15 : 0.12, h = big ? 0.17 : 0.12;
    k.push(x, 0, z, i % 2 ? 0.25 : -0.3);
    k.loft(C.stone, [[w * 1.12, w * 1.12, 0], [w, w, y + h]]); k.box(C.marbleD, w + 0.02, 0.014, w + 0.02, 0, y + h, 0); k.crenels(C.stone, w, w, 0, y + h + 0.014, 0, 0.024, 1.9);
    for (let a = 0; a < 4; a++) { k.push(0, 0, 0, (a * Math.PI) / 2); for (const s of [-1, 1]) k.arch(C.dark, 0.026, 0.045, 0.012, s * w * 0.24, y + h * 0.5, w / 2 + 0.004); k.pop(); }
    k.pop();
  });
  for (let i = 0; i < 14; i++) { const a = k.rnd() * TAU, r = 0.5 + k.rnd() * 0.12; if (Math.abs(Math.sin(a)) > 0.45) k.tree(Math.cos(a) * r, 0, Math.sin(a) * r, 0.08); }
};

BUILD.terracotta = (k) => {
  k.ground(C.earth, 0.68);
  k.loft(C.grass, [[1.0, 0.56, 0], [0.62, 0.34, 0.2], [0.56, 0.3, 0.22], [0.26, 0.14, 0.36]], 0, 0, -0.32);
  for (const x of [-0.5, -0.36, 0.38, 0.52]) k.tree(x, 0, -0.02, 0.1);
  const z0 = 0.28;
  k.box(C.sandD, 1.06, 0.04, 0.5, 0, 0, z0); k.box(0x6d5439, 0.98, 0.006, 0.42, 0, 0.038, z0);
  for (let j = 0; j < 5; j++) k.box(C.sandD, 0.98, 0.028, 0.022, 0, 0.04, z0 - 0.21 + j * 0.105);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 12; i++) {
    const x = -0.44 + i * 0.08, z = z0 - 0.157 + j * 0.105, c = (i + j) % 3 ? C.terra : 0xa8623f;
    k.cyl(c, 0.014, 0.017, 0.06, x, 0.04, z, 5); k.loft(c, [[0.04, 0.026, 0], [0.046, 0.028, 0.05], [0.02, 0.018, 0.062]], x, 0.09, z);
    k.sph(0xc98a63, 0.0145, x, 0.166, z, {}, 6); k.blob(C.dark, 0.0085, x + 0.004, 0.183, z - 0.002);
  }
};

BUILD.petra = (k) => {
  k.ground(C.sandstone, 0.62);
  const R = C.rose, D = 0xb06a53, H = 0xdc9a7f;
  k.loft(D, [[1.04, 0.46, 0], [1.0, 0.42, 0.5, 0.01, 0], [0.84, 0.34, 0.92, -0.03, -0.02], [0.5, 0.2, 1.04, 0.05, -0.04]], 0, 0, -0.24);
  k.loft(R, [[0.24, 0.62, 0], [0.2, 0.52, 0.45, -0.02, -0.02], [0.13, 0.34, 0.86, -0.03, -0.08]], -0.44, 0, 0.0);
  k.loft(R, [[0.24, 0.56, 0], [0.18, 0.5, 0.4, 0.02, -0.02], [0.12, 0.3, 0.76, 0.03, -0.08]], 0.45, 0, -0.02);
  const f = 0.04; k.box(H, 0.62, 0.86, 0.08, 0, 0, f - 0.06);
  k.box(D, 0.64, 0.03, 0.18, 0, 0, f + 0.05);
  const col = (x, y, h, z) => { k.cyl(H, 0.02, 0.023, h, x, y, z, 8); k.box(H, 0.055, 0.018, 0.05, x, y + h - 0.006, z); };
  for (const x of [-0.27, -0.18, -0.075, 0.075, 0.18, 0.27]) col(x, 0.03, 0.34, f + 0.045);
  k.box(H, 0.62, 0.045, 0.1, 0, 0.38, f + 0.03); k.gable(H, 0.34, 0.065, 0.1, 0, 0.425, f + 0.035);
  k.box(C.dark, 0.1, 0.25, 0.01, 0, 0.03, f - 0.012); for (const s of [-1, 1]) k.box(0x8e4f3d, 0.05, 0.17, 0.01, s * 0.225, 0.08, f - 0.012);
  k.box(R, 0.62, 0.05, 0.08, 0, 0.47, f + 0.0);
  // upper storey: split pediment around a round tholos
  for (const s of [-1, 1]) { for (const x of [0.275, 0.17]) col(s * x, 0.52, 0.2, f + 0.035); k.box(H, 0.15, 0.03, 0.09, s * 0.222, 0.73, f + 0.02); k.loft(H, [[0.15, 0.09, 0], [0.012, 0.09, 0.07, s * -0.069, 0]], s * 0.222, 0.76, f + 0.02); }
  k.cyl(R, 0.06, 0.06, 0.2, 0, 0.52, f + 0.03, 12);
  k.push(0, 0, f + 0.03); k.ring(8, 0.076, () => k.cyl(H, 0.012, 0.012, 0.2, 0, 0.52, 0, 6)); k.pop();
  k.cyl(H, 0.1, 0.1, 0.028, 0, 0.72, f + 0.03, 12); k.cone(H, 0.095, 0.075, 0, 0.748, f + 0.03, 12); k.sph(H, 0.026, 0, 0.845, f + 0.03, { sy: 1.3 }, 8);
};

BUILD.colosseum = (k) => {
  k.ground(C.sandD, 0.64);
  const SZ = 0.84, T = C.marbleD, wall = (r, y, h, t, o) => k.lathe(T, [[r - t, y], [r, y], [r, y + h], [r - t, y + h], [r - t, y]], 0, 0, 0, o.seg || 40, { ...o, sz: SZ });
  const arches = (r, y, w, h, n, a0, arc) => k.ring(n, r, () => k.arch(C.dark, w, h, 0.012, 0, y, 0.0), a0, arc, SZ);
  // seating bowl and arena
  k.lathe(C.stone, [[0.27, 0.05], [0.33, 0.1], [0.33, 0.12], [0.39, 0.18], [0.39, 0.2], [0.455, 0.27]], 0, 0, 0, 36, { sz: SZ });
  k.lathe(C.stoneD, [[0.27, 0], [0.27, 0.05]], 0, 0, 0, 36, { sz: SZ }); k.cyl(C.sand, 0.27, 0.27, 0.012, 0, 0, 0, 36, { sz: SZ });
  k.phase(null, 1349, () => {
    wall(0.52, 0, 0.4, 0.055, {});
    for (const y of [0.1, 0.2, 0.3, 0.392]) k.lathe(C.marble, [[0.5, y], [0.532, y], [0.532, y + 0.014], [0.5, y + 0.014]], 0, 0, 0, 40, { sz: SZ });
    for (const y of [0.01, 0.114, 0.214]) arches(0.521, y, 0.045, 0.074, 36, 0, TAU);
    k.ring(18, 0.521, () => k.box(C.dark, 0.022, 0.03, 0.012, 0, 0.345, 0), 0.05, TAU, SZ);
  });
  k.phase(1349, null, () => { // the tall outer ring survives only on the north side
    wall(0.455, 0, 0.25, 0.05, {}); for (const y of [0.115, 0.236]) k.lathe(C.marble, [[0.44, y], [0.466, y], [0.466, y + 0.014], [0.44, y + 0.014]], 0, 0, 0, 40, { sz: SZ });
    for (const y of [0.012, 0.13]) arches(0.456, y, 0.045, 0.08, 34, 0, TAU);
    const st = Math.PI * 0.55, ar = Math.PI * 0.95; // lathe angle runs from +z; this span is the back
    wall(0.52, 0, 0.4, 0.045, { start: st, arc: ar, seg: 22 });
    for (const y of [0.1, 0.2, 0.3, 0.392]) k.lathe(C.marble, [[0.5, y], [0.532, y], [0.532, y + 0.014], [0.5, y + 0.014]], 0, 0, 0, 22, { sz: SZ, start: st, arc: ar });
    const a0 = Math.PI / 2 - st - ar + 0.05; for (const y of [0.01, 0.114, 0.214]) arches(0.521, y, 0.045, 0.074, 18, a0, ar);
    k.lathe(T, [[0.475, 0], [0.52, 0], [0.52, 0.27], [0.475, 0.27]], 0, 0, 0, 3, { sz: SZ, start: st - 0.16, arc: 0.16 });
  });
};

BUILD.pyramid_sun = (k) => {
  k.ground(C.earth, 0.72);
  const c = 0xb08a68, c2 = 0x98704f, T = [[1.0, 0.72, 0.13], [0.7, 0.52, 0.1], [0.5, 0.38, 0.06], [0.36, 0.24, 0.08], [0.2, 0.14, 0.05]];
  let y = 0; T.forEach(([a, b, h], i) => { k.loft(i % 2 ? c2 : c, [[a, a, 0], [b + 0.02, b + 0.02, h]], 0, y, -0.06); k.box(C.sand, b + 0.03, 0.01, b + 0.03, 0, y + h - 0.004, -0.06); y += h; });
  k.loft(c, [[0.36, 0.2, 0], [0.3, 0.15, 0.09]], 0, 0, 0.48); k.stair(C.sand, 0.12, 0.09, 0.1, 6, 0, 0, 0.55);
  let yy = 0; T.forEach(([a, b, h], i) => { k.stair(C.sand, 0.13 - i * 0.012, h, (a - b) / 2, 6, 0, yy, b / 2 - 0.06); yy += h; });
  k.box(C.red, 0.1, 0.055, 0.08, 0, y, -0.07); k.loft(C.sandD, [[0.12, 0.1, 0], [0.07, 0.05, 0.035]], 0, y + 0.055, -0.07);
};

BUILD.aksum = (k) => {
  k.ground(C.grass, 0.54); k.box(C.stone, 0.74, 0.03, 0.4, 0, 0, 0); k.box(C.stoneD, 0.62, 0.025, 0.3, 0, 0.03, 0);
  const stele = (x, z, w, h, n) => {
    k.push(x, 0.055, z); const d = w * 0.62, G = 0x9c978d;
    k.box(C.stoneD, w * 1.5, 0.025, d * 1.6, 0, 0, 0); k.loft(G, [[w, d, 0], [w * 0.68, d * 0.68, h]]);
    k.cyl(G, w * 0.34, w * 0.34, d * 0.68, 0, h, -d * 0.34, 14, { rx: Math.PI / 2 }); k.cyl(C.stoneD, w * 0.17, w * 0.17, d * 0.74, 0, h + w * 0.04, -d * 0.37, 10, { rx: Math.PI / 2 });
    k.box(C.dark, w * 0.32, h * 0.055, 0.008, 0, 0.03, d / 2);
    for (let i = 1; i <= n; i++) { const t = i / (n + 1), s = 1 - 0.32 * t, y = h * t; k.box(C.stoneD, w * s * 1.05, h * 0.012, d * s * 1.07, 0, y, 0); for (const e of [-1, 1]) k.box(C.dark, w * 0.15, h * 0.035, d * s * 1.03, e * w * 0.2 * s, y + (h / (n + 1)) * 0.38, 0); }
    k.pop();
  };
  stele(0, 0, 0.13, 0.94, 9); stele(-0.24, 0.02, 0.1, 0.62, 6); stele(0.23, 0.03, 0.085, 0.46, 4);
  for (let i = 0; i < 4; i++) k.box(0x9c978d, 0.13, 0.06, 0.09, -0.3 + i * 0.17, 0, 0.32, { ry: 0.12 * (i - 1.5), rz: 0.04 });
  k.tree(0.42, 0, -0.18, 0.15); k.tree(-0.42, 0, -0.2, 0.13);
};

BUILD.hagia_sophia = (k) => {
  k.ground(C.stone, 0.68);
  const W = 0xd6a184, L = C.lead, win = (n, r, y, h, a0 = 0, arc = TAU) => k.ring(n, r, () => k.arch(C.dark, 0.018, h, 0.01, 0, y, 0), a0, arc);
  k.box(W, 0.84, 0.2, 0.68, 0, 0, 0); k.box(L, 0.86, 0.016, 0.7, 0, 0.2, 0);
  k.box(W, 0.5, 0.4, 0.46, 0, 0, 0); k.box(L, 0.52, 0.014, 0.48, 0, 0.4, 0);
  for (const s of [-1, 1]) for (const x of [-0.17, 0.17]) { k.loft(W, [[0.09, 0.15, 0], [0.08, 0.1, 0.42, 0, s * -0.02]], x, 0, s * 0.28); k.loft(L, [[0.09, 0.11, 0], [0.06, 0.05, 0.03]], x, 0.42, s * 0.262); }
  for (const s of [-1, 1]) { // tympana and windows on the long sides
    k.arch(W, 0.3, 0.27, 0.03, 0, 0.18, s * 0.235); for (let i = 0; i < 5; i++) k.arch(C.dark, 0.025, 0.05, 0.01, -0.1 + i * 0.05, 0.27, s * 0.253); for (let i = 0; i < 3; i++) k.arch(C.dark, 0.025, 0.045, 0.01, -0.05 + i * 0.05, 0.34, s * 0.253);
    for (let i = 0; i < 9; i++) if (i !== 2 && i !== 6) k.arch(C.dark, 0.032, 0.07, 0.01, -0.36 + i * 0.09, 0.08, s * 0.342);
    // half-domes stepping up to the main dome
    k.cyl(W, 0.215, 0.215, 0.12, s * 0.24, 0.2, 0, 16); k.dome(L, 0.225, 0.14, s * 0.24, 0.32, 0, 16);
    for (const t of [-1, 1]) { k.cyl(W, 0.095, 0.095, 0.08, s * 0.34, 0.2, t * 0.17, 10); k.dome(L, 0.1, 0.07, s * 0.34, 0.28, t * 0.17, 10); }
  }
  k.cyl(W, 0.225, 0.235, 0.06, 0, 0.414, 0, 24); win(20, 0.229, 0.42, 0.042);
  k.dome(L, 0.225, 0.155, 0, 0.474, 0, 24); k.limb(C.gold, [0, 0.62, 0], [0, 0.7, 0], 0.012, 0.003, 6, { m: "m" });
  k.phase(1500, null, () => {
    for (const x of [-0.45, 0.45]) for (const z of [-0.37, 0.37]) {
      k.box(C.marbleD, 0.07, 0.2, 0.07, x, 0, z); k.cyl(C.marble, 0.022, 0.026, 0.5, x, 0.2, z, 10); k.cyl(C.marbleD, 0.038, 0.024, 0.025, x, 0.52, z, 10);
      k.cyl(C.marble, 0.018, 0.018, 0.07, x, 0.7, z, 10); k.cone(C.slate, 0.026, 0.15, x, 0.75, z, 10);
    }
  });
};

BUILD.dome_rock = (k) => {
  k.ground(C.marbleD, 0.7); k.box(C.marble, 0.96, 0.035, 0.96, 0, 0, 0);
  const q = Math.PI / 8, o = { ry: q }; // flat face toward +z
  k.cyl(C.marble, 0.42, 0.42, 0.1, 0, 0.035, 0, 8, o); k.cyl(C.blue, 0.42, 0.42, 0.115, 0, 0.135, 0, 8, o); k.cyl(C.gold, 0.427, 0.427, 0.012, 0, 0.245, 0, 8, o); k.cyl(C.lead, 0.24, 0.41, 0.045, 0, 0.255, 0, 8, o);
  k.ring(8, 0.42 * Math.cos(q), (i) => {
    for (let j = -2; j <= 2; j++) k.arch(j === 0 && i % 2 === 0 ? C.dark : 0x1f4f73, 0.036, 0.13, 0.01, j * 0.058, 0.07, 0.003);
    if (i % 2 === 0) { k.box(C.marble, 0.1, 0.09, 0.05, 0, 0.035, 0.02); k.arch(C.dark, 0.05, 0.07, 0.01, 0, 0.035, 0.048); }
  });
  k.cyl(C.blue, 0.205, 0.205, 0.13, 0, 0.285, 0, 20); k.ring(16, 0.206, () => k.arch(C.marble, 0.03, 0.07, 0.008, 0, 0.315, 0)); k.cyl(C.gold, 0.217, 0.217, 0.014, 0, 0.415, 0, 20, { m: "m" });
  k.lathe(C.gold, [[0.205, 0], [0.222, 0.06], [0.215, 0.13], [0.175, 0.2], [0.11, 0.25], [0.045, 0.28], [0.001, 0.295]], 0, 0.428, 0, 24, { m: "m" });
  k.limb(C.gold, [0, 0.71, 0], [0, 0.79, 0], 0.012, 0.004, 6, { m: "m" }); k.put(new THREE.TorusGeometry(0.02, 0.005, 5, 12), C.gold, 0, 0.805, 0, { m: "m" });
};

BUILD.tikal = (k) => {
  k.ground(C.grass, 0.6);
  const c = 0xbdb39c, c2 = 0xa39a84; let y = 0;
  const w0 = 0.72, w1 = 0.32, n = 9, h = 0.066;
  for (let i = 0; i < n; i++) { const a = w0 + ((w1 - w0) * i) / n, b = a - 0.03; k.loft(i % 2 ? c2 : c, [[a, a * 0.92, 0], [b, b * 0.92, h]], 0, y, -0.03); y += h; }
  const N = 18; for (let i = 0; i < N; i++) { const t = i / N; k.box(C.marbleD, 0.17, (y * (i + 1)) / N, 0.05, 0, 0, 0.36 - t * 0.21); }
  k.box(c2, 0.32, 0.02, 0.28, 0, y, -0.04); y += 0.02;
  k.box(c, 0.26, 0.12, 0.18, 0, y, -0.06); for (const x of [-0.075, 0, 0.075]) k.box(C.dark, 0.036, 0.085, 0.01, x, y, 0.032);
  k.loft(C.terra, [[0.28, 0.2, 0], [0.22, 0.14, 0.055]], 0, y + 0.12, -0.06);
  k.loft(c, [[0.21, 0.08, 0], [0.18, 0.06, 0.13], [0.12, 0.045, 0.21]], 0, y + 0.175, -0.09); k.box(C.terra, 0.09, 0.09, 0.012, 0, y + 0.2, -0.05);
  for (let i = 0; i < 22; i++) { const a = -0.3 + (i / 21) * (Math.PI + 0.6) + Math.PI; const r = 0.49 + k.rnd() * 0.09; k.tree(Math.cos(a) * r, 0, Math.sin(a) * r, 0.13 + k.rnd() * 0.07, i % 2 ? C.leaf : 0x5f7f45); }
};

BUILD.borobudur = (k) => {
  k.ground(C.grass, 0.7);
  const c = 0x8b857a, c2 = 0x767066; let y = 0;
  [[1.04, 0.05], [0.94, 0.055], [0.84, 0.055], [0.74, 0.055], [0.64, 0.055]].forEach(([w, h], i) => {
    k.box(i % 2 ? c2 : c, w, h, w * 0.8, 0, y, 0); k.box(i % 2 ? c2 : c, w * 0.8, h, w, 0, y, 0);
    for (let a = 0; a < 4; a++) { k.push(0, 0, 0, (a * Math.PI) / 2); k.box(c, w * 0.8, 0.022, 0.016, 0, y + h, w / 2 - 0.01); for (let j = 0; j < 7; j++) if (j !== 3) k.pyr(c2, 0.026, 0.035, -w * 0.36 + (j * w * 0.72) / 6, y + h + 0.018, w / 2 - 0.012, 0.2); k.pop(); }
    y += h;
  });
  for (let a = 0; a < 4; a++) { k.push(0, 0, 0, (a * Math.PI) / 2); for (let i = 0; i < 5; i++) k.stair(C.stone, 0.07, 0.055, 0.05, 4, 0, i * 0.055, 0.52 - i * 0.05); k.pop(); }
  const bell = (s) => { k.cyl(c, s * 0.9, s, s * 0.3, 0, 0, 0, 8); k.lathe(C.stone, [[s * 0.82, s * 0.3], [s * 0.8, s * 0.8], [s * 0.55, s * 1.3], [s * 0.2, s * 1.5]], 0, 0, 0, 8); k.cone(c2, s * 0.2, s * 0.8, 0, s * 1.45, 0, 6); };
  for (const [r, n] of [[0.27, 18], [0.2, 14], [0.13, 9]]) { k.cyl(c, r + 0.03, r + 0.035, 0.04, 0, y, 0, 28); y += 0.04; k.ring(n, r, () => { k.push(0, y, 0); bell(0.025); k.pop(); }); }
  k.push(0, y, 0); bell(0.095); k.pop();
};

BUILD.chichen_itza = (k) => {
  k.ground(C.grass, 0.68);
  const c = 0xcfc8b4, c2 = 0xb7af9a, n = 9, h = 0.052; let y = 0;
  for (let i = 0; i < n; i++) { const a = 0.9 - i * 0.063, b = a - 0.026; k.loft(i % 2 ? c2 : c, [[a, a, 0], [b, b, h]], 0, y, 0); y += h; }
  for (let a = 0; a < 4; a++) {
    k.push(0, 0, 0, (a * Math.PI) / 2);
    k.stair(C.marble, 0.15, y, 0.36, 18, 0, 0, 0.17);
    for (const s of [-1, 1]) k.tris(c2, prismSlope(s * 0.092, 0.022, y + 0.02, 0.17, 0.55));
    if (a === 0) for (const s of [-1, 1]) { k.box(C.stone, 0.036, 0.04, 0.07, s * 0.092, 0, 0.575); k.box(C.stone, 0.042, 0.022, 0.045, s * 0.092, 0.03, 0.6); } // serpent heads
    k.pop();
  }
  k.box(c, 0.36, 0.014, 0.36, 0, y, 0);
  k.box(c, 0.25, 0.13, 0.25, 0, y + 0.014, 0); k.box(c2, 0.27, 0.022, 0.27, 0, y + 0.1, 0); k.box(c2, 0.265, 0.016, 0.265, 0, y + 0.144, 0); k.crenels(c, 0.25, 0.25, 0, y + 0.16, 0, 0.02, 2.6);
  for (let a = 0; a < 4; a++) { k.push(0, 0, 0, (a * Math.PI) / 2); if (a) k.box(C.dark, 0.05, 0.08, 0.01, 0, y + 0.014, 0.126); else for (const x of [-0.055, 0, 0.055]) k.box(C.dark, 0.036, 0.08, 0.01, x, y + 0.014, 0.126); k.pop(); }
};
/** Sloping wedge: height h at z0 falling to 0 at z1, width w centred on x. */
function prismSlope(x, w, h, z0, z1) {
  const a = x - w / 2, b = x + w / 2;
  const A = [a, 0, z0], B = [a, h, z0], D = [a, 0, z1], E = [b, 0, z0], F = [b, h, z0], G = [b, 0, z1];
  return [A, D, B, E, F, G, B, D, G, B, G, F, A, B, F, A, F, E].flat();
}

BUILD.angkor_wat = (k) => {
  k.ground(C.water, 0.74);
  const c = 0x9d927f, c2 = 0x857a69, R = 0x6f675c;
  k.box(C.grass, 1.1, 0.02, 0.96, 0, 0, -0.05); k.box(C.stone, 0.09, 0.034, 0.44, 0, 0, 0.5);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) k.palm(s * (0.14 + (i % 2) * 0.09), 0.02, 0.4 - (i >> 1) * 0.1, 0.12);
  // three nested galleries
  const gallery = (w, d, y, h, z) => {
    k.box(c, w, h, d, 0, y, z);
    for (const s of [-1, 1]) { k.gable(R, 0.07, 0.035, w + 0.02, 0, y + h, z + s * (d / 2 - 0.03), Math.PI / 2); k.gable(R, 0.07, 0.035, d + 0.02, s * (w / 2 - 0.03), y + h, z); }
    const n = Math.round(w / 0.045); for (let i = 0; i < n; i++) if (Math.abs(i - (n - 1) / 2) > 1) k.box(C.dark, 0.018, h * 0.55, 0.008, -w / 2 + (w * (i + 0.5)) / n, y + h * 0.25, z + d / 2 + 0.002);
  };
  gallery(1.0, 0.82, 0.02, 0.09, -0.07); gallery(0.68, 0.54, 0.11, 0.1, -0.09); k.loft(c2, [[0.48, 0.44, 0], [0.42, 0.38, 0.13]], 0, 0.21, -0.1); gallery(0.42, 0.38, 0.33, 0.06, -0.1);
  const bud = (x, z, y, s) => {
    k.box(c, 0.1 * s, 0.09 * s, 0.1 * s, x, y, z); k.box(c2, 0.13 * s, 0.06 * s, 0.06 * s, x, y, z); k.box(c2, 0.06 * s, 0.06 * s, 0.13 * s, x, y, z);
    const p = []; for (let i = 0; i < 7; i++) { const r = [0.062, 0.064, 0.06, 0.052, 0.041, 0.028, 0.014][i], h = 0.09 + i * 0.036; p.push([r * s, h * s], [r * s * 0.93, (h + 0.028) * s]); }
    p.push([0.001, 0.37 * s]); k.lathe(c, p, x, y, z, 10);
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { bud(sx * 0.18, -0.1 + sz * 0.16, 0.39, 0.9); bud(sx * 0.31, -0.09 + sz * 0.24, 0.21, 0.55); }
  k.box(c, 0.13, 0.14, 0.13, 0, 0.36, -0.1); bud(0, -0.1, 0.48, 1.3);
  k.box(c, 0.16, 0.13, 0.1, 0, 0.02, 0.36); k.gable(R, 0.16, 0.06, 0.12, 0, 0.15, 0.36); k.box(C.dark, 0.05, 0.09, 0.01, 0, 0.034, 0.412);
  for (const s of [-1, 1]) { k.box(c, 0.1, 0.1, 0.08, s * 0.14, 0.02, 0.36); k.gable(R, 0.09, 0.04, 0.12, s * 0.14, 0.12, 0.36, Math.PI / 2); }
  k.stair(C.stone, 0.09, 0.13, 0.08, 8, 0, 0.21, 0.09); k.stair(C.stone, 0.09, 0.1, 0.07, 6, 0, 0.11, 0.18);
};

BUILD.djenne = (k) => {
  k.ground(C.sand, 0.66);
  const c = C.adobe, d = 0xab7f52;
  k.box(d, 1.02, 0.045, 0.72, 0, 0, -0.03); k.stair(d, 0.24, 0.045, 0.08, 4, 0, 0, 0.33);
  const y = 0.045, toron = (x, y, z) => k.box(C.wood, 0.01, 0.01, 0.05, x, y, z);
  k.box(c, 0.9, 0.25, 0.5, 0, y, -0.08); k.box(d, 0.84, 0.01, 0.44, 0, y + 0.246, -0.08);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) k.cone(c, 0.014, 0.022, -0.32 + i * 0.16, y + 0.254, -0.26 + j * 0.11, 6);
  k.box(c, 0.92, 0.32, 0.06, 0, y, 0.18);
  const pin = (x, z, h) => { k.loft(c, [[0.05, 0.05, 0], [0.036, 0.036, h]], x, y, z); k.cone(c, 0.022, 0.05, x, y + h, z, 6); };
  for (let i = 0; i < 13; i++) { const x = -0.45 + i * 0.075; if (![2, 3, 6, 9, 10].includes(i)) pin(x, 0.215, 0.35); }
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) pin(s * 0.455, -0.3 + i * 0.09, 0.28);
  for (const [x, h] of [[-0.26, 0.42], [0, 0.52], [0.26, 0.42]]) {
    k.loft(c, [[0.15, 0.12, 0], [0.115, 0.09, h]], x, y, 0.22); for (const s of [-1, 0, 1]) k.cone(c, 0.018, 0.045, x + s * 0.042, y + h, 0.245, 6);
    k.cone(c, 0.05, 0.13, x, y + h, 0.21, 8); k.sph(C.white, 0.012, x, y + h + 0.135, 0.21, { sy: 1.4 }, 6);
    for (let r = 0; r < 5; r++) for (const s of [-1, 0, 1]) toron(x + s * 0.035, y + 0.14 + r * (h - 0.18) / 4.4, 0.29 - r * 0.0035);
    k.box(C.dark, 0.022, h * 0.55, 0.008, x, y + 0.04, 0.279, { rx: -0.036 });
  }
  for (let i = 0; i < 12; i++) for (const r of [0, 1]) toron(-0.41 + i * 0.075, y + 0.17 + r * 0.08, 0.225);
};

BUILD.moai = (k) => {
  k.ground(C.grass, 0.64);
  k.loft(C.stoneD, [[1.12, 0.34, 0], [1.06, 0.26, 0.09]], 0, 0, -0.05); k.loft(C.stone, [[1.1, 0.24, 0], [1.06, 0.03, 0.075, 0, -0.1]], 0, 0, 0.22);
  const c = 0x8d8577, d = 0x7b7367;
  const moai = (x, s, hat) => {
    k.push(x, 0.09, -0.05, (k.rnd() - 0.5) * 0.08, s);
    k.loft(c, [[0.17, 0.11, 0], [0.19, 0.12, 0.13], [0.205, 0.115, 0.26], [0.13, 0.09, 0.315]]);
    for (const e of [-1, 1]) { k.loft(d, [[0.028, 0.05, 0], [0.032, 0.055, 0.2]], e * 0.102, 0.06, 0.005); k.box(d, 0.065, 0.018, 0.02, e * 0.045, 0.05, 0.062); }
    k.loft(c, [[0.115, 0.1, 0, 0, 0.02], [0.135, 0.12, 0.05, 0, 0.026], [0.128, 0.09, 0.17, 0, 0.008], [0.135, 0.1, 0.25, 0, 0.005], [0.11, 0.075, 0.275, 0, -0.005]], 0, 0.3, 0);
    k.box(c, 0.138, 0.03, 0.045, 0, 0.485, 0.055); k.loft(c, [[0.05, 0.05, 0], [0.028, 0.03, 0.1, 0, -0.005]], 0, 0.395, 0.065);
    k.box(d, 0.07, 0.013, 0.03, 0, 0.37, 0.075); for (const e of [-1, 1]) { k.box(d, 0.016, 0.13, 0.04, e * 0.072, 0.385, 0.0); k.box(C.dark, 0.036, 0.018, 0.006, e * 0.036, 0.465, 0.066); }
    if (hat) { k.cyl(0x9a4a38, 0.075, 0.08, 0.075, 0, 0.572, 0.01, 12); k.cyl(0x9a4a38, 0.035, 0.04, 0.03, 0, 0.647, 0.01, 10); }
    k.pop();
  };
  moai(-0.43, 0.92); moai(-0.215, 1.06, true); moai(0.005, 1.18, true); moai(0.225, 1.0); moai(0.435, 0.88, true);
};

BUILD.notre_dame = (k) => {
  k.ground(C.stone, 0.68);
  const c = 0xd6cab0, d = 0xb9ad94, R = C.slate, zF = 0.4;
  // west front
  k.box(c, 0.4, 0.37, 0.14, 0, 0, zF); k.box(d, 0.415, 0.022, 0.155, 0, 0.17, zF); k.box(d, 0.415, 0.018, 0.155, 0, 0.36, zF);
  for (const s of [-1, 1]) {
    k.box(c, 0.145, 0.22, 0.14, s * 0.127, 0.375, zF); k.box(d, 0.16, 0.022, 0.155, s * 0.127, 0.59, zF); k.crenels(d, 0.14, 0.135, s * 0.127, 0.612, zF, 0.016, 2.2);
    for (const e of [-1, 1]) { k.arch(C.dark, 0.036, 0.17, 0.01, s * 0.127 + e * 0.032, 0.4, zF + 0.072, 0, true); k.arch(C.dark, 0.036, 0.17, 0.01, s * 0.127 + s * 0.074, 0.4, zF + e * 0.032, Math.PI / 2, true); }
    k.arch(d, 0.1, 0.14, 0.02, s * 0.127, 0, zF + 0.07, 0, true); k.arch(C.dark, 0.066, 0.11, 0.012, s * 0.127, 0, zF + 0.081, 0, true); k.arch(C.dark, 0.075, 0.1, 0.01, s * 0.127, 0.215, zF + 0.072, 0, true);
    for (const x of [0.052, 0.2]) k.box(d, 0.022, 0.36, 0.03, s * x, 0, zF + 0.075);
  }
  k.arch(d, 0.1, 0.15, 0.02, 0, 0, zF + 0.07, 0, true); k.arch(C.dark, 0.07, 0.12, 0.012, 0, 0, zF + 0.081, 0, true);
  k.cyl(d, 0.058, 0.058, 0.012, 0, 0.27, zF + 0.068, 20, { rx: Math.PI / 2 }); k.cyl(0x35557a, 0.048, 0.048, 0.012, 0, 0.27, zF + 0.072, 20, { rx: Math.PI / 2 });
  for (let i = 0; i < 6; i++) k.box(d, 0.005, 0.096, 0.004, 0, 0.27, zF + 0.085, { rz: (i * Math.PI) / 6, sy: 0.5 });
  // nave, aisles, transept, apse
  k.box(c, 0.34, 0.15, 0.68, 0, 0, 0); k.box(c, 0.17, 0.33, 0.7, 0, 0, 0); k.gable(R, 0.19, 0.14, 0.7, 0, 0.33, 0);
  k.box(c, 0.38, 0.33, 0.13, 0, 0, -0.06); k.gable(R, 0.14, 0.13, 0.39, 0, 0.33, -0.06, Math.PI / 2);
  for (const s of [-1, 1]) { k.gable(c, 0.13, 0.12, 0.012, s * 0.196, 0.33, -0.06, Math.PI / 2); k.cyl(0x35557a, 0.038, 0.038, 0.01, s * 0.186, 0.24, -0.06, 16, { rz: s * -Math.PI / 2 }); }
  k.cyl(c, 0.085, 0.085, 0.33, 0, 0, -0.35, 12); k.cyl(c, 0.17, 0.17, 0.15, 0, 0, -0.34, 14); k.cone(R, 0.095, 0.14, 0, 0.33, -0.35, 12);
  for (const s of [-1, 1]) for (const z of [0.27, 0.19, 0.11, 0.05, -0.17, -0.25, -0.32]) { k.box(d, 0.03, 0.22, 0.018, s * 0.19, 0, z); k.pyr(d, 0.022, 0.05, s * 0.19, 0.22, z); k.limb(d, [s * 0.19, 0.2, z], [s * 0.088, 0.29, z], 0.009, 0.009, 4); k.arch(C.dark, 0.032, 0.12, 0.01, s * 0.086, 0.18, z + 0.035, Math.PI / 2, true); k.arch(C.dark, 0.03, 0.08, 0.01, s * 0.171, 0.04, z + 0.035, Math.PI / 2, true); }
  k.box(R, 0.045, 0.06, 0.045, 0, 0.45, -0.06); k.cone(R, 0.03, 0.4, 0, 0.5, -0.06, 8);
};

BUILD.great_zimbabwe = (k) => {
  k.ground(C.grass, 0.66); k.cyl(C.sand, 0.5, 0.5, 0.01, 0, 0, 0, 28, { sz: 0.84 });
  const c = 0x9b9286, d = 0x7f766a, wall = (r, h, t, start, arc, seg, col = c) => k.lathe(col, [[r - t, 0], [r + 0.012, 0], [r, h], [r - t * 0.9, h], [r - t, 0]], 0, 0, 0, seg, { start, arc, sz: 0.84 });
  wall(0.54, 0.24, 0.07, 0.3, TAU - 0.42, 34); k.lathe(0xc4b9a6, [[0.533, 0.2], [0.548, 0.2], [0.547, 0.222], [0.532, 0.222]], 0, 0, 0, 20, { start: 1.6, arc: 2.6, sz: 0.84 });
  wall(0.4, 0.2, 0.05, 1.2, 2.5, 16, d); wall(0.25, 0.13, 0.04, 3.6, 2.1, 10, d);
  k.lathe(c, [[0.115, 0], [0.105, 0.15], [0.085, 0.3], [0.062, 0.42], [0.001, 0.425]], 0.2, 0, -0.2, 14); k.lathe(c, [[0.05, 0], [0.032, 0.17], [0.001, 0.175]], 0.33, 0, -0.1, 10);
  for (const [x, z, s] of [[-0.12, 0.08, 1], [0.1, 0.14, 0.85], [-0.27, -0.06, 0.8], [-0.02, -0.1, 0.8]]) { k.cyl(C.terra, 0.055 * s, 0.058 * s, 0.07 * s, x, 0, z, 10); k.cone(0xb59a5e, 0.085 * s, 0.09 * s, x, 0.065 * s, z, 10); k.box(C.dark, 0.025 * s, 0.05 * s, 0.01, x, 0, z + 0.058 * s); }
  k.tree(-0.3, 0, -0.24, 0.26); k.tree(0.02, 0, -0.28, 0.22); k.tree(0.36, 0, 0.12, 0.18); k.tree(-0.6, 0, 0.12, 0.13); k.tree(0.6, 0, -0.1, 0.13);
};

BUILD.alhambra = (k) => {
  k.ground(C.grass, 0.68);
  const c = 0xbd7650, d = 0xa5633f, tile = 0x9c5a3a;
  k.cyl(0x687f49, 0.56, 0.66, 0.12, 0, 0, 0, 14, { sz: 0.72 });
  const y = 0.12, tower = (x, z, w, h, roof) => {
    k.loft(c, [[w * 1.06, w * 1.06, 0], [w, w, h]], x, y - 0.06, z); const t = y - 0.06 + h;
    if (roof) { k.box(d, w * 1.06, 0.012, w * 1.06, x, t, z); k.pyr(tile, w * 1.08, w * 0.35, x, t + 0.012, z); } else k.crenels(c, w * 0.92, w * 0.92, x, t, z, 0.022, 1.9);
    for (const s of [-1, 1]) k.arch(C.dark, w * 0.17, 0.05, 0.01, x + s * w * 0.2, t - 0.1, z + w / 2 + 0.002);
  };
  const wall = (x0, z0, x1, z1, h) => { const l = Math.hypot(x1 - x0, z1 - z0); k.push((x0 + x1) / 2, y - 0.06, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0)); k.box(c, l, h, 0.045, 0, 0, 0); for (let i = 0; i < l / 0.045; i++) k.box(c, 0.022, 0.022, 0.045, -l / 2 + 0.02 + i * 0.045, h, 0); k.pop(); };
  wall(-0.5, 0.1, -0.2, 0.26, 0.19); wall(-0.2, 0.26, 0.16, 0.24, 0.19); wall(0.16, 0.24, 0.5, 0.1, 0.17); wall(-0.5, 0.1, -0.44, -0.2, 0.19); wall(0.5, 0.1, 0.42, -0.22, 0.17); wall(-0.44, -0.2, 0.42, -0.22, 0.17);
  tower(-0.5, 0.08, 0.15, 0.4); tower(-0.36, -0.14, 0.13, 0.46); tower(-0.24, 0.24, 0.1, 0.27); tower(0.12, 0.2, 0.2, 0.42, false); tower(0.5, 0.08, 0.1, 0.27, true); tower(0.3, 0.2, 0.08, 0.25, true);
  // Nasrid palaces: low tiled ranges around a court
  const range = (x, z, w, dd) => { k.box(0xd8b08a, w, 0.13, dd, x, y, z); k.loft(tile, [[w + 0.03, dd + 0.03, 0], [Math.max(w - dd, 0.01), 0.01, 0.055]], x, y + 0.13, z); };
  range(0.12, -0.12, 0.34, 0.09); range(0.12, 0.07, 0.34, 0.07); k.box(0xd8b08a, 0.06, 0.12, 0.2, -0.04, y, -0.02); k.box(0xd8b08a, 0.06, 0.12, 0.2, 0.28, y, -0.02); k.box(C.water, 0.13, 0.012, 0.05, 0.12, y, -0.02);
  for (let i = 0; i < 7; i++) k.arch(C.dark, 0.026, 0.07, 0.008, 0.0 + i * 0.04, y, -0.073);
  k.box(0xcfa57c, 0.16, 0.16, 0.16, -0.17, y, -0.04); k.loft(tile, [[0.18, 0.18, 0], [0.06, 0.06, 0.03]], -0.17, y + 0.16, -0.04);
  for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU; k.cypress(Math.cos(a) * 0.59, 0, Math.sin(a) * 0.46, 0.13 + k.rnd() * 0.08); }
  for (const [x, z] of [[-0.05, -0.18], [0.34, -0.14], [-0.28, 0.08]]) k.cypress(x, y, z, 0.2);
};

BUILD.forbidden_city = (k) => {
  k.ground(0xb5ad9e, 0.7);
  const M = C.marble, G = C.tileGold, R = C.red; let y = 0;
  for (const [w, d] of [[1.08, 0.66], [0.98, 0.56], [0.88, 0.47]]) { k.box(C.marbleD, w, 0.042, d, 0, y, -0.06); y += 0.042; const n = Math.round(w / 0.055); for (let i = 0; i <= n; i++) for (const s of [-1, 1]) k.box(M, 0.012, 0.03, 0.012, -w / 2 + 0.01 + ((w - 0.02) * i) / n, y, -0.06 + s * (d / 2 - 0.008)); k.box(M, w, 0.008, 0.01, 0, y + 0.018, -0.06 + d / 2 - 0.008); }
  k.stair(M, 0.3, y, 0.2, 9, 0, 0, 0.16); k.box(C.marbleD, 0.07, 0.006, 0.24, 0, y * 0.52, 0.265, { rx: Math.atan2(y, 0.2) });
  k.box(R, 0.7, 0.17, 0.27, 0, y, -0.08);
  for (let i = 0; i < 10; i++) { const x = -0.36 + i * 0.08; k.cyl(R, 0.012, 0.013, 0.17, x, y, 0.09, 7); if (i < 9) k.box(i % 2 ? 0x7d2620 : 0x8f5a2c, 0.05, 0.12, 0.008, x + 0.04, y, 0.058); }
  k.box(C.blue, 0.76, 0.024, 0.36, 0, y + 0.165, -0.07); k.asianRoof(G, 0.9, 0.48, 0.12, 0, y + 0.195, -0.07, 0.72);
  k.box(R, 0.66, 0.08, 0.23, 0, y + 0.23, -0.07); k.box(C.blue, 0.67, 0.02, 0.24, 0, y + 0.3, -0.07); k.asianRoof(G, 0.8, 0.38, 0.16, 0, y + 0.325, -0.07, 0.68);
  for (const s of [-1, 1]) k.box(G, 0.03, 0.045, 0.03, s * 0.27, y + 0.475, -0.07);
  for (const s of [-1, 1]) { k.box(R, 0.15, 0.13, 0.12, s * 0.5, 0, 0.3); k.asianRoof(G, 0.21, 0.18, 0.08, s * 0.5, 0.14, 0.3, 0.5); }
};

BUILD.machu_picchu = (k) => {
  k.ground(0x5f7a45, 0.7);
  const g1 = 0x78955a, g2 = 0x5d7a45, st = 0xa59f92;
  // Huayna Picchu and its lower shoulder behind the city
  k.cyl(0x54703f, 0.03, 0.25, 0.92, 0.08, 0, -0.38, 7); k.cyl(0x7c7b6c, 0.02, 0.13, 0.5, 0.12, 0.42, -0.36, 6); k.cyl(0x5a7643, 0.03, 0.2, 0.5, -0.2, 0, -0.42, 7); k.cyl(0x4f6a3c, 0.02, 0.2, 0.4, 0.42, 0, -0.32, 6);
  // ridge with stone-faced terraces stepping down to the front
  const n = 7; for (let i = 0; i < n; i++) { const y = i * 0.042, w = 1.06 - i * 0.05, d = 0.72 - i * 0.075, z = 0.16 - i * 0.0375; k.box(st, w, 0.034, d, 0, y, z); k.box(i % 2 ? g1 : g2, w - 0.006, 0.01, d - 0.006, 0, y + 0.033, z); }
  const Y = n * 0.042, house = (x, z, w, d, ry, roof) => { k.push(x, Y, z, ry); const h = 0.055; k.box(st, w, h, d, 0, 0, 0); k.gable(roof ? 0xb59a5e : st, roof ? w + 0.02 : w, 0.05, roof ? d + 0.02 : 0.014, 0, h, roof ? 0 : d / 2 - 0.007); if (!roof) { k.gable(st, w, 0.05, 0.014, 0, h, -d / 2 + 0.007); k.box(C.dark, w - 0.03, 0.004, d - 0.03, 0, h, 0); } k.box(C.dark, 0.016, 0.034, 0.006, 0, 0, d / 2 + 0.002); k.pop(); };
  k.box(g1, 0.3, 0.008, 0.09, 0.02, Y, -0.05);
  let i = 0; for (const [x, z] of [[-0.3, 0.03], [-0.21, 0.03], [-0.3, -0.09], [-0.21, -0.1], [0.24, 0.03], [0.32, 0.02], [0.24, -0.1], [0.32, -0.11], [-0.09, 0.045], [0.0, 0.045], [0.12, 0.045]]) house(x, z, 0.06, 0.08, i % 3 === 2 ? Math.PI / 2 : 0, i++ % 3 === 0);
  k.pyr(st, 0.13, 0.07, -0.1, Y, -0.13, 0.6); k.box(C.stone, 0.022, 0.03, 0.022, -0.1, Y + 0.07, -0.13);
  k.stair(st, 0.05, Y, 0.3, 14, 0.15, 0, 0.1); for (let j = 0; j < 12; j++) k.tree(-0.55 + j * 0.1, 0, 0.55 - Math.abs(j - 5.5) * 0.045, 0.07);
};

BUILD.st_basils = (k) => {
  k.ground(0x9b9388, 0.6);
  const c = 0xa8452f, W = C.marble; let q = Math.PI / 8;
  k.cyl(c, 0.43, 0.45, 0.13, 0, 0, 0, 8, { ry: q }); k.cyl(W, 0.44, 0.44, 0.016, 0, 0.13, 0, 8, { ry: q });
  k.ring(8, 0.44 * Math.cos(q), () => { for (const s of [-1.5, -0.5, 0.5, 1.5]) k.arch(W, 0.06, 0.1, 0.01, s * 0.078, 0, 0.002); for (const s of [-1.5, -0.5, 0.5, 1.5]) k.arch(C.dark, 0.042, 0.085, 0.01, s * 0.078, 0, 0.006); });
  const chapel = (x, z, r, h, R, c1, c2, o = {}) => {
    k.cyl(c, r, r * 1.05, h * 0.62, x, 0.14, z, 8, { ry: q }); k.cyl(W, r * 1.12, r * 1.12, 0.014, x, 0.14 + h * 0.3, z, 8, { ry: q }); k.cyl(W, r * 1.12, r * 1.12, 0.014, x, 0.14 + h * 0.6, z, 8, { ry: q });
    k.push(x, 0, z); k.ring(8, r * 0.92, () => { k.arch(W, r * 0.62, r * 0.6, 0.012, 0, 0.14 + h * 0.62, -0.004); k.arch(C.dark, r * 0.22, h * 0.17, 0.012, 0, 0.14 + h * 0.37, 0.004); }); k.pop();
    k.cyl(c, r * 0.6, r * 0.66, h * 0.38, x, 0.14 + h * 0.62, z, 10); k.cyl(W, r * 0.7, r * 0.7, 0.012, x, 0.14 + h, z, 10);
    const y = 0.14 + h; k.onion(c1, R, x, y, z, 16, { c2, n: 16, ...o }); k.limb(C.gold, [x, y + R * 1.8, z], [x, y + R * 2.4, z], 0.005, 0.003, 5, { m: "m" }); k.box(C.gold, R * 0.42, 0.006, 0.006, x, y + R * 2.22, z, { m: "m" });
  };
  const D = [[0x2f7d5b, 0xe0b84a], [0x2f62a3, W], [0xb23a30, 0x2f7d5b], [0xd9a93c, 0x2f7d5b]], E = [[0xb23a30, W], [0x2f7d5b, 0xb23a30], [0x2f62a3, 0xe0b84a], [0x3f8f6c, W]];
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + Math.PI / 2, b = a + Math.PI / 4; chapel(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.092, 0.34, 0.092, D[i][0], D[i][1], i % 2 ? { tw: 22 } : {}); chapel(Math.cos(b) * 0.31, Math.sin(b) * 0.31, 0.07, 0.2, 0.074, E[i][0], E[i][1], i % 2 ? {} : { tw: 26 }); }
  // central tent roof
  k.cyl(c, 0.13, 0.14, 0.44, 0, 0.14, 0, 8, { ry: q }); k.cyl(W, 0.145, 0.145, 0.016, 0, 0.5, 0, 8, { ry: q }); k.ring(8, 0.122, () => { k.arch(W, 0.09, 0.08, 0.012, 0, 0.57, 0); k.arch(C.dark, 0.03, 0.07, 0.012, 0, 0.42, 0.003); });
  k.cyl(c, 0.115, 0.12, 0.05, 0, 0.58, 0, 8, { ry: q }); k.cyl(0xb5543a, 0.036, 0.115, 0.34, 0, 0.63, 0, 8, { ry: q });
  for (const y of [0.72, 0.81, 0.9]) k.cyl(W, 0.116 - (y - 0.63) * 0.232, 0.12 - (y - 0.63) * 0.232, 0.012, 0, y, 0, 8, { ry: q });
  k.cyl(W, 0.042, 0.042, 0.03, 0, 0.965, 0, 10); k.onion(C.gold, 0.046, 0, 0.995, 0, 12, { m: "m" }); k.limb(C.gold, [0, 1.07, 0], [0, 1.16, 0], 0.005, 0.003, 5, { m: "m" }); k.box(C.gold, 0.034, 0.007, 0.007, 0, 1.125, 0, { m: "m" });
};

BUILD.himeji = (k) => {
  k.ground(C.grass, 0.66);
  const st = 0x8f897c, W = C.white, R = 0x6f7a83;
  const keep = (x, z, s, floors) => {
    k.push(x, 0, z, 0, s);
    k.loft(st, [[0.8, 0.68, 0], [0.7, 0.58, 0.08], [0.63, 0.52, 0.17], [0.6, 0.49, 0.24]]);
    let y = 0.24;
    floors.forEach(([w, d, h], i) => {
      k.box(W, w, h, d, 0, y, 0);
      for (const e of [-1, 1]) { const n = Math.round(w / 0.075); for (let j = 0; j < n; j++) k.box(C.dark, 0.022, h * 0.42, 0.006, -w / 2 + (w * (j + 0.5)) / n, y + h * 0.22, e * (d / 2 + 0.002)); const m = Math.round(d / 0.08); for (let j = 0; j < m; j++) k.box(C.dark, 0.006, h * 0.42, 0.022, e * (w / 2 + 0.002), y + h * 0.22, -d / 2 + (d * (j + 0.5)) / m); }
      y += h; const last = i === floors.length - 1, nx = floors[i + 1];
      if (last) {
        k.loft(R, [[w + 0.13, d + 0.13, 0], [w + 0.02, d * 0.62, 0.05]], 0, y, 0); k.gable(R, d * 0.66, 0.1, w + 0.03, 0, y + 0.045, 0, Math.PI / 2);
        for (const e of [-1, 1]) { k.gable(W, d * 0.5, 0.075, 0.01, e * (w / 2 + 0.018), y + 0.05, 0, Math.PI / 2); k.limb(C.gold, [e * w * 0.48, y + 0.14, 0], [e * w * 0.54, y + 0.19, 0], 0.012, 0.003, 5, { m: "m" }); }
      } else {
        k.loft(R, [[w + 0.13, d + 0.13, 0], [nx[0] + 0.01, nx[1] + 0.01, 0.06]], 0, y, 0);
        for (const e of [-1, 1]) if (i % 2 === 1) { k.gable(R, 0.22, 0.11, 0.1, 0, y + 0.005, e * (d / 2 + 0.005)); k.gable(W, 0.16, 0.075, 0.01, 0, y + 0.012, e * (d / 2 + 0.058)); } else { k.gable(R, 0.2, 0.11, 0.1, e * (w / 2 + 0.005), y + 0.005, 0, Math.PI / 2); k.gable(W, 0.14, 0.075, 0.01, e * (w / 2 + 0.058), y + 0.012, 0, Math.PI / 2); }
        y += 0.05;
      }
    });
    k.pop();
  };
  keep(0.06, -0.06, 1, [[0.56, 0.45, 0.1], [0.5, 0.39, 0.09], [0.41, 0.31, 0.085], [0.32, 0.24, 0.08], [0.24, 0.18, 0.09]]);
  keep(-0.42, 0.12, 0.42, [[0.56, 0.45, 0.13], [0.46, 0.35, 0.11], [0.34, 0.25, 0.12]]);
  k.loft(st, [[0.44, 0.13, 0], [0.42, 0.09, 0.08]], -0.18, 0, 0.36); k.box(W, 0.4, 0.07, 0.05, -0.18, 0.08, 0.36); k.gable(R, 0.09, 0.035, 0.42, -0.18, 0.15, 0.36, Math.PI / 2);
  for (const [x, z] of [[0.46, 0.3], [0.32, 0.42], [0.53, 0.12], [0.18, 0.5], [-0.48, -0.26]]) k.tree(x, 0, z, 0.13, z > 0 ? 0xdba9b0 : C.leaf);
};

BUILD.taj_mahal = (k) => {
  k.ground(0x8a9a66, 0.72);
  const M = 0xf4f0e8, S = 0xd9d2c5, D = 0x6e665c;
  k.box(C.sandstone, 0.96, 0.025, 0.94, 0, 0, -0.06); k.box(M, 0.86, 0.065, 0.86, 0, 0.025, -0.06); k.box(S, 0.88, 0.01, 0.88, 0, 0.086, -0.06);
  k.box(C.water, 0.07, 0.012, 0.2, 0, 0, 0.55); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.cypress(s * 0.09, 0, 0.48 + i * 0.07, 0.09);
  const Y = 0.095, w = 0.46, h = 0.25;
  k.push(0, Y, -0.06);
  k.cyl(M, w * 0.6, w * 0.6, h, 0, 0, 0, 8, { ry: Math.PI / 8 }); k.box(M, w * 1.0, h, w * 0.72, 0, 0, 0); k.box(M, w * 0.72, h, w * 1.0, 0, 0, 0);
  for (let a = 0; a < 4; a++) {
    k.push(0, 0, 0, (a * Math.PI) / 2); const z = w * 0.56;
    k.box(M, 0.19, h + 0.05, 0.05, 0, 0, z - 0.022); k.arch(S, 0.142, 0.235, 0.01, 0, 0, z + 0.003, 0, true); k.arch(0xb9b0a2, 0.12, 0.215, 0.01, 0, 0, z + 0.007, 0, true); k.arch(D, 0.05, 0.1, 0.01, 0, 0, z + 0.011, 0, true);
    for (const s of [-1, 1]) for (const yy of [0.015, 0.13]) k.arch(0xb0a798, 0.05, 0.095, 0.012, s * 0.132, yy, w * 0.555, 0, true);
    for (const s of [-1, 1]) { k.cyl(M, 0.007, 0.008, h + 0.09, s * 0.095, 0, z, 6); k.sph(M, 0.011, s * 0.095, h + 0.095, z, {}, 6); }
    k.pop();
    k.push(0, 0, 0, (a * Math.PI) / 2 + Math.PI / 4); for (const yy of [0.015, 0.13]) k.arch(0xb0a798, 0.05, 0.095, 0.012, 0, yy, w * 0.556, 0, true); k.pop();
  }
  k.box(S, w * 0.98, 0.012, w * 0.7, 0, h, 0); k.box(S, w * 0.7, 0.012, w * 0.98, 0, h, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = sx * 0.145, z = sz * 0.145; k.push(x, h, z); k.cyl(S, 0.052, 0.055, 0.02, 0, 0, 0, 8); k.ring(8, 0.042, () => k.cyl(M, 0.0055, 0.0055, 0.06, 0, 0.02, 0, 5)); k.cyl(M, 0.056, 0.056, 0.01, 0, 0.08, 0, 8); k.onion(M, 0.045, 0, 0.09, 0, 12); k.pop(); }
  k.cyl(M, 0.118, 0.122, 0.09, 0, h, 0, 20); k.cyl(S, 0.128, 0.128, 0.012, 0, h + 0.085, 0, 20);
  k.onion(M, 0.15, 0, h + 0.095, 0, 24); k.limb(C.gold, [0, h + 0.36, 0], [0, h + 0.46, 0], 0.011, 0.002, 6, { m: "m" }); k.sph(C.gold, 0.012, 0, h + 0.4, 0, { m: "m" }, 6);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 0.4, z = sz * 0.4; k.cyl(M, 0.021, 0.029, 0.42, x, 0, z, 10); for (const y of [0.14, 0.28, 0.42]) k.cyl(S, 0.037, 0.026, 0.016, x, y, z, 10);
    k.push(x, 0.436, z); k.ring(6, 0.02, () => k.cyl(M, 0.0045, 0.0045, 0.04, 0, 0, 0, 4)); k.pop(); k.cyl(M, 0.03, 0.03, 0.007, x, 0.474, z, 8); k.onion(M, 0.023, x, 0.48, z, 8);
  }
  k.pop();
};

BUILD.statue_liberty = (k) => {
  k.ground(C.water, 0.6); k.cyl(C.grass, 0.52, 0.55, 0.02, 0, 0, 0, 18);
  const star = new THREE.Shape(); for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU + Math.PI / 2, r = i % 2 ? 0.31 : 0.44; star[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); }
  k.put(new THREE.ExtrudeGeometry(star, { depth: 0.07, bevelEnabled: false }), C.stone, 0, 0.015, 0, { rx: -Math.PI / 2 });
  const G = 0xcdbfa4, g = 0xb3a58a; k.loft(g, [[0.34, 0.34, 0], [0.28, 0.28, 0.07]], 0, 0.085, 0);
  k.loft(G, [[0.235, 0.235, 0], [0.19, 0.19, 0.27]], 0, 0.155, 0); k.box(g, 0.235, 0.022, 0.235, 0, 0.2, 0); k.box(g, 0.222, 0.024, 0.222, 0, 0.375, 0); k.box(G, 0.17, 0.03, 0.17, 0, 0.42, 0);
  for (let a = 0; a < 4; a++) { k.push(0, 0, 0, (a * Math.PI) / 2); k.box(C.dark, 0.13, 0.1, 0.01, 0, 0.255, 0.102, { rx: -0.08 }); for (const x of [-0.05, -0.017, 0.017, 0.05]) k.box(G, 0.014, 0.1, 0.02, x, 0.255, 0.104, { rx: -0.08 }); k.pop(); }
  const figure = (V, m) => {
    const P = 0.45, o = { m };
    k.cyl(V, 0.088, 0.095, 0.025, 0, P, 0, 10, o); k.lathe(V, [[0.08, 0.02], [0.082, 0.1], [0.07, 0.22], [0.074, 0.3], [0.07, 0.36], [0.045, 0.4], [0.022, 0.415]], 0, P, 0, 11, { ...o, sz: 0.86 });
    for (let i = -2; i <= 2; i++) k.limb(V, [i * 0.028, P + 0.02, 0.066 - Math.abs(i) * 0.008], [i * 0.022 - 0.015, P + 0.25, 0.058 - Math.abs(i) * 0.006], 0.011, 0.007, 4, o); // robe folds
    k.limb(V, [0.06, P + 0.37, 0.03], [-0.06, P + 0.16, 0.055], 0.02, 0.026, 5, o); k.cyl(V, 0.02, 0.022, 0.03, 0, P + 0.405, 0, 7, o); k.sph(V, 0.036, 0, P + 0.455, 0.004, { ...o, sy: 1.2 }, 9); k.sph(V, 0.036, 0, P + 0.455, -0.012, o, 7);
    k.cyl(V, 0.042, 0.038, 0.016, 0, P + 0.475, 0.0, 10, o); for (let i = -3; i <= 3; i++) { const a = i * 0.42, s = Math.sin(a), c = Math.cos(a); k.limb(V, [s * 0.036, P + 0.48 + c * 0.025, 0.004], [s * 0.095, P + 0.48 + c * 0.085, 0.008], 0.009, 0.001, 4, o); }
    k.limb(V, [0.058, P + 0.365, 0], [0.09, P + 0.47, 0.012], 0.028, 0.022, 7, o); k.limb(V, [0.09, P + 0.47, 0.012], [0.092, P + 0.59, 0.016], 0.021, 0.013, 7, o);
    k.cyl(V, 0.012, 0.008, 0.05, 0.092, P + 0.58, 0.016, 7, o); k.cyl(V, 0.03, 0.02, 0.014, 0.092, P + 0.625, 0.016, 9, o);
    k.limb(V, [-0.06, P + 0.36, 0], [-0.088, P + 0.25, 0.03], 0.027, 0.022, 7, o); k.limb(V, [-0.088, P + 0.25, 0.03], [-0.06, P + 0.235, 0.075], 0.02, 0.014, 6, o); k.box(V, 0.058, 0.095, 0.014, -0.082, P + 0.225, 0.077, { ...o, rz: 0.2, ry: -0.35 });
  };
  // authored left-handed, then mirrored so the torch is in her right hand
  k.phase(null, 1906, () => mirrorX(k, () => figure(C.copper, "m"))); k.phase(1906, null, () => mirrorX(k, () => figure(C.verd, "s")));
  k.cone(C.gold, 0.02, 0.06, -0.092, 1.085, 0.016, 7, { m: "g" });
};
/** Runs fn with x flipped (materials are double-sided, so winding does not matter). */
function mirrorX(k, fn) { k.stack.push(k.stack[k.stack.length - 1].clone().multiply(new THREE.Matrix4().makeScale(-1, 1, 1))); fn(); k.pop(); }

BUILD.eiffel = (k) => {
  k.ground(0x8d9a6d, 0.5);
  const c = C.iron, c2 = 0x8f725b, H = 1.2;
  // half-width of the tower and width of each leg, by height fraction
  const prof = (t) => (t < 0.175 ? 0.235 - (t / 0.175) * 0.095 : t < 0.355 ? 0.14 - ((t - 0.175) / 0.18) * 0.058 : 0.012 + 0.07 * Math.pow(1 - (t - 0.355) / 0.645, 1.7)), leg = (t) => 0.095 - t * 0.13;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box(C.stone, 0.13, 0.03, 0.13, sx * 0.19, 0, sz * 0.19);
    const secs = [0, 0.06, 0.12, 0.175, 0.24, 0.3, 0.355].map((t) => { const l = leg(t), o = prof(t) - l / 2; return [l, l, t * H, sx * o, sz * o]; }); k.loft(c, secs, 0, 0.02, 0);
    for (let i = 0; i < secs.length - 1; i++) { const [l0, , y0, x0, z0] = secs[i], [l1, , y1, x1, z1] = secs[i + 1]; for (const e of [-1, 1]) { k.limb(c2, [x0 - (e * l0) / 2, y0 + 0.02, z0 + (sz * l0) / 2], [x1 + (e * l1) / 2, y1 + 0.02, z1 + (sz * l1) / 2], 0.006, 0.006, 4); k.limb(c2, [x0 + (sx * l0) / 2, y0 + 0.02, z0 - (e * l0) / 2], [x1 + (sx * l1) / 2, y1 + 0.02, z1 + (e * l1) / 2], 0.006, 0.006, 4); } }
  }
  for (let a = 0; a < 4; a++) { k.push(0, 0, 0, (a * Math.PI) / 2); k.put(new THREE.TorusGeometry(0.135, 0.011, 4, 14, Math.PI), c2, 0, 0.055, 0.19, { rx: -0.42 }); k.pop(); }
  k.box(c, 0.31, 0.03, 0.31, 0, 0.175 * H + 0.012, 0); k.box(c2, 0.33, 0.01, 0.33, 0, 0.175 * H + 0.042, 0); k.box(c, 0.195, 0.024, 0.195, 0, 0.355 * H + 0.012, 0); k.box(c2, 0.21, 0.008, 0.21, 0, 0.355 * H + 0.036, 0);
  const up = [0.36, 0.44, 0.52, 0.6, 0.68, 0.76, 0.84, 0.92].map((t) => [prof(t) * 2, prof(t) * 2, t * H + 0.02]); k.loft(c, up);
  for (let i = 0; i < up.length - 1; i++) for (let a = 0; a < 4; a++) { k.push(0, 0, 0, (a * Math.PI) / 2); for (const e of [-1, 1]) k.limb(c2, [(-e * up[i][0]) / 2, up[i][2], up[i][0] / 2], [(e * up[i + 1][0]) / 2, up[i + 1][2], up[i + 1][0] / 2], 0.0045, 0.0045, 4); k.pop(); }
  const T = 0.92 * H + 0.02; k.box(c, 0.05, 0.026, 0.05, 0, T, 0); k.dome(c, 0.02, 0.022, 0, T + 0.026, 0, 8); k.limb(c, [0, T + 0.04, 0], [0, T + 0.13, 0], 0.006, 0.002, 5); k.sph(C.gold, 0.009, 0, T + 0.05, 0, { m: "g" }, 6);
};

BUILD.christ_redeemer = (k) => {
  k.ground(0x55713f, 0.6);
  const W = 0xe2ddd0, D = 0xcfc9ba;
  k.cyl(0x5b7745, 0.11, 0.5, 0.42, 0, 0, 0, 9); k.cyl(0x7a7768, 0.115, 0.215, 0.13, 0, 0.3, 0, 9, { ry: 0.3 }); k.cyl(0x64804b, 0.05, 0.28, 0.24, -0.28, 0, 0.1, 7); k.cyl(0x4f6b3c, 0.04, 0.26, 0.2, 0.3, 0, -0.06, 7);
  k.cyl(C.stone, 0.12, 0.125, 0.02, 0, 0.43, 0, 12); k.box(C.stoneD, 0.09, 0.085, 0.09, 0, 0.45, 0); const P = 0.535;
  k.loft(W, [[0.13, 0.095, 0], [0.105, 0.08, 0.14], [0.1, 0.078, 0.27], [0.135, 0.075, 0.38], [0.12, 0.06, 0.425], [0.05, 0.05, 0.45]], 0, P, 0);
  for (const x of [-0.04, -0.013, 0.014, 0.04]) k.limb(D, [x, P, 0.045], [x * 0.8, P + 0.3, 0.036], 0.009, 0.006, 4);
  for (const s of [-1, 1]) { // outstretched arms with hanging sleeves
    k.loft(W, [[0.055, 0.075, 0, 0, 0], [0.03, 0.045, 0.27, 0, 0]], s * 0.05, P + 0.392, 0, { rz: s * -Math.PI / 2 });
    k.tris(D, [[s * 0.05, P + 0.37, 0.028], [s * 0.27, P + 0.385, 0.02], [s * 0.25, P + 0.325, 0.02], [s * 0.05, P + 0.37, 0.028], [s * 0.25, P + 0.325, 0.02], [s * 0.05, P + 0.25, 0.034], [s * 0.05, P + 0.37, -0.028], [s * 0.27, P + 0.385, -0.02], [s * 0.25, P + 0.325, -0.02], [s * 0.05, P + 0.37, -0.028], [s * 0.25, P + 0.325, -0.02], [s * 0.05, P + 0.25, -0.034], [s * 0.27, P + 0.385, 0.02], [s * 0.27, P + 0.385, -0.02], [s * 0.25, P + 0.325, 0.02], [s * 0.25, P + 0.325, 0.02], [s * 0.27, P + 0.385, -0.02], [s * 0.25, P + 0.325, -0.02], [s * 0.05, P + 0.25, 0.034], [s * 0.25, P + 0.325, 0.02], [s * 0.25, P + 0.325, -0.02], [s * 0.05, P + 0.25, 0.034], [s * 0.25, P + 0.325, -0.02], [s * 0.05, P + 0.25, -0.034]].flat());
    k.box(W, 0.05, 0.014, 0.028, s * 0.34, P + 0.385, 0);
  }
  k.sph(W, 0.036, 0, P + 0.485, 0.008, { sy: 1.25 }, 9); k.sph(D, 0.04, 0, P + 0.488, -0.008, { sy: 1.15 }, 8);
  for (let i = 0; i < 26; i++) { const a = k.rnd() * TAU, r = 0.36 + k.rnd() * 0.2; k.blob(i % 2 ? 0x4c6839 : 0x5f7d47, 0.035 + k.rnd() * 0.025, Math.cos(a) * r, 0.01 + Math.max(0, 0.48 - r) * 0.9, Math.sin(a) * r); }
};

BUILD.sydney_opera = (k) => {
  k.ground(C.water, 0.7);
  const S = 0xc4a184, W = 0xf7f4ec, G = 0x4a5a63;
  k.loft(S, [[0.86, 1.04, 0], [0.84, 1.0, 0.075]], 0, 0, -0.02); k.box(0xd4b498, 0.74, 0.045, 0.8, 0, 0.075, 0.02); k.stair(S, 0.6, 0.12, 0.14, 7, 0, 0, -0.42, Math.PI);
  /** Vaulted shell: a ridge arc from the rear foot up to an overhanging tip, fanned to two side feet. */
  const shell = (z, w, h, len, dir) => {
    k.push(0, 0.12, z, dir > 0 ? 0 : Math.PI);
    const N = 7, A = Math.PI * 0.41, ridge = [];
    for (let i = 0; i <= N; i++) { const t = i / N, a = t * A; ridge.push([0, (h * Math.sin(a)) / Math.sin(A), len * (-0.7 * Math.cos(a) + 0.5 * t * t)]); }
    const v = []; for (const s of [-1, 1]) {
      const foot = [s * w * 0.5, 0, len * 0.08], mid = ridge.map((p, i) => { const t = 0.5; return [foot[0] * t + s * w * 0.13, p[1] * (1 - t) + h * 0.12 * Math.sin((i / N) * Math.PI * 0.6), p[2] * (1 - t) + foot[2] * t - len * 0.04]; });
      for (let i = 0; i < N; i++) { v.push(...foot, ...mid[i], ...mid[i + 1], ...mid[i], ...ridge[i], ...ridge[i + 1], ...mid[i], ...ridge[i + 1], ...mid[i + 1]); }
      const tip = ridge[N], m = mid[N], c = [0, 0, len * 0.12]; k.tris(G, [foot, m, c, m, tip, c].map((p) => [p[0] * 0.95, p[1] * 0.93, p[2] - len * 0.05]).flat());
    }
    k.tris(W, v); k.pop();
  };
  const hall = (x, s, ry) => { k.push(x, 0, 0, ry, 1); shell(0.3 * s, 0.24 * s, 0.27 * s, 0.32 * s, 1); shell(0.12 * s, 0.3 * s, 0.38 * s, 0.38 * s, 1); shell(-0.08 * s, 0.33 * s, 0.47 * s, 0.42 * s, 1); shell(-0.27 * s, 0.27 * s, 0.27 * s, 0.3 * s, -1); k.pop(); };
  hall(-0.17, 1.1, -0.07); hall(0.2, 0.92, 0.07);
  k.push(-0.33, 0, -0.42, 0.3); shell(0.03, 0.12, 0.12, 0.15, 1); shell(-0.06, 0.11, 0.1, 0.13, -1); k.pop();
};

BUILD.burj_khalifa = (k) => {
  k.ground(C.sand, 0.5); k.cyl(C.water, 0.4, 0.4, 0.012, 0, 0, 0, 24); k.cyl(C.marbleD, 0.27, 0.29, 0.025, 0, 0, 0, 18);
  const g = 0x9fb4c1, g2 = 0x84a0b0, m = { m: "m" };
  k.cyl(g, 0.042, 0.05, 0.98, 0, 0.02, 0, 9, m); k.cyl(g2, 0.026, 0.034, 0.12, 0, 1.0, 0, 9, m); k.cyl(g, 0.013, 0.02, 0.09, 0, 1.12, 0, 8, m); k.limb(0xd8dde0, [0, 1.2, 0], [0, 1.4, 0], 0.009, 0.002, 6, m);
  for (let j = 0; j < 3; j++) {
    k.push(0, 0, 0, (j * TAU) / 3 + 0.2);
    for (let i = 0; i < 5; i++) { const h = 0.9 - i * 0.165 - j * 0.055, r = 0.036 - i * 0.002, z = 0.036 + i * 0.038; k.cyl(i % 2 ? g : g2, r * 0.94, r, h, 0, 0.02, z, 9, m); k.cyl(0xd8dde0, r * 0.98, r * 0.98, 0.008, 0, 0.02 + h, z, 9, m); for (let b = 1; b < h / 0.16; b++) k.cyl(0x5f7886, r * 1.02, r * 1.02, 0.006, 0, 0.02 + b * 0.16, z, 9, m); }
    k.pop();
  }
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; k.palm(Math.cos(a) * 0.44, 0, Math.sin(a) * 0.44, 0.08); } k.sph(C.gold, 0.006, 0, 1.4, 0, { m: "g" }, 5);
};


/* ------------------------------------------------------------------ runtime */
const RISE = 1.2, SINK = 0.7, MAX_BUILDS_PER_FRAME = 2;

export const WONDERS = DATA.map((d) => ({ size: 1, yaw: 0, nudge: null, ...d, build: () => buildWonder(d.id) }));

/** Returns a THREE.Group holding the model at unit scale (about 1 tall, +Y up, floor at y=0). */
export function buildWonder(id) {
  const kit = new Kit();
  BUILD[id](kit);
  const g = new THREE.Group();
  g.name = id;
  g.add(...kit.finish());
  return g;
}

export function lonLatToVec3(lon, lat, r = 1, out = new THREE.Vector3()) {
  const phi = ((90 - lat) * Math.PI) / 180, th = ((lon + 180) * Math.PI) / 180;
  return out.set(-Math.sin(phi) * Math.cos(th) * r, Math.cos(phi) * r, Math.sin(phi) * Math.sin(th) * r);
}

const springOut = (t) => (t >= 1 ? 1 : 1 - Math.exp(-6.5 * t) * Math.cos(11 * t));

export class WonderLayer {
  /** @param {{sizeScale?:number, lean?:number}} [opts] lean (radians) tips models toward north, so a
   *  camera looking straight down still reads a silhouette. 0 keeps them exactly on the surface normal. */
  constructor(opts = {}) {
    this.group = new THREE.Group();
    this.group.name = "wonders";
    this.sizeScale = opts.sizeScale ?? 1;
    this.lean = opts.lean ?? 0;
    this._pick = [];
    this._cam = new THREE.Vector3();
    this._pos = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._ringGeo = new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2);
    this._hitGeo = new THREE.CylinderGeometry(0.55, 0.65, 1.15, 8).translate(0, 0.55, 0);
    this._hitMat = new THREE.MeshBasicMaterial();
    this.items = WONDERS.map((w) => {
      const normal = lonLatToVec3(w.lon, w.lat);
      const th = ((w.lon + 180) * Math.PI) / 180;
      const east = new THREE.Vector3(Math.sin(th), 0, Math.cos(th));
      const north = new THREE.Vector3().crossVectors(normal, east);
      // local +X = east, +Y = up, +Z = south
      const frame = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(east, normal, north.clone().negate()));
      return { w, normal, east, north, frame, on: false, t: 1, from: 0, v: 0, ring: null, node: null, model: null, shown: false };
    });
  }

  setVisible(b) { this.group.visible = !!b; }

  /** Meshes for every wonder currently on screen, including one generous invisible hit cylinder each
   *  (Raycaster ignores .visible, so it works even though it is never drawn). */
  pickables() { return this.group.visible ? this._pick : []; }

  /** year: may be fractional. dt: seconds. camera: the THREE camera in use. */
  update(year, dt = 0.016, camera = null) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    this._pick.length = 0;
    const cam = this._cam;
    if (camera) {
      camera.updateWorldMatrix(true, false);
      this.group.updateWorldMatrix(true, false);
      this.group.worldToLocal(cam.setFromMatrixPosition(camera.matrixWorld));
    }
    let builds = 0, queued = 0;
    for (const it of this.items) {
      const w = it.w, on = year >= w.y && (w.end === null || year < w.end);
      if (on !== it.on) {
        it.on = on; it.from = it.v;
        it.t = on ? -Math.min(queued++ * 0.06, 0.9) : 0; // stagger when a big jump raises many at once
        it.ringOn = on && it.v < 0.4;
      }
      // Clearly behind the horizon: hide. The fade band sits where the globe already occludes the model.
      const facing = camera ? THREE.MathUtils.smoothstep(it.normal.dot(cam), 0.965, 0.995) : 1;
      const wanted = facing > 0 && this.group.visible;
      if (on && wanted && !it.node) {
        if (builds >= MAX_BUILDS_PER_FRAME) continue; // wait a frame; its animation has not started yet
        builds++; this._create(it);
      }
      if (it.t < 1) it.t = Math.min(1, it.t + dt / (on ? RISE : SINK));
      const t = Math.max(it.t, 0);
      it.v = on ? it.from + (1 - it.from) * springOut(t) : it.from * (1 - t * t * t);
      if (!on && it.t >= 1) it.v = 0;
      if (!it.node) continue;

      const show = wanted && it.v > 0.004;
      if (show !== it.shown) { it.shown = show; it.node.visible = show; }
      if (!show) { if (it.ring) it.ring.visible = false; continue; }

      // Size grows more slowly than distance, so models stay near-constant on screen but never dominate.
      const dist = camera ? Math.max(cam.distanceTo(it.normal), 0.05) : 2;
      const s = Math.min(0.0225 * Math.pow(dist, 0.65), 0.033) * w.size * this.sizeScale * facing;
      const p = this._pos.copy(it.normal);
      if (w.nudge) p.addScaledVector(it.east, w.nudge[0] * s * 1.2).addScaledVector(it.north, w.nudge[1] * s * 1.2).normalize();
      const v = it.v, rise = Math.min(v, 1);
      it.node.position.copy(p);
      it.node.quaternion.copy(it.frame);
      if (this.lean) { // lift by the amount the far edge would otherwise sink
        it.node.quaternion.multiply(this._quat.setFromAxisAngle(X_AXIS, -this.lean));
        it.node.position.addScaledVector(it.normal, Math.sin(this.lean) * 0.6 * s);
      }
      it.node.scale.setScalar(s);
      const sxz = 0.6 + 0.4 * v;
      it.model.scale.set(sxz, Math.max(v, 0.001), sxz);
      it.model.position.y = -(1 - rise) * 0.55;
      for (const m of it.model.children) {
        const r = m.userData.range;
        m.visible = !r || (year >= r[0] && year < r[1]);
        if (m.visible) this._pick.push(m);
      }
      this._pick.push(it.hit);
      this._updateRing(it, s);
    }
  }

  _create(it) {
    const node = new THREE.Group(), model = buildWonder(it.w.id);
    model.rotation.y = it.w.yaw;
    const hit = new THREE.Mesh(this._hitGeo, this._hitMat);
    hit.visible = false;
    for (const m of [...model.children, hit]) m.userData.wonder = it.w;
    node.add(model, hit);
    node.visible = false;
    this.group.add(node);
    it.node = node; it.model = model; it.hit = hit; it.shown = false;
  }

  _updateRing(it, s) {
    const active = it.ringOn && it.on && it.t >= 0 && it.t < 1;
    if (!active) { if (it.ring) it.ring.visible = false; return; }
    if (!it.ring) {
      it.ring = new THREE.Mesh(this._ringGeo, new THREE.MeshBasicMaterial({ color: 0xf0c25a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      it.ring.renderOrder = 5;
      it.node.add(it.ring);
    }
    const q = 1 - Math.pow(1 - it.t, 3), r = 0.35 + 1.05 * q;
    it.ring.visible = true;
    it.ring.scale.set(r, 1, r);
    it.ring.position.y = 0.05 + r * r * s * 0.5; // clear the globe's curvature at this radius
    it.ring.material.opacity = 0.75 * (1 - it.t) * Math.min(1, it.t * 8);
  }

  dispose() {
    for (const it of this.items) {
      if (it.node) for (const m of it.model.children) m.geometry.dispose();
      if (it.ring) it.ring.material.dispose();
      this.group.remove(it.node);
      it.node = it.model = it.ring = null; it.v = 0; it.on = false; it.t = 1;
    }
    this._ringGeo.dispose(); this._hitGeo.dispose(); this._hitMat.dispose(); this._pick.length = 0;
  }
}
const X_AXIS = new THREE.Vector3(1, 0, 0);

