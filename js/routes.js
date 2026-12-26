// Trade routes, campaigns, migrations and voyages drawn as glowing ribbons on the unit globe.
//
//   const routes = new RouteLayer(); scene.add(routes.group);
//   routes.update(year, dt, camera);   // every frame; dt in seconds, year may be fractional
//   routes.active(year);               // route data objects on show at that year
//
// One mesh (one draw call) per route on show. Geometry is built the first time a route appears.
import * as THREE from "three";
import ROUTES from "../data/extras/routes.js";

const RAD = Math.PI / 180;
const NOW = 2026;            // routes that run to the present do not fade out
const LINGER = 15;           // years a finished campaign or voyage takes to fade
const STEP = 0.35 * RAD;     // arc between ribbon samples
const JUMP = 40;             // a year change this large in one frame snaps instead of animating
const KIND = { trade: 0, campaign: 1, migration: 2, voyage: 3 };
const HALF_WIDTH = [6, 10, 15, 9];   // half ribbon width in px, including glow

const clamp01 = (x) => Math.min(1, Math.max(0, x));

// ───────── geometry on the sphere (plain arrays)

function toVec([lon, lat]) {
  const phi = (90 - lat) * RAD, theta = (lon + 180) * RAD;
  return [-Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)];
}

function angle(a, b) {
  const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
  return Math.atan2(Math.hypot(x, y, z), a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
}

// t outside 0..1 extrapolates along the same great circle.
function slerp(a, b, t) {
  const w = angle(a, b), s = Math.sin(w);
  let ka = 1 - t, kb = t;
  if (s > 1e-6) { ka = Math.sin((1 - t) * w) / s; kb = Math.sin(t * w) / s; }
  const v = [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
}

// Centripetal Catmull-Rom built from slerps: passes through every waypoint, does not overshoot on
// uneven spacing, and never sees longitude, so the antimeridian needs no special case.
export function samplePath(path) {
  const p = path.map(toVec), n = p.length;
  const points = [p[0]], lengths = [0], waypoints = [0];
  let total = 0;
  for (let i = 0; i < n - 1; i++) {
    const p1 = p[i], p2 = p[i + 1];
    const p0 = i > 0 ? p[i - 1] : slerp(p1, p2, -0.25);
    const p3 = i < n - 2 ? p[i + 2] : slerp(p1, p2, 1.25);
    const knot = (a, b) => Math.sqrt(Math.max(angle(a, b), 1e-5));
    const t1 = knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3);
    const count = Math.max(3, Math.ceil(angle(p1, p2) / STEP));
    for (let k = 1; k <= count; k++) {
      const t = t1 + (t2 - t1) * (k / count);
      const a1 = slerp(p0, p1, t / t1);
      const a2 = slerp(p1, p2, (t - t1) / (t2 - t1));
      const a3 = slerp(p2, p3, (t - t2) / (t3 - t2));
      const b1 = slerp(a1, a2, t / t2);
      const b2 = slerp(a2, a3, (t - t1) / (t3 - t1));
      const v = slerp(b1, b2, (t - t1) / (t2 - t1));
      total += angle(points[points.length - 1], v);
      points.push(v);
      lengths.push(total);
    }
    waypoints.push(total);
  }
  return { points, lengths, waypoints, total };
}

// Wide ribbons fold over themselves at tight corners; migration paths are approximate, so round them.
function roundCorners(path) {
  let pts = path.points;
  for (let pass = 0; pass < 40; pass++) {
    pts = pts.map((p, i) => (i === 0 || i === pts.length - 1 ? p
      : slerp(slerp(pts[i - 1], pts[i + 1], 0.5), p, 0.5)));
  }
  path.points = pts;
}

function buildGeometry(route, path) {
  const { points, lengths, total } = path;
  const n = points.length;
  const position = new Float32Array(n * 6), tangent = new Float32Array(n * 6);
  const along = new Float32Array(n * 2), side = new Float32Array(n * 2);
  const index = new (n * 2 > 65535 ? Uint32Array : Uint16Array)((n - 1) * 6);
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)], c = points[i];
    const lift = route.kind === "voyage"
      ? 0.005 + 0.006 * Math.sin(Math.PI * clamp01(lengths[i] / total))
      : route.kind === "migration" ? 0.0045 : 0.006;
    for (let s = 0; s < 2; s++) {
      const v = i * 2 + s;
      for (let k = 0; k < 3; k++) {
        position[v * 3 + k] = c[k] * (1 + lift);
        tangent[v * 3 + k] = b[k] - a[k];
      }
      along[v] = lengths[i];
      side[v] = s ? 1 : -1;
    }
    if (i < n - 1) index.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("aTangent", new THREE.BufferAttribute(tangent, 3));
  g.setAttribute("aAlong", new THREE.BufferAttribute(along, 1));
  g.setAttribute("aSide", new THREE.BufferAttribute(side, 1));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  g.boundingSphere.radius += 0.1;
  return g;
}

// ───────── shaders

