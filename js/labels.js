// Empire names engraved across their territory: each label is a strip bent along a great circle, fitted to the biggest contiguous clusters.
import * as THREE from "three"; import { ll } from "./geo.js"; import { PROVINCES } from "../data/provinces.js"; import meta from "../data/provinces-meta.js";
const P = PROVINCES.length, pos = [null], area = [0], nb = [[]];
meta.forEach((m, i) => { pos.push(m[0] ? ll(m[1], m[2]) : ll(PROVINCES[i].lon, PROVINCES[i].lat)); area.push(Math.max(m[0], 1) * 1000 / (6371 * 6371)); nb.push(new Set(m[3])); });
// treat close islands as connected so archipelagos (Japan, Greece, Indonesia…) form one label
for (let i = 1; i <= P; i++) for (let j = i + 1; j <= P; j++) if (pos[i].dot(pos[j]) > Math.cos(.095)) { nb[i].add(j); nb[j].add(i); }
const nbA = nb.map(s => [...s]);
export const provPos = pos;
/** clusters of one owner, biggest first: {c,right,w,h,area} */
export function clusters(own, e) {
  const seen = new Set(), out = [];
  for (let s = 1; s <= P; s++) if (own[s] === e && !seen.has(s)) {
    const st = [s], C = []; seen.add(s); while (st.length) { const p = st.pop(); C.push(p); for (const q of nbA[p]) if (own[q] === e && !seen.has(q)) { seen.add(q); st.push(q); } }
    let A = 0; const c = new THREE.Vector3(); for (const p of C) { A += area[p]; c.addScaledVector(pos[p], area[p]); } c.normalize();
    const E = new THREE.Vector3(c.z, 0, -c.x).normalize(), N = new THREE.Vector3().crossVectors(c, E); let xx = 0, yy = 0, xy = 0; for (const p of C) { const x = pos[p].dot(E), y = pos[p].dot(N), a = area[p]; xx += a * (x * x + a / 11); yy += a * (y * y + a / 11); xy += a * x * y; } xx /= A; yy /= A; xy /= A;
    let th = .5 * Math.atan2(2 * xy, xx - yy); const l = Math.sqrt(Math.max(0, (xx - yy) ** 2 / 4 + xy * xy)), l1 = Math.sqrt((xx + yy) / 2 + l), l2 = Math.sqrt(Math.max(1e-7, (xx + yy) / 2 - l)); let w = l1, h = l2; const lim = .75; if (Math.abs(th) > lim) { th = Math.sign(th) * Math.max(0, Math.PI / 2 - Math.abs(th)) * .0; w = Math.sqrt(xx); h = Math.sqrt(yy); }
    out.push({ c, right: E.clone().multiplyScalar(Math.cos(th)).addScaledVector(N, Math.sin(th)), w: Math.min(1.3, w * 3.0), h: h * 1.5, area: A });
  }
  return out.sort((a, b) => b.area - a.area);
}
export class Labels {
  constructor(anis = 8) { this.group = new THREE.Group(); this.tex = new Map(); this.live = new Map(); this.geo = new THREE.PlaneGeometry(1, 1, 28, 1); this.anis = anis; }
  #texture(key, name, two) {
    let t = this.tex.get(key + two); if (t) return t; const c = document.createElement("canvas"), x = c.getContext("2d"), S = 56, F = `700 ${S}px Cinzel, "Trajan Pro", Georgia, serif`; let L = [name.toUpperCase()];
    if (two) { const w = L[0].replace(/-/g, "- ").split(" "); let best = null; for (let i = 1; i < w.length; i++) { const p = [w.slice(0, i).join(" ").replace(/- /g, "-"), w.slice(i).join(" ").replace(/- /g, "-")], m = Math.max(p[0].length, p[1].length) + (/^(OF|THE|AND|&)$/.test(w[i - 1]) ? 2.5 : 0); if (!best || m < best.m) best = { p, m }; } if (!best) return null; L = best.p; }
    const set = () => { x.font = F; if ("letterSpacing" in x) x.letterSpacing = "7px"; }; set(); const W = L.map(l => Math.ceil(x.measureText(l).width)), w = Math.max(...W) + 26, LH = 62, H = 22 + LH * L.length; c.width = w; c.height = H; set(); x.textBaseline = "middle"; x.lineJoin = "round";
    L.forEach((l, i) => { const X = (w - W[i]) / 2 + 3, Y = 14 + LH * (i + .5); x.shadowColor = "rgba(0,0,0,.9)"; x.shadowBlur = 8; x.lineWidth = 7; x.strokeStyle = "rgba(14,8,2,.82)"; x.strokeText(l, X, Y); }); x.shadowBlur = 0; L.forEach((l, i) => { const X = (w - W[i]) / 2 + 3, Y = 14 + LH * (i + .5), g = x.createLinearGradient(0, Y - 28, 0, Y + 28); g.addColorStop(0, "#fffaf0"); g.addColorStop(.55, "#f6e3b4"); g.addColorStop(1, "#d9b469"); x.fillStyle = g; x.fillText(l, X, Y); });
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = this.anis; tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter; t = { tx, r: w / H, n: L.length }; this.tex.set(key + two, t); return t;
  }
  #mesh(t) {
    const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { t: { value: t.tx }, c: { value: new THREE.Vector3() }, r: { value: new THREE.Vector3() }, sz: { value: new THREE.Vector2() }, a: { value: 0 } },
      vertexShader: `uniform vec3 c,r; uniform vec2 sz; varying vec2 u; varying float f; void main(){ u=uv; float x=position.x*sz.x, y=position.y*sz.y; vec3 up=cross(c,r); vec3 q=c*cos(x)+r*sin(x); q=normalize(q+up*y)*1.006; f=dot(normalize(q),normalize(cameraPosition-q)); gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: `uniform sampler2D t; uniform float a; varying vec2 u; varying float f; void main(){ vec4 k=texture2D(t,u); gl_FragColor=vec4(k.rgb*.92,k.a*a*smoothstep(.12,.42,f)); }` });
    const o = new THREE.Mesh(this.geo, m); o.frustumCulled = false; this.group.add(o); return o;
  }
  /** rebuild targets after an ownership change */
  sync(own, list, mode) {
    const counts = new Map(); for (let p = 1; p < own.length; p++) if (own[p]) counts.set(own[p], 1); const want = new Set();
    for (const e of counts.keys()) { const cl = clusters(own, e); cl.forEach((k, i) => { if (i > 4 || (i && k.area < Math.max(.018, cl[0].area * .22))) return; const o = list[e - 1], nm = o.label || o.name.replace(/\s*\(.*?\)/g, ""), t1 = this.#texture(`${mode}:${e}`, nm, 0), h1 = Math.min(k.w / t1.r, k.h, .16), t2 = nm.length > 9 && this.#texture(`${mode}:${e}`, nm, 1), h2 = t2 ? Math.min(k.w / t2.r, k.h * 1.45, .24) : 0, two = h2 / 2 > h1 * 1.12, t = two ? t2 : t1, h = two ? h2 : h1, key = `${mode}:${e}:${i}:${two ? 2 : 1}`; want.add(key); let L = this.live.get(key); if (!L) { L = { m: this.#mesh(t), key }; this.live.set(key, L); L.m.material.uniforms.c.value.copy(k.c); L.m.material.uniforms.r.value.copy(k.right); L.m.material.uniforms.sz.value.set(h * t.r, h); } if (k.c.dot(L.m.material.uniforms.c.value) < .97) { L.m.material.uniforms.c.value.copy(k.c); L.m.material.uniforms.r.value.copy(k.right); L.m.material.uniforms.a.value = 0; } L.t = { c: k.c, r: k.right, h, ar: t.r, n: t.n }; L.e = e; L.dead = false; }); }
    for (const [k, L] of this.live) if (!want.has(k)) L.dead = true;
  }
  update(dt, cam, vh, sel) {
    const d = cam.position.length(), ppr = vh / (2 * Math.tan(cam.fov * Math.PI / 360) * Math.max(.05, d - 1)), k = 1 - Math.exp(-dt * 4);
    for (const [key, L] of this.live) { const u = L.m.material.uniforms, t = L.t; u.c.value.lerp(t.c, k).normalize(); u.r.value.lerp(t.r, k); u.r.value.addScaledVector(u.c.value, -u.r.value.dot(u.c.value)).normalize(); const hx = Math.min(t.h, t.n * Math.max(30, vh * .062) / ppr); u.sz.value.y += (hx - u.sz.value.y) * Math.min(1, k * 1.6); u.sz.value.x = u.sz.value.y * t.ar; const px = u.sz.value.y * ppr / t.n; let a = L.dead ? 0 : Math.min(1, Math.max(0, (px - 8) / 5)) * 1; if (sel) a *= L.e === sel ? 1 : .35; u.a.value += (a - u.a.value) * Math.min(1, dt * 6); L.m.visible = u.a.value > .01; if (L.dead && u.a.value < .02) { L.m.material.dispose(); this.group.remove(L.m); this.live.delete(key); } }
  }
}
