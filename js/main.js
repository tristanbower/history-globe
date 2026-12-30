import { Globe } from "./globe.js"; import { Labels, provPos } from "./labels.js"; import { Markers, activeEvents } from "./markers.js";
import { buildOwnership, areaSeries, yearToT, tToYear, intYear, alive, MIN_Y, MAX_Y } from "./timeline-core.js";
import { loadData } from "../data/index.js"; import { PROVINCES } from "../data/provinces.js"; import meta from "../data/provinces-meta.js"; import { hexRGB, ll } from "./geo.js"; import { UI } from "./ui.js"; import { Tap } from "./view-core.js"; import * as THREE from "three";

const $ = s => document.querySelector(s), qs = new URLSearchParams(location.search), DURATION = 330; // seconds for the whole of history at 1x
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const app = window.app = { t: 0, year: MIN_Y, playing: false, speed: 1, mode: "emp", sel: null, own: null, layers: { labels: true, events: true, wonders: true, routes: true, capitals: true, provinces: false, director: true, rotate: true } };

const SMALL = /^(a|an|the|and|or|of|in|on|at|to|for|from|by|with|as|its|is|into|over|under|vs|de|da|la|al|von)$/i, titleize = s => s.split(" ").map((w, i) => i && w[0] === w[0]?.toLowerCase() && SMALL.test(w) ? w : w[0] ? w[0].toUpperCase() + w.slice(1) : w).join(" ");
async function boot() {
  let globe; try { globe = app.globe = new Globe($("#stage")); } catch (e) { $("#ilede").textContent = "This globe needs WebGL 2, which this browser or device has switched off. Try a recent Chrome, Safari or Firefox."; $("#go").remove(); throw e; }
  const [data] = await Promise.all([loadData(), globe.load(p => { $("#go span").textContent = `Unrolling the map… ${Math.round(p * 100)}%`; }), document.fonts?.load('700 40px Cinzel').catch(() => {})]);
  const mk = list => { const own = buildOwnership(list), A = areaSeries(list, own, meta); list.forEach((o, i) => { o.idx = i + 1; o.series = A.s[i]; o.peak = A.peak[i]; o.rgb = hexRGB(o.color); o.soft = !o.family && (/peoples?$|cultur|^nations?$|tribal nations|chiefdoms|cities$|lands$/i.test(o.kind || "") || /peoples?$|nations$| lands$/i.test(o.name) ) && !/palace/.test(o.kind); if (o.soft) o.rgb[3] = 135; }); return { list, own, N: A.N, colors: [null, ...list.map(o => o.rgb)], buf: new Uint16Array(PROVINCES.length + 1) }; };
  app.data = data; data.events.forEach(e => { e.title = titleize(e.title); e.t = yearToT(e.y); e.pos = ll(e.lon, e.lat); }); data.events.sort((a, b) => a.y - b.y || b.imp - a.imp);
  const tick = () => new Promise(r => setTimeout(r)); // short tasks: let the browser breathe between the heavy boot steps
  await tick(); app.emp = mk(data.empires); await tick(); app.peo = mk(data.peoples); data.peoples.forEach(p => (p.isPeople = true)); app.byId = new Map([...data.peoples, ...data.empires].map(o => [o.id, o]));
  app.labels = new Labels(); app.markers = new Markers(globe.pixelRatio, globe.pointScale); globe.scene.add(app.labels.group, app.markers.group);
  const opt = async (p, f) => { try { f(await import(p)); } catch (e) { console.warn("optional module skipped:", p, e); } };
  await Promise.all([opt("./wonders.js", m => { app.wonders = new m.WonderLayer({ lean: .6 }); app.WONDERS = m.WONDERS; globe.scene.add(app.wonders.group); }), opt("./routes.js", m => { app.routes = new m.RouteLayer(); globe.scene.add(app.routes.group); })]);
  app.ui = new UI(app); bindGlobe(); readHash();
  setYear(app.year, false, true); requestAnimationFrame(frame);
  const b = $("#go"); b.disabled = false; b.firstElementChild.textContent = "Begin history"; $("#goq").hidden = false;
  $("#ilede").textContent = `All of human history and civilization across the globe. ${data.empires.length} empires and states. ${data.peoples.length} peoples. ${data.events.length} events. Fifty-five centuries of everyone wanting that hill.`;
  b.onclick = () => { start(); }; $("#goq").onclick = () => { start(); app.ui.openTours(); };
  if (qs.has("nointro")) start(true);
  app.ready = true;
}
function start(quick) { document.body.classList.remove("intro"); app.started = true; app.globe.shiftT = 0; app.globe.flyTo(app.camLL?.[0] ?? 48, app.camLL?.[1] ?? 27, app.camLL?.[2] ?? defDist(), quick ? .5 : 2.6); app.ui.layout(); }
const defDist = () => innerWidth < innerHeight ? 3.6 : 3.05; app.defDist = defDist;

