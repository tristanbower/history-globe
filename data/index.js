// Loads every data module; a missing/broken file degrades gracefully instead of blanking the globe.
const E = ["near-east", "classical", "west-europe", "east-europe", "islamic-world", "east-asia", "south-asia", "steppe", "africa", "americas", "colonial", "modern-west", "modern-east", "interludes"], V = ["ancient", "medieval", "modern"];
const get = p => import(p).catch(e => (console.warn("data module skipped:", p, e.message), { default: [] }));
export async function loadData() {
  const [emp, ev, peo, tours, eras, routes, colors, alias, labels] = await Promise.all([Promise.all(E.map(f => get(`./empires/${f}.js`).then(m => m.default.map(o => (o.file = f, o))))), Promise.all(V.map(f => get(`./events/${f}.js`))), get("./peoples.js"), get("./extras/tours.js"), get("./extras/eras.js"), get("./extras/routes.js"), get("./colors.js"), get("./aliases.js"), get("./labels.js")]);
  const C = colors.default, A = alias.default, fix = a => a && [...new Set(a.map(i => A[i] ?? i).filter(Boolean))];
  for (const o of [...emp.flat(), ...peo.default]) { if (C[o.id]) o.color = C[o.id]; if (labels.default[o.id]) o.label = labels.default[o.id]; }
  for (const m of ev) for (const e of m.default) e.who = fix(e.who); for (const p of peo.default) p.empires = fix(p.empires); for (const t of tours.default) t.focus = fix(t.focus);
  return { empires: emp.flat(), events: ev.flatMap(m => m.default), peoples: peo.default, tours: tours.default, eras: eras.default, narration: eras.narration || [], routes: routes.default };
}
export const FILE_REGION = { "near-east": "Near East", classical: "Mediterranean & Persia", "west-europe": "Western Europe", "east-europe": "Eastern Europe", "islamic-world": "Islamic world", "east-asia": "East Asia", "south-asia": "South & SE Asia", steppe: "Steppe", africa: "Africa", americas: "Americas & Oceania", colonial: "Colonial powers", "modern-west": "Modern: West", "modern-east": "Modern: East & Africa", interludes: "Interludes" };
