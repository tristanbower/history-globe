import * as THREE from "three";
export const D2R = Math.PI / 180;
export function ll(lon, lat, r = 1, out = new THREE.Vector3()) { const p = (90 - lat) * D2R, t = (lon + 180) * D2R; return out.set(-Math.sin(p) * Math.cos(t) * r, Math.cos(p) * r, Math.sin(p) * Math.sin(t) * r); }
export function toLL(v) { const r = v.length(), lat = 90 - Math.acos(v.y / r) / D2R; let lon = Math.atan2(v.z, -v.x) / D2R - 180; if (lon < -180) lon += 360; return [lon, lat]; }
export const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