/** the single source of truth for time */
function setYear(y, animate = true, force = false) {
  y = Math.max(MIN_Y, Math.min(MAX_Y, y)); app.t = yearToT(y); app.yf = y; const iy = y >= MAX_Y ? MAX_Y : intYear(y); if (iy === app.year && !force) return; const prev = app.year; app.year = iy;
  const w = app[app.mode]; w.own.at(iy, w.buf); app.own = w.buf; const jump = Math.abs(yearToT(prev) - app.t) > .04;
  const ch = app.globe.setOwners(w.buf, w.colors, animate && !jump); if (ch || force) app.dirty = true;
  app.globe.u.uNight.value = Math.max(0, Math.min(1, (iy - 1885) / 70));
}
app.setYear = setYear;
app.setT = (t, a) => setYear(tToYear(Math.max(0, Math.min(1, t))), a);
app.play = on => { if (on && app.year >= MAX_Y) setYear(MIN_Y, false); app.playing = on; document.body.classList.toggle("playing", on); $("#bPlay").setAttribute("aria-label", on ? "Pause" : "Play"); app.audio?.setPlaying(on); };
app.sound = async on => { if (!app.audio) return; try { on ? await app.audio.enable() : app.audio.disable(); } catch (e) { console.warn(e); } $("#bSound").setAttribute("aria-pressed", String(!!app.audio.enabled)); app.audio.setPlaying(app.playing); };
app.setMode = m => { if (app.mode === m) return; app.mode = m; app.globe.owner.fill(0); app.globe.force = true; if (app.sel && !!app.sel.isPeople !== (m === "peo")) app.select(null); setYear(app.yf, true, true); app.ui.modeChanged(); };
app.centroid = (o, y = app.year) => { const w = o.isPeople ? app.peo : app.emp, b = w.own.at(y), c = new THREE.Vector3(); let a = 0; const n = new THREE.Vector3(); for (let p = 1; p < b.length; p++) if (b[p] === o.idx) { a += meta[p - 1][0]; n.addScaledVector(provPos[p], meta[p - 1][0] + 1); } if (!a && !n.lengthSq()) return null; // anchor on the province nearest to the mean, so sprawling empires do not centre on an ocean
  n.normalize(); let best = -2; for (let p = 1; p < b.length; p++) if (b[p] === o.idx && provPos[p].dot(n) > best) { best = provPos[p].dot(n); c.copy(provPos[p]); } const lon = Math.atan2(c.z, -c.x) * 180 / Math.PI - 180, lat = Math.asin(c.y) * 180 / Math.PI; return { lon: lon < -180 ? lon + 360 : lon, lat, area: a, dist: Math.max(1.5, Math.min(defDist(), 1.45 + Math.sqrt(a / 1000) * .33)) }; };
