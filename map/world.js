import { project } from "./core.js";
import { PROVINCES } from "../data/provinces.js";
import meta from "../data/provinces-meta.js";

export function size(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = Math.min(2, devicePixelRatio);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const c = canvas.getContext("2d");
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, w, h);
  return { w, h, c };
}

export function territories(owners, list) {
  const entities = new Map();
  for (const p of PROVINCES) {
    const id = owners[p.index];
    if (!id) continue;
    if (!entities.has(id)) entities.set(id, { id, item: list[id-1], area: 0, x: 0, y: 0, points: [] });
    const t = entities.get(id), a = meta[p.index-1][0] + 1;
    const [x,y] = project(p.lon, p.lat);
    t.points.push([x,y]);
    t.area += a;
    t.x += x * a;
    t.y += y * a;
  }
  for (const t of entities.values()) {
    const distance = ([x,y]) => (x - t.x/t.area)**2 + (y - t.y/t.area)**2;
    t.anchor = t.points.reduce((a,b) => distance(a) < distance(b) ? a : b);
  }
  return [...entities.values()].sort((a,b) => b.area - a.area);
}

export function world(canvas, terrain, onPick, onHover) {
  let zoom = 1, dx = 0, dy = 0, scale, ox, oy, w, h, model, pending;
  const pins = [], labels = [];
  const screen = (x,y) => [ox + x * scale, oy + y * scale];
  const at = (lon,lat) => screen(...project(lon,lat));
  const local = e => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  function hit(x,y) {
    const pin = pins.find(p => Math.hypot(x-p.x,y-p.y) < p.r);
    const label = labels.find(l => Math.abs(l.x-x) < l.half && Math.abs(l.y-y) < l.height);
    return pin || label || { province: terrain.pick((x-ox)/scale, (y-oy)/scale) };
  }
  function redraw() {
    if (!pending) pending = requestAnimationFrame(draw);
  }
  function draw() {
    pending = null;
    if (!model) return;
    const view = size(canvas), c = view.c;
    w = view.w;
    h = view.h;
    scale = Math.min(w/361, h/151) * zoom;
    const bound = (v,limit) => Math.sign(v) * Math.min(Math.abs(v), Math.max(0,limit));
    dx = bound(dx, 180*scale - w/2);
    dy = bound(dy, 72*scale - h/2);
    ox = w/2 + dx - 180*scale;
    oy = h/2 + dy - 76*scale;
    const { bitmap, groups, events, selected, names, grid, capitals } = model;
    if (grid) {
      c.strokeStyle = "#a1cace24";
      c.lineWidth = .8;
      c.beginPath();
      for (let lat=-75; lat<=90; lat+=15) {
        c.moveTo(...at(-180, lat));
        c.lineTo(...at(180, lat));
      }
      for (let lon=-180; lon<=180; lon+=15) {
        c.moveTo(...at(lon,-75));
        for (let lat=-74; lat<=90; lat+=2) c.lineTo(...at(lon,lat));
      }
      c.stroke();
    }
    c.shadowColor = "#61c3c77a";
    c.shadowBlur = 10;
    c.drawImage(bitmap, ox, oy, scale*360, scale*180);
    c.shadowBlur = 0;
    c.textAlign = "center";
    c.textBaseline = "middle";
    if (names && w > 640) {
      c.font = 'italic 15px Alegreya, Georgia';
      c.fillStyle = "#a3c6cfaa";
      for (const [lon,lat,name] of [[-143,0,"P A C I F I C"],[-32,25,"A T L A N T I C"],[78,-22,"I N D I A N"],[-20,-35,"A T L A N T I C"]]) {
        c.fillText(name,...at(lon,lat));
      }
    }
    pins.length = labels.length = 0;
    for (const k of capitals) {
      const [x,y] = at(k.lon,k.lat);
      c.fillStyle = "#fff5ce";
      c.strokeStyle = "#211c17";
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(x,y,2.8,0,Math.PI*2);
      c.fill();
      c.stroke();
      pins.push({ x,y,r:6,capital:k });
    }
    const boxes = [];
    for (const item of events) {
      const [x,y] = at(item.lon,item.lat);
      const r = w < 700 ? 5 : 7;
      c.save();
      c.translate(x,y);
      c.rotate(Math.PI/4);
      c.fillStyle = "#32251b";
      c.strokeStyle = "#ffdc94";
      c.lineWidth = 2;
      c.shadowColor = "#20160e";
      c.shadowBlur = 5;
      c.fillRect(-r,-r,2*r,2*r);
      c.strokeRect(-r,-r,2*r,2*r);
      c.fillStyle = "#ffdc94";
      c.fillRect(-2,-2,4,4);
      c.restore();
      pins.unshift({ x,y,r:12,item });
      boxes.push([x,y,10,10]);
    }
    if (!names) return;
    const ordered = selected ? [...groups].sort((a,b) => (b.id===selected)-(a.id===selected)) : groups;
    for (const t of ordered) {
      const [x,y] = screen(...t.anchor);
      const pixels = Math.sqrt(t.area)*scale;
      if (pixels < 52 && t.id !== selected) continue;
      const font = Math.max(11, Math.min(18, 10 + pixels/85));
      c.font = '700 ' + font + 'px Alegreya, Georgia, serif';
      const name = t.item.label || t.item.name;
      const half = c.measureText(name).width / 2;
      if (x-half<2 || x+half>w-2 || y<9 || y>h-9) continue;
      if (boxes.some(([a,b,u,v])=> Math.abs(x-a)<half+u+8 && Math.abs(y-b)<font/2+v+6)) continue;
      boxes.push([x,y,half,font/2]);
      labels.push({x,y,half,height:font/2,item:t.item});
      c.lineJoin = "round";
      c.lineWidth = 3;
      c.strokeStyle = "#162024d9";
      c.strokeText(name,x,y);
      c.fillStyle = t.id === selected ? "#ffdf91" : "#fff8e5";
      c.fillText(name,x,y);
    }
  }
  function changeZoom(factor,x=w/2,y=h/2) {
    const next = Math.max(1,Math.min(10,zoom*factor));
    dx = (dx + w/2 - x)*next/zoom + x - w/2;
    dy = (dy + h/2 - y)*next/zoom + y - h/2;
    zoom = next;
    if (zoom === 1) dx = dy = 0;
    onHover(null);
    redraw();
  }
  const pointers = new Map();
  const distance = () => {
    const [a,b] = pointers.values();
    return Math.hypot(a[0]-b[0],a[1]-b[1]);
  };
  let start;
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,local(e));
    start = pointers.size === 1 ? local(e) : null;
    onHover(null);
  };
  canvas.onpointermove = e => {
    const [x,y] = local(e), prev = pointers.get(e.pointerId);
    if (!prev) return onHover(hit(x,y),x,y);
    if (start && Math.hypot(x-start[0],y-start[1]) > 5) start = null;
    const old = pointers.size === 2 && distance();
    pointers.set(e.pointerId,[x,y]);
    if (old) {
      const [a,b] = pointers.values();
      changeZoom(distance()/old,(a[0]+b[0])/2,(a[1]+b[1])/2);
    } else if (!start && zoom>1) {
      dx += x-prev[0];
      dy += y-prev[1];
      redraw();
    }
  };
  canvas.onpointerup = e => {
    pointers.delete(e.pointerId);
    if (start) onPick(hit(...local(e)));
    start = null;
  };
  canvas.onlostpointercapture = e => { pointers.delete(e.pointerId); start = null; };
  canvas.onpointerleave = () => onHover(null);
  canvas.onwheel = e => {
    e.preventDefault();
    changeZoom(Math.exp(-e.deltaY*.002),...local(e));
  };
  canvas.onkeydown = e => {
    if (e.key === "+" || e.key === "=") changeZoom(1.5);
    else if (e.key === "-") changeZoom(1/1.5);
    else if (e.key.startsWith("Arrow")) {
      dx += (e.key==="ArrowLeft" ? 1 : e.key==="ArrowRight" ? -1 : 0)*50;
      dy += (e.key==="ArrowUp" ? 1 : e.key==="ArrowDown" ? -1 : 0)*50;
      redraw();
    } else return;
    e.stopPropagation();
    e.preventDefault();
  };
  new ResizeObserver(redraw).observe(canvas);
  document.fonts.ready.then(redraw);
  return { update(data) { model = data; redraw(); }, changeZoom };
}
