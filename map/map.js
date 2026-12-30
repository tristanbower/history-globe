import { loadData } from "../data/index.js";
import { PROVINCES, titleCase } from "../data/provinces.js";
import { buildOwnership, yearToT, tToYear, intYear, fmtYear, span, MIN_Y, MAX_Y } from "../js/timeline-core.js";
import { regions, project, parseYear, nearby, viewLink } from "./core.js";
import { terrain } from "./terrain.js";
import { world, territories } from "./world.js";
import { rail } from "./rail.js";

const $ = id => document.getElementById(id);
const clamp = n => Math.min(MAX_Y,Math.max(MIN_Y,n));
const normalize = s => s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
const isEvent = o => o?.y != null;

async function init() {
  const [data, land] = await Promise.all([loadData(), terrain()]);
  if (!data.empires.length || !data.peoples.length || !data.events.length) throw Error("Missing historical data");
  const lists = { emp:data.empires, peo:data.peoples };
  const ownership = { emp:buildOwnership(lists.emp), peo:buildOwnership(lists.peo) };
  const all = [...lists.emp,...lists.peo,...data.events];
  for (const o of all) o.key = normalize(o.name || o.title);
  const sorted = data.events.sort((a,b) => a.y-b.y);
  for (const e of sorted) {
    let p = land.pick(...project(e.lon,e.lat));
    if (!p) { // offshore events use the closest seed
      const distance = q => Math.hypot(Math.min(Math.abs(q.lon-e.lon),360-Math.abs(q.lon-e.lon))*Math.cos(e.lat*Math.PI/180),q.lat-e.lat);
      p = PROVINCES.reduce((a,b) => distance(a)<distance(b) ? a : b).index;
    }
    e.region = regions[p];
  }
  for (const r of [...new Set(regions.slice(1))].sort()) $("region").add(new Option(r,r));
  for (const k of [...new Set(sorted.map(e=>e.type))].sort()) $("type").add(new Option(titleCase(k),k));

  const hash = new URLSearchParams(location.hash.slice(1));
  let mode = hash.get("m")==="peo" ? "peo" : "emp";
  let year = parseYear(hash.get("y") || "") ?? 1279;
  let selection = lists[mode].find(o=>o.id===hash.get("e"));
  let owners, groups, events, visible, frame, last, progress, speed = 1;
  const map = world($("world"),land,pick,hover);
  const options = $("options"), index = $("index"), detail = $("detail"), results = $("results");
  const nameOf = o => o.title || o.name;

  function row(o, action = () => inspect(o)) {
    const b = document.createElement("button");
    b.className = "row";
    const mark = document.createElement("span");
    if (isEvent(o)) {
      mark.className = "event";
      mark.textContent = "◆";
    } else {
      mark.className = "dot";
      mark.style.setProperty("--color",o.color);
    }
    const info = document.createElement("small");
    info.textContent = isEvent(o) ? fmtYear(o.y) : span(o);
    b.append(mark,nameOf(o),info);
    b.onclick = action;
    return b;
  }
  function heading(el,title,close) {
    const b = document.createElement("button");
    b.className = "close";
    b.setAttribute("aria-label","Close");
    b.textContent = "×";
    b.onclick = close;
    const h = document.createElement("h2");
    h.textContent = title;
    el.replaceChildren(b,h);
    el.hidden = false;
    el.scrollTop = 0;
  }
  function showIndex() {
    heading(index,fmtYear(year),hidePanels);
    index.append(...visible.map(o=>row(o)), ...groups.map(t=>row(t.item)));
    if (!groups.length && !visible.length) index.append("No matches. Try a different region or year.");
    $("browse").setAttribute("aria-expanded","true");
  }
  function hidePanels() {
    options.hidden = results.hidden = index.hidden = true;
    $("browse").setAttribute("aria-expanded","false");
    $("layers").setAttribute("aria-expanded","false");
  }
  function showDetails(o) {
    heading(detail,nameOf(o),() => { selection = null; render(); });
    const meta = document.createElement("small");
    meta.textContent = isEvent(o) ? fmtYear(o.y)+" · "+titleCase(o.type) : span(o);
    detail.append(meta);
    for (const text of [o.text || o.summary, o.languages && "Languages · "+o.languages]) {
      if (!text) continue;
      const p = document.createElement("p");
      p.textContent = text;
      detail.append(p);
    }
    if (isEvent(o)) {
      for (const id of o.who || []) {
        const entity = lists.emp.find(t=>t.id===id);
        if (entity) detail.append(row(entity,()=>inspect(entity,true)));
      }
    } else {
      for (const e of sorted.filter(e=>e.who?.includes(o.id))) detail.append(row(e,()=>inspect(e,true)));
    }
  }
  function inspect(o, travel=false) {
    pause();
    hidePanels();
    $("query").value = "";
    $("query").blur();
    if (travel) {
      $("region").value = "";
      map.changeZoom(0);
      if (isEvent(o)) {
        year = o.y;
        $("type").value = "";
        $("events").checked = true;
      } else {
        mode = lists.peo.includes(o) ? "peo" : "emp";
        const own = ownership[mode], id = lists[mode].indexOf(o)+1;
        if (!own.at(year).includes(id)) {
          const years = [o.start,...o.territory.map(t=>t.y)].filter(y=>y>=MIN_Y && y<=MAX_Y);
          const count = y => own.at(y).filter(n=>n===id).length;
          year = years.sort((a,b)=>count(b)-count(a))[0] ?? clamp(o.start);
        }
      }
    }
    selection = o;
    render();
  }
  function itemAt(hit) {
    return hit.item || hit.capital?.entity || lists[mode][owners[hit.province]-1];
  }
  function pick(hit) {
    hidePanels();
    inspect(itemAt(hit));
  }
  function hover(hit,x,y) {
    const tip = $("tip");
    tip.hidden = true;
    if (!hit || !owners) return;
    const o = itemAt(hit);
    if (!o && !hit.province) return;
    const place = hit.capital?.name || (hit.province && titleCase(PROVINCES[hit.province-1].id));
    tip.textContent = [o && nameOf(o),isEvent(o) ? fmtYear(o.y) : place].filter(Boolean).join(" · ");
    tip.hidden = false;
    tip.style.left = Math.max(0,Math.min(x+12,innerWidth-tip.offsetWidth-6))+"px";
    tip.style.top = Math.max(0,y-tip.offsetHeight-12)+"px";
  }
  // Safari limits history writes. Save the resting state after a scrub.
  let saveTimer;
  function saveView() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const path = viewLink(true,year,mode,selection?.id);
      if (location.pathname+location.hash !== path) history.replaceState(null,"",path);
    },200);
  }
  function render() {
    const region = $("region").value, type = $("type").value, list = lists[mode];
    owners = ownership[mode].at(year);
    if (region) for (let i=1;i<owners.length;i++) if (regions[i]!==region) owners[i]=0;
    groups = territories(owners,list);
    events = sorted.filter(e=>(!region || e.region===region) && (!type || e.type===type));
    visible = $("events").checked ? nearby(events,year) : [];
    const selected = list.indexOf(selection)+1;
    const capitals = [];
    $("capitals").disabled = mode==="peo";
    $("type").disabled = !$("events").checked;
    $("layers").classList.toggle("filtered",!!type && $("events").checked);
    if (mode==="emp" && $("capitals").checked) {
      for (const {item} of groups) for (const k of item.capitals || []) {
        if ((k.from??item.start)<=year && (k.to??item.end)>=year &&
            (!region || regions[land.pick(...project(k.lon,k.lat))]===region)) capitals.push({...k,entity:item});
      }
    }
    map.update({ bitmap: land.paint(owners,list,selected,$("borders").checked), groups, selected,
      capitals, events:visible, names:$("names").checked, grid:$("grid").checked });
    $("tip").hidden = true;
    $("status").hidden = true;
    for (const key of ["emp","peo"]) $(key).setAttribute("aria-pressed",String(mode===key));
    $("date").innerHTML = Math.abs(year)+" <span>"+(year<0?"BCE":"CE")+"</span>";
    $("era").textContent = data.eras.find(e=>e.from<=year && e.to>year)?.name || data.eras.at(-1)?.name || "";
    $("timeline").value = Math.round(yearToT(year)*100000);
    $("timeline").setAttribute("aria-valuetext",fmtYear(year));
    $("back").disabled = !events.some(e=>e.y<year);
    $("next").disabled = !events.some(e=>e.y>year);
    rail($("ticks"),year,$("events").checked ? events : []);
    $("browse").textContent = groups.length+" "+(mode==="peo"?"peoples":"empires")+
      ($("events").checked ? "   ·   ◆ "+visible.length+" nearby event"+(visible.length===1?"":"s") : "")+"   ·   List";
    if ($("highlights").clientHeight) {
      $("highlights").replaceChildren(...[...visible,...groups.map(g=>g.item)].slice(0,6).map(o=>row(o)));
      if (!visible.length && !groups.length) $("highlights").textContent = "No matches. Try another year or region.";
    }
    if (!index.hidden) showIndex();
    if (selection) showDetails(selection);
    else detail.hidden = true;
    $("globe").href = viewLink(false,year,mode,selection?.id);
    if (!frame) saveView();
  }
  function pause() {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = null;
    $("play").setAttribute("aria-label","Play");
    $("play").querySelector("path").setAttribute("d","M6 3v18l15-9z");
    saveView();
  }
  function go(y) {
    pause();
    selection = null;
    year = clamp(y);
    render();
  }
  function tick(now) {
    progress = Math.min(1,progress+Math.min(150,now-last)*speed/330000);
    last = now;
    const y = intYear(tToYear(progress));
    if (y!==year) { year = y; render(); }
    if (progress>=1) pause();
    else frame = requestAnimationFrame(tick);
  }
  $("play").onclick = () => {
    if (frame) return pause();
    hidePanels();
    selection = null;
    if (year===MAX_Y) year = MIN_Y;
    progress = yearToT(year);
    last = performance.now();
    $("play").setAttribute("aria-label","Pause");
    $("play").querySelector("path").setAttribute("d","M5 3h5v18H5zM15 3h5v18h-5z");
    frame = requestAnimationFrame(tick);
    render();
  };
  $("speed").onclick = () => {
    speed = speed===4 ? .5 : speed*2;
    $("speed").textContent = speed+"×";
  };
  function jump(e) {
    if (!e) return;
    year = e.y;
    $("events").checked = true;
    inspect(e);
  }
  $("next").onclick = () => jump(events.find(e=>e.y>year));
  $("back").onclick = () => jump(events.findLast(e=>e.y<year));
  let scrub;
  $("timeline").oninput = e => {
    pause();
    const y = intYear(tToYear(+e.target.value/100000));
    cancelAnimationFrame(scrub);
    scrub = requestAnimationFrame(() => go(y));
  };
  $("date").onclick = () => {
    $("query").value = String(year);
    $("query").focus();
    $("query").select();
    search();
  };
  for (const key of ["emp","peo"]) $(key).onclick = () => {
    mode = key;
    selection = null;
    render();
  };
  $("region").onchange = options.onchange = () => { selection = null; render(); };
  $("browse").onclick = () => {
    const open = index.hidden;
    hidePanels();
    if (open) {
      pause();
      selection = null;
      render();
      showIndex();
    }
  };
  $("layers").onclick = () => {
    const open = options.hidden;
    hidePanels();
    if (open) {
      selection = null;
      render();
      options.hidden = false;
      $("layers").setAttribute("aria-expanded","true");
    }
  };
  $("plus").onclick = () => map.changeZoom(1.5);
  $("minus").onclick = () => map.changeZoom(1/1.5);
  $("fit").onclick = () => map.changeZoom(0);
  function search() {
    hidePanels();
    const q = normalize($("query").value.trim());
    if (!q) return;
    const y = parseYear(q);
    results.hidden = false;
    results.replaceChildren();
    if (y) {
      const b = document.createElement("button");
      b.className = "row";
      b.textContent = "Go to "+fmtYear(y);
      b.onclick = () => { hidePanels(); $("query").value = ""; $("query").blur(); go(y); };
      results.append(b);
    }
    const matches = all.filter(o=>o.key.includes(q)).sort((a,b)=>a.key.indexOf(q)-b.key.indexOf(q));
    for (const o of matches.slice(0,30)) results.append(row(o,()=>inspect(o,true)));
    if (!results.childElementCount) results.textContent = "No matches. Try a name or a year from 3500 BCE to 2026.";
  }
  $("query").oninput = $("query").onfocus = search;
  $("query").onkeydown = e => {
    if (!results.hidden && e.key==="Enter") results.querySelector("button")?.click();
  };
  document.addEventListener("pointerdown",e=>{
    if (!e.target.closest(".search,#options,#layers,#index,#browse")) hidePanels();
  });
  document.addEventListener("keydown",e=>{
    if (e.key==="Escape") { hidePanels(); $("query").blur(); selection=null; render(); return; }
    if (e.target.closest("select,input:not(#timeline)") || e.metaKey || e.ctrlKey) return;
    if (e.key==="/") $("query").focus();
    else if (e.key===" " && !e.target.closest("button")) $("play").click();
    else if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)) {
      const d = ["ArrowLeft","ArrowDown"].includes(e.key) ? -1 : 1;
      go(year+d || d);
    } else return;
    e.preventDefault();
  });
  new ResizeObserver(render).observe($("rail"));
  document.fonts.ready.then(render);
  render();
}
init().catch(e=>{
  console.error(e);
  $("status").hidden = false;
  $("status").textContent = "Map unavailable. Reload to try again.";
});