app.areaAt = o => { let a = 0; const w = o.isPeople ? app.peo : app.emp, b = w.own.at(app.year); for (let p = 1; p < b.length; p++) if (b[p] === o.idx) a += meta[p - 1][0]; return a; };
/** open an entity; fly: move camera; travel: also move time to when it is alive */
app.select = (o, { fly = true, travel = true } = {}) => {
  app.sel = o; app.globe.u.uSel.value = 0; if (o) { if (!!o.isPeople !== (app.mode === "peo")) app.setMode(o.isPeople ? "peo" : "emp"); if (travel && (!alive(o, app.year) || !app.areaAt(o))) { app.play(false); setYear(o.peak.y || o.start, true); } app.globe.u.uSel.value = o.idx; if (fly) { const c = app.centroid(o); if (c) app.globe.flyTo(c.lon, c.lat, Math.min(c.dist + .15, defDist())); } app.audio?.ui("open"); } app.ui.panel(o); };
app.openEvent = (e, travel = true) => { if (travel) { app.play(false); setYear(e.y, true); } app.selEv = e; app.globe.flyTo(e.lon, e.lat, Math.min(app.globe.camera.position.length(), 2.1)); app.ui.eventCard(e); };
app.jumpEvent = d => { const L = app.data.events.filter(e => e.imp === 3), i = d > 0 ? L.findIndex(e => e.y > app.year) : L.findLastIndex(e => e.y < app.year); if (L[i]) app.openEvent(L[i]); };

let mv = 0; const tap = new Tap();
function bindGlobe() {
  const el = app.globe.el, st = $("#stage"), thing = (x, y) => { // nearest marker / wonder under the pointer
    let b = null, bd = 24; if (app.layers.events) for (const s of app.markers.slots) if (s.ev && s.vis > .3) { const p = app.globe.project(s.s.position); if (p) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; b = { ev: s.ev }; } } }
    if (!b && app.layers.wonders && app.WONDERS) for (const w of app.WONDERS) if (w.y <= app.year && (!w.end || w.end > app.year)) { const p = app.globe.project(w._p ||= ll(w.lon, w.lat, 1.012)); if (p) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < Math.min(bd, 16)) { bd = d; b = { w }; } } } return b; };
  const at = (x, y) => { const h = app.globe.hit(x, y); if (!h) return null; const p = app.globe.provAt(...h); return p ? { p, o: app.own[p] ? app[app.mode].list[app.own[p] - 1] : null } : null; };
  el.addEventListener("pointerdown", e => { tap.start(e.pointerId, e.clientX, e.clientY, performance.now(), e.isPrimary); app.ui.tip(null); });
  el.addEventListener("pointercancel", () => tap.cancel());
  el.addEventListener("pointermove", e => { tap.move(e.pointerId, e.clientX, e.clientY); if (e.buttons || performance.now() - mv < 40) return; mv = performance.now(); const x = e.clientX, y = e.clientY, th = thing(x, y), a = th ? null : at(x, y); app.globe.u.uHover.value = a?.o ? a.o.idx : 0; st.classList.toggle("hit", !!(th || a?.o)); app.ui.tip(th || a, x, y); });
  el.addEventListener("pointerleave", () => { app.ui.tip(null); app.globe.u.uHover.value = 0; });
  el.addEventListener("pointerup", e => { if (!tap.end(e.pointerId, e.clientX, e.clientY, performance.now())) return; /* drags, pinches and long presses are not clicks */ const th = thing(e.clientX, e.clientY); if (th?.ev) return app.openEvent(th.ev, false); if (th?.w) return app.ui.wonderCard(th.w); const a = at(e.clientX, e.clientY); app.ui.eventCard(null); if (a?.o) app.select(a.o, { fly: false }); else app.select(null); });
}
function readHash() { const h = new URLSearchParams(location.hash.slice(1)), g = k => h.get(k) ?? qs.get(k); const y = parseInt(g("y"), 10); if (!isNaN(y) && y) app.year = Math.max(MIN_Y, Math.min(MAX_Y, y)); if (g("m") === "peo") app.mode = "peo"; const c = g("c"); if (c) app.camLL = c.split(",").map(Number); const e = g("e"); if (e && app.byId.get(e)) setTimeout(() => { const o = app.byId.get(e); app.select(o, { travel: isNaN(y), fly: !c }); }, 60); app.ui.modeChanged(); }
app.link = () => `${location.origin}${location.pathname}#y=${app.year}${app.sel ? "&e=" + app.sel.id : ""}${app.mode === "peo" ? "&m=peo" : ""}`;

