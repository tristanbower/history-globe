// Usage: node tools/validate.mjs [file ...]   (no args = everything, plus cross-file overlap/coverage report)
import { readdirSync, existsSync } from "fs"; import { resolve } from "path"; import { pathToFileURL } from "url";
import { PROV_INDEX, GROUPS, expand } from "../data/provinces.js";
const root = resolve(import.meta.dirname, ".."); let errs = 0, warns = 0;
const E = (f, m) => { errs++; console.log(`ERROR ${f}: ${m}`); }, W = (f, m) => { warns++; console.log(`warn  ${f}: ${m}`); };
const TYPES = "battle founding fall invention religion disaster discovery culture trade politics".split(" ");
let files = process.argv.slice(2).map(f => resolve(f));
const all = !files.length;
if (all) files = ["data/empires", "data/events"].flatMap(d => readdirSync(`${root}/${d}`).filter(f => f.endsWith(".js") && !f.startsWith("index")).map(f => `${root}/${d}/${f}`)).concat([`${root}/data/peoples.js`].filter(existsSync));
const okYear = y => Number.isInteger(y) && y !== 0 && y >= -400000 && y <= 2026;
const okLL = o => typeof o.lon === "number" && typeof o.lat === "number" && Math.abs(o.lon) <= 180 && Math.abs(o.lat) <= 90;
const ids = new Map(); let nE = 0, nP = 0, nV = 0;
function terr(f, o) {
  if (!o.territory?.length) return E(f, `${o.id}: no territory`);
  if (o.territory[0].y !== o.start || !o.territory[0].set) E(f, `${o.id}: first territory entry must be a "set" at y===start`);
  let last = -1e9; const cur = new Set();
  for (const k of o.territory) {
    if (!okYear(k.y)) E(f, `${o.id}: bad year ${k.y}`); if (k.y < last) E(f, `${o.id}: territory not chronological at ${k.y}`); last = k.y;
    if (k.y > o.end) E(f, `${o.id}: keyframe ${k.y} after end`);
    for (const x of [...(k.set || []), ...(k.add || []), ...(k.drop || [])]) if (x[0] === "@" ? !GROUPS[x.slice(1)] : !PROV_INDEX[x]) E(f, `${o.id}: unknown province/group "${x}"`);
    if (k.set) cur.clear(); expand(k.set).forEach(x => cur.add(x)); expand(k.add).forEach(x => cur.add(x));
    for (const x of expand(k.drop)) if (!cur.delete(x)) W(f, `${o.id} ${k.y}: drops "${x}" it does not hold`);
  }
}
const loaded = [];
for (const f of files) {
  const short = f.replace(root + "/", ""); let d;
  try { d = (await import(pathToFileURL(f))).default; } catch (e) { E(short, e.message); continue; }
  if (!Array.isArray(d)) { E(short, "default export is not an array"); continue; }
  for (const o of d) {
    if (f.includes("/events/")) {
      nV++; const n = o.title || JSON.stringify(o).slice(0, 60);
      if (!o.title || !o.text || !o.cap) E(short, `${n}: needs title,text,cap`); if (!okYear(o.y)) E(short, `${n}: bad y`); if (!okLL(o)) E(short, `${n}: bad lon/lat`);
      if (!TYPES.includes(o.type)) E(short, `${n}: bad type ${o.type}`); if (![1, 2, 3].includes(o.imp)) E(short, `${n}: imp must be 1-3`);
      continue;
    }
    const people = f.endsWith("peoples.js"); people ? nP++ : nE++;
    if (!/^[a-z0-9_]+$/.test(o.id || "")) E(short, `bad id ${o.id}`); if (ids.has(o.id)) E(short, `duplicate id ${o.id} (also ${ids.get(o.id)})`); ids.set(o.id, short);
    if (!/^#[0-9a-f]{6}$/i.test(o.color || "")) E(short, `${o.id}: color must be #rrggbb`);
    for (const k of ["name", "population", "languages", "religion", "summary", "tagline", ...(people ? ["family", "homeland", "today"] : ["kind", "region", "rise", "fall", "legacy"])]) if (typeof o[k] !== "string" || !o[k]) E(short, `${o.id}: missing string ${k}`);
    for (const k of ["figures", "timeline", "hooks", ...(people ? [] : ["capitals", "rulers", "peoples"])]) if (!Array.isArray(o[k])) E(short, `${o.id}: missing array ${k}`);
    if (!okYear(o.start) || !okYear(o.end) || o.start > o.end) E(short, `${o.id}: bad start/end`);
    for (const c of o.capitals || []) if (!okLL(c)) E(short, `${o.id}: capital ${c.name} bad coords`);
    for (const t of o.timeline || []) if (!okYear(t.y) || !t.t) E(short, `${o.id}: bad timeline entry ${JSON.stringify(t)}`);
    terr(short, o); if (!people) loaded.push(o);
  }
}
if (all) {
  const { buildOwnership } = await import("../js/timeline-core.js").catch(() => ({}));
  if (buildOwnership) {
    const own = buildOwnership(loaded);
    for (const y of [-3000, -2000, -1000, -500, -200, 100, 400, 700, 1000, 1250, 1500, 1700, 1800, 1850, 1900, 1938, 1960, 1980, 2026]) {
      const o = own.at(y); let n = 0; const s = new Set(); for (const v of o) if (v) { n++; s.add(v); }
      console.log(`year ${String(y).padStart(5)}: ${String(n).padStart(4)}/${o.length - 1} provinces owned by ${s.size} empires`);
    }
  }
}
console.log(`\n${nE} empires, ${nP} peoples, ${nV} events. ${errs} errors, ${warns} warnings.`); process.exit(errs ? 1 : 0);