const VERTEX = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aTangent;
attribute float aAlong;
attribute float aSide;
uniform float uPx;       // world units per CSS pixel at distance 1
uniform float uScale;    // shrinks ribbons when the globe is small on screen
uniform float uHalf;
varying float vAlong;
varying float vSide;     // signed px from the centre line
varying float vWorldPx;  // world units per styled px
varying float vFacing;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec3 up = normalize(mat3(modelMatrix) * position);
  vec3 tangent = mat3(modelMatrix) * aTangent;
  vec3 across = cross(up, tangent);
  across /= max(length(across), 1e-9);
  float depth = max(-(viewMatrix * world).z, 1e-4);
  vWorldPx = uPx * uScale * depth;
  world.xyz += across * aSide * uHalf * vWorldPx;
  vAlong = aAlong;
  vSide = aSide * uHalf;
  vFacing = dot(up, normalize(cameraPosition - world.xyz));
  gl_Position = projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}`;

const FRAGMENT = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
uniform float uKind;
uniform float uAlpha;
uniform float uHalf;
uniform float uTotal;
uniform float uHead;     // revealed length; beyond uTotal when the route has no years
uniform float uOneWay;
uniform float uPhase;    // 0..1, wraps
varying float vAlong;
varying float vSide;
varying float vWorldPx;
varying float vFacing;

float bell(float x, float w) { return exp(-(x * x) / (w * w)); }

void main() {
  #include <logdepthbuf_fragment>
  float v = abs(vSide);
  float behind = (uHead - vAlong) / vWorldPx;           // px behind the head
  if (behind < -1.0) discard;
  float edge = 1.0 - smoothstep(uHalf * 0.7, uHalf, v); // no hard ribbon border
  float light = 0.0;
  float white = 0.0;

  if (uKind < 0.5) {                                    // trade: dashes, pulses both ways
    float cell = vAlong / 0.022;
    float aa = max(fwidth(cell), 1e-4);
    float saw = abs(fract(cell) - 0.5);
    float dash = 1.0 - smoothstep(0.28 - aa, 0.28 + aa, saw);
    dash = mix(dash, 0.56, smoothstep(0.35, 0.9, aa));  // too fine to resolve: even tone
    light = dash * (0.62 * bell(v, 1.3) + 0.16 * bell(v, 3.6));
    float a = fract(vAlong / 0.42 - uPhase);
    float b = fract(-vAlong / 0.42 - uPhase + 0.37);
    float pulse = pow(a, 14.0) * (1.0 - smoothstep(0.97, 1.0, a));
    pulse += (1.0 - uOneWay) * pow(b, 14.0) * (1.0 - smoothstep(0.97, 1.0, b));
    light += pulse * (1.1 * bell(v, 1.7) + 0.4 * bell(v, 4.2));
    white = pulse * bell(v, 1.5) * 0.55;
  } else if (uKind > 1.5 && uKind < 2.5) {              // migration: broad comets
    float c = fract(vAlong / 0.34 - uPhase);
    float comet = pow(c, 3.0) * (1.0 - smoothstep(0.88, 1.0, c));
    light = 0.13 * bell(v, 7.0) + comet * 0.75 * bell(v, mix(2.5, 7.5, c));
    white = comet * bell(v, 2.5) * 0.25;
  } else {                                              // campaign, voyage: line, chevrons, arrowhead
    float voyage = step(2.5, uKind);
    float line = mix(1.7, 1.25, voyage);
    float recent = exp(-max(behind, 0.0) / 160.0);
    light = (0.5 + 0.4 * recent) * bell(v, line) + (0.12 + 0.14 * recent) * bell(v, 4.5);
    float chevron = fract((vAlong + v * vWorldPx * 1.1) / 0.12 - uPhase);
    float mark = smoothstep(0.80, 0.90, chevron) * (1.0 - smoothstep(0.94, 1.0, chevron));
    light += mark * mix(0.5, 0.22, voyage) * bell(v, 4.0);
    float size = mix(15.0, 12.0, voyage);
    float inside = behind * 0.5 - v;                    // triangle opening backwards from the tip
    float arrow = smoothstep(-0.8, 0.8, inside) * (1.0 - smoothstep(size - 1.2, size + 1.2, behind));
    float glow = bell(length(vec2(behind - size * 0.5, v)), size * 0.75);
    light += arrow * 0.95 + glow * 0.4;
    white = arrow * 0.6;
  }

  // Soft ends; routes that are still being drawn keep a crisp head.
  float ends = smoothstep(0.0, 0.02, vAlong + 0.004);
  if (uHead > uTotal * 1.5) ends *= smoothstep(0.0, 0.02, uTotal - vAlong + 0.004);
  float alpha = light * edge * ends * uAlpha * smoothstep(-0.02, 0.16, vFacing);
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(mix(uColor, vec3(1.0), clamp(white, 0.0, 0.8)), min(alpha, 1.0));
  #include <colorspace_fragment>
}`;

// ───────── timing

const lastYear = (r) => (r.years ? r.to + 1 + LINGER : r.to);

function isActive(r, year) {
  return year >= r.from && (r.to >= NOW || year <= lastYear(r));
}