let last = performance.now(), lblT = 0, slow = 0, fired = -1;
function frame(now) {
  requestAnimationFrame(frame); const raw = Math.min(.5, (now - last) / 1000), dt = Math.min(.1, raw); last = now; const g = app.globe;
  if (app.playing && !app.tour) { const p = app.t; app.setT(app.t + dt * app.speed / DURATION); if (app.t >= 1) app.play(false); crossed(p, app.t); }
  app.ui.tourTick(dt);
  const w = app[app.mode], sel = app.sel?.idx || (app.tour?.focusIdx ?? 0); g.u.uSel.value = app.sel ? app.sel.idx : 0;
  lblT += dt; if (app.dirty && lblT > .12) { lblT = 0; app.dirty = false; app.labels.sync(app.own, w.list, app.mode); if (app.mode === "emp") { const c = []; for (const o of app.data.empires) if (alive(o, app.year)) for (const k of o.capitals || []) if ((k.from ?? o.start) <= app.year && (k.to ?? o.end) >= app.year) c.push(k); app.markers.setCapitals(c); app.caps = c; } else app.markers.setCapitals([]); app.ui.world(); }
  app.labels.group.visible = app.layers.labels; app.labels.update(dt, g.camera, innerHeight, app.sel?.idx);
  slow += dt; if (slow > .09) { slow = 0; const ev = app.layers.events ? activeEvents(app.data.events, app.yf, app.playing, app.speed) : []; if (app.selEv && !ev.includes(app.selEv)) ev.unshift(app.selEv); app.markers.sync(ev.slice(0, 15)); app.ui.tick(ev); app.audio?.setYear(app.year); }
  app.markers.caps.visible = app.layers.capitals; app.markers.update(dt, g.camera, app.selEv);
  app.wonders?.setVisible(app.layers.wonders); app.wonders?.update(app.year, dt, g.camera); app.routes?.setVisible(app.layers.routes); app.routes?.update(app.year, dt, g.camera);
  const idle = now - g.lastInput > 9000; g.controls.autoRotate = !reduced && app.layers.rotate && !g.fly && !g.follow && !app.tour && ((idle && !app.sel && !app.selEv) || !app.started); if (!app.started) g.shiftT = innerWidth > 860 ? -innerWidth * .2 : 0;
  g.u.uProvLines.value = app.layers.provinces ? .9 : 0; g.render(raw); app.recorder?.frame(); app.frames = (app.frames || 0) + 1;
}
/** fire captions, sounds and the director camera for events the playhead passed */
function crossed(a, b) { const E = app.data.events; let best = null; for (let i = lowerB(E, a); i < E.length && E[i].t <= b; i++) { const e = E[i]; if (!best || e.imp > best.imp) best = e; } if (!best) return; app.audio?.event(best.type, best.imp); app.ui.caption(best); if (app.layers.director && best.imp >= 2 && !app.sel && !app.globe.fly && performance.now() - app.globe.lastInput > 7000 && performance.now() - (app.dirAt || 0) > (best.imp === 3 ? 2600 : 4200)) { app.dirAt = performance.now(); app.globe.follow = ll(best.lon, Math.max(-35, Math.min(48, best.lat * .85))); } }
function lowerB(E, t) { let lo = 0, hi = E.length; while (lo < hi) { const m = (lo + hi) >> 1; if (E[m].t <= t) lo = m + 1; else hi = m; } return lo; }
boot().catch(e => { console.error(e); if ($("#go")) $("#go span").textContent = "The map failed to load. Refresh to retry."; });