function opacityAt(r, year) {
  if (!isActive(r, year)) return 0;
  if (r.years) return r.to >= NOW ? 1 : clamp01((lastYear(r) - year) / LINGER);
  const ramp = Math.min(30, (r.to - r.from) * 0.15) + 1;
  const fadeIn = (year - r.from + 1) / ramp;
  const fadeOut = r.to >= NOW ? 1 : (r.to - year + 1) / ramp;
  return clamp01(Math.min(fadeIn, fadeOut));
}

// Every waypoint dated Y has been reached at year Y; between dated years the head travels.
function headAt(r, waypoints, year) {
  let i = -1;
  while (i + 1 < r.years.length && r.years[i + 1] <= year) i++;
  if (i < 0) return 0;
  if (i === r.years.length - 1) return waypoints[i];
  const f = clamp01((year - r.years[i]) / (r.years[i + 1] - r.years[i]));
  return waypoints[i] + (waypoints[i + 1] - waypoints[i]) * f;
}

// ───────── layer

export class RouteLayer {
  constructor(routes = ROUTES) {
    this.group = new THREE.Group();
    this.group.name = "routes";
    this.viewportHeight = 0;    // CSS px; set it if the canvas is not the full window height
    this.routes = routes;
    this._items = routes.map((data) => ({ data, mesh: null, path: null, alpha: 0, head: 0, speed: 0 }));
    this._year = null;
    this._snap = true;
    const u = (value) => ({ value });
    this._shared = { uPx: u(0.001), uScale: u(1) };
    // Phases are shared per kind and wrapped, so precision never decays over a long session.
    this._phases = [u(0), u(0), u(0), u(0)];
    this._rates = [0.16, 0.45, 0.22, 0.3];
  }

  active(year) {
    return this.routes.filter((r) => isActive(r, year));
  }

  setVisible(on) {
    on = !!on;
    if (on && !this.group.visible) this._snap = true;
    this.group.visible = on;
  }

  update(year, dt, camera) {
    if (!this.group.visible || !Number.isFinite(year)) return;
    dt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
    const snap = this._snap || Math.abs(year - this._year) > JUMP;
    this._snap = false;
    this._year = year;
    this._phases.forEach((p, i) => { p.value = (p.value + dt * this._rates[i]) % 1; });
    if (camera) this._fitToScreen(camera);

    const ease = 1 - Math.exp(-dt * 7);
    for (const item of this._items) {
      const target = opacityAt(item.data, year);
      if (target === 0 && item.alpha === 0) continue;
      const appearing = item.alpha === 0;
      if (!item.mesh) this._build(item);

      // Opacity eases even across jumps, so scrubbing cross-fades instead of popping.
      item.alpha += (target - item.alpha) * ease;
      if (target === 0 && item.alpha < 0.004) item.alpha = 0;

      if (item.data.years) {
        const goal = headAt(item.data, item.path.waypoints, year);
        if (snap) { item.head = goal; item.speed = 0; }
        else {
          if (appearing) { item.head = year > item.data.to ? goal : 0; item.speed = 0; }
          this._chase(item, goal, dt);
        }
        item.mesh.material.uniforms.uHead.value = item.head;
      }
      item.mesh.material.uniforms.uAlpha.value = item.alpha;
      item.mesh.visible = item.alpha > 0;
    }
  }

  // Critically damped spring: smooth start and stop, works in both directions.
  _chase(item, goal, dt) {
    const k = 2 / 0.45, x = k * dt;
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const gap = item.head - goal;
    const temp = (item.speed + k * gap) * dt;
    item.speed = (item.speed - k * temp) * decay;
    item.head = Math.min(item.path.total, Math.max(0, goal + (gap + temp) * decay));
  }

  _fitToScreen(camera) {
    const height = this.viewportHeight || globalThis.innerHeight || 900;
    const tan = Math.tan(((camera.fov || 45) * RAD) / 2) / (camera.zoom || 1);
    const px = (2 * tan) / height;
    const e = camera.matrixWorld.elements;
    const distance = Math.max(1.01, Math.hypot(e[12], e[13], e[14]));
    this._shared.uPx.value = px;
    this._shared.uScale.value = Math.min(1.15, Math.max(0.55, 1 / (px * distance) / 400));
  }

  _build(item) {
    const { data } = item, kind = KIND[data.kind] ?? 0;
    item.path = samplePath(data.path);
    if (data.kind === "migration") roundCorners(item.path);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        ...this._shared,
        uPhase: this._phases[kind],
        uColor: { value: new THREE.Color(data.color) },
        uKind: { value: kind },
        uHalf: { value: HALF_WIDTH[kind] },
        uAlpha: { value: 0 },
        uOneWay: { value: data.oneWay ? 1 : 0 },
        uTotal: { value: item.path.total },
        uHead: { value: data.years ? 0 : item.path.total * 2 + 1 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    item.mesh = new THREE.Mesh(buildGeometry(data, item.path), material);
    item.mesh.name = data.id;
    item.mesh.renderOrder = 5;
    item.mesh.userData.route = data;
    this.group.add(item.mesh);
  }
}
