import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ll, toLL, hexRGB, ease } from "./geo.js";
import { adaptRatio, fitPlan, fixedBuffer, usesWebKit } from "./view-core.js";

const PW = 4096, PH = 2048, TW = 1024;
const vert = `varying vec2 vUv; varying vec3 vP; void main(){ vUv=uv; vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const frag = `
precision highp float; precision highp int;
uniform sampler2D tProv,tCol,tMeta,tDay,tRelief,tNight; uniform vec3 uSun; uniform float uTime,uSel,uHover,uNight,uFill,uProvLines;
varying vec2 vUv; varying vec3 vP;
const vec2 S=vec2(${PW}.,${PH}.);
vec4 prov(vec2 p){ return texelFetch(tProv, ivec2(int(mod(p.x,S.x)), int(clamp(p.y,0.,S.y-1.))), 0); }
int pid(vec4 t){ return int(t.r*255.+.5)+256*int(t.g*255.+.5); }
float own(vec4 m){ return floor(m.r*255.+.5)+256.*floor(m.g*255.+.5); }
float bs(float x){ x=abs(x); return x<1. ? (4.-6.*x*x+3.*x*x*x)/6. : x<2. ? pow(2.-x,3.)/6. : 0.; }
void main(){
  vec3 n=normalize(vP), V=normalize(cameraPosition-vP); vec2 st=vUv*S; float cl=max(.08,sqrt(max(0.,1.-n.y*n.y)));
  vec2 fw=max(fwidth(st),vec2(1e-4)), stp=max(vec2(1.),fw*.75);
  // ── province / owner field, b-spline filtered so borders are smooth at any zoom
  vec4 t0=prov(floor(st)); int id0=pid(t0); vec4 m0=texelFetch(tMeta,ivec2(id0,0),0); float o0=own(m0);
  vec4 cs=vec4(0.); float cv=0.,ws=0.,mt=0.,mp=0.,fl=0.; vec2 b=floor(st-.5), f=(st-.5-b)/stp;
  for(int j=-1;j<=2;j++) for(int i=-1;i<=2;i++){ vec2 o=vec2(float(i),float(j)); float w=bs(o.x-f.x)*bs(o.y-f.y); vec4 t=prov(b+floor(o*stp+.5)); int id=pid(t); float c=t.b*w; vec4 m=texelFetch(tMeta,ivec2(id,0),0), k=texelFetch(tCol,ivec2(id,0),0);
    ws+=w; cv+=c; float cw=c+w*.002; cs+=vec4(k.rgb*k.a,k.a)*cw; fl+=m.a*cw; if(own(m)==o0) mt+=cw; if(id==id0) mp+=cw; }
  float land=smoothstep(.3,.62,cv/ws), cd=cv+ws*.002; cs/=cd; fl/=cd; mt/=cd; mp/=cd; mt=max(mt,1.-mt); mp=max(mp,1.-mp);
  float a=cs.a; vec3 fac=a>.003?cs.rgb/a:vec3(0.); fac=pow(fac,vec3(2.2));
  float edge=smoothstep(.96,.62,mt), pe=smoothstep(.9,.55,mp);
  // wide taps: inner glow that hugs the frontier (Civ / AoE style)
  float inr=0.; vec2 rad=max(vec2(9./cl,9.),fw*7.);
  for(int k=0;k<12;k++){ float an=float(k)*.5236+.2, r=(k%2==0)?1.:.5; vec4 t=prov(floor(st+vec2(cos(an),sin(an))*rad*r)); inr+= (t.b<.3)?.55:(own(texelFetch(tMeta,ivec2(pid(t),0),0))==o0?0.:1.); } inr/=12.;
  // ── terrain
  vec3 day=texture2D(tDay,vUv).rgb; float lum=dot(day,vec3(.3,.55,.15)); vec2 px=vec2(1./2048.,1./1024.);
  float hx=texture2D(tRelief,vUv+vec2(px.x,0.)).r-texture2D(tRelief,vUv-vec2(px.x,0.)).r, hy=texture2D(tRelief,vUv+vec2(0.,px.y)).r-texture2D(tRelief,vUv-vec2(0.,px.y)).r;
  vec3 E=normalize(vec3(n.z,0.,-n.x)), No=cross(n,E); vec3 N=normalize(n-(E*hx/cl+No*hy)*land*2.6);
  day/=1.+max(lum-.3,0.)*2.2; lum/=1.+max(lum-.3,0.)*1.2; vec3 ground=mix(vec3(lum),day,.72)*vec3(1.18,1.02,.80)*1.25+vec3(.012,.009,.004);
  float depth=smoothstep(.0,.12,lum); vec3 sea=mix(vec3(.004,.012,.026),vec3(.012,.05,.082),depth);
  // engraved-chart graticule and coastal wash on the sea
  vec2 gr=abs(fract(vec2(vUv.x*24.,vUv.y*12.)-.5)-.5)/max(fwidth(vec2(vUv.x*24.,vUv.y*12.)),1e-5); float grid=(1.-smoothstep(0.,1.3,min(gr.x+step(cl,.25)*9.,gr.y)));
  sea+=vec3(.36,.25,.10)*grid*.06; float shore=clamp(cv/ws*3.,0.,1.)*(1.-land); sea+=vec3(.05,.13,.15)*shore*.55;
  // ── faction paint
  float sel=uSel>.5?(abs(o0-uSel)<.5?1.:0.):.6, dim=uSel>.5?mix(.38,1.,sel):1., hov=(uHover>.5&&abs(o0-uHover)<.5)?1.:0.;
  float fa=a*uFill*dim*mix(.76,.94,smoothstep(.0,.55,inr)); fa=clamp(fa+hov*.14,0.,.95);
  vec3 paint=mix(vec3(dot(fac,vec3(.3,.55,.15))),fac,1.12)*(.60+.42*sqrt(lum)); vec3 col=mix(ground,paint,fa); col=mix(col,ground*.62+vec3(.01),(1.-smoothstep(0.,.2,a))*.45);
  float L=dot(N,uSun), dif=smoothstep(-.28,.95,L); vec3 lit=mix(vec3(.05,.07,.13),vec3(1.62,1.46,1.22),dif);
  vec3 H=normalize(uSun+V); float sp=pow(max(dot(n,H),0.),260.)*.16, sw=pow(max(dot(n,H),0.),22.)*.030;
  vec3 res=mix(sea*lit*1.5+vec3(1.,.82,.55)*sp*dif+vec3(.35,.75,1.)*sw*dif,col*lit,land);
  // ── borders + conquest flash (HDR, picked up by bloom)
  float pulse=.75+.25*sin(uTime*2.6); vec3 bc=mix(fac*1.7+.05,vec3(1.,.80,.42)*1.5*pulse,uSel>.5?sel*.8:0.);
  float ea=edge*land*max(a,.0)*dim; res=mix(res,bc*(.35+.9*dif),ea*.9); res=mix(res,res*.72,pe*land*(1.-edge)*uProvLines);
  res+=(fac*1.6+vec3(.35,.22,.08))*fl*fl*land*(.25+inr*1.5+edge)*.9;
  // coast line
  float coast=1.-smoothstep(0.,.5,abs(cv/ws-.45)); res+=vec3(.55,.40,.20)*coast*.10*dif;
  // city lights on the dark limb once electricity exists
  float nl=texture2D(tNight,vUv).r; res+=vec3(1.,.70,.32)*pow(max(nl-.12,0.),1.6)*5.*uNight*(1.-smoothstep(-.1,.45,L));
  // Normalized vectors can dot slightly above 1. A negative base to pow
  // produces NaN on WebKit and bloom spreads one bad pixel across the globe.
  float fr=pow(1.-clamp(dot(n,V),0.,1.),3.2); res+=vec3(.16,.36,.72)*fr*(.25+.9*dif);
  gl_FragColor=vec4(res,1.);
}`;

export class Globe {
  constructor(host) {
    this.fixed = usesWebKit(navigator.userAgent);
    const r = this.renderer = new THREE.WebGLRenderer({
      antialias: false, preserveDrawingBuffer: this.fixed, powerPreference: "high-performance"
    });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12; host.appendChild(r.domElement); this.el = r.domElement;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x020308);
    this.camera = new THREE.PerspectiveCamera(38, 1, .01, 200); this.camera.position.copy(ll(40, 22, 4.2));
    const c = this.controls = new OrbitControls(this.camera, this.el); c.enablePan = false; c.enableDamping = true; c.dampingFactor = .055; c.minDistance = 1.16; c.maxDistance = 5.2; c.zoomSpeed = .7; c.autoRotateSpeed = -.35; c.minPolarAngle = .12; c.maxPolarAngle = Math.PI - .12;
    this.shift = 0; this.shiftT = 0; this.shiftY = 0; this.shiftYT = 0; this.lastInput = performance.now(); this.follow = null;
    for (const e of ["pointerdown", "wheel", "touchstart"]) this.el.addEventListener(e, () => { this.lastInput = performance.now(); this.fly = null; this.follow = null; }, { passive: true });
    this.col = new Uint8Array(TW * 4); this.meta = new Uint8Array(TW * 4); this.cur = new Float32Array(TW * 4); this.tgt = new Float32Array(TW * 4); this.flash = new Float32Array(TW); this.owner = new Uint16Array(TW);
    const dt = a => { const t = new THREE.DataTexture(a, TW, 1); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
    this.tCol = dt(this.col); this.tMeta = dt(this.meta); this.anim = 0;
    this.u = { tProv: { value: null }, tCol: { value: this.tCol }, tMeta: { value: this.tMeta }, tDay: { value: null }, tRelief: { value: null }, tNight: { value: null }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uTime: { value: 0 }, uSel: { value: 0 }, uHover: { value: 0 }, uNight: { value: 0 }, uFill: { value: 1 }, uProvLines: { value: 0 } };
    const g = this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128), new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: this.u })); this.scene.add(g);
    this.pixelRatio = { value: Math.min(devicePixelRatio || 1, 2) };
    this.pointScale = { value: new THREE.Vector2(1, 1) };
    this.#sky(); this.#atmosphere();
    this.sunL = new THREE.DirectionalLight(0xffe6bf, 3); this.scene.add(this.sunL, new THREE.HemisphereLight(0x9db8ff, 0x40301c, .9));
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.fixed ? 0 : 4 });
    this.composer = new EffectComposer(r, rt); this.composer.addPass(new RenderPass(this.scene, this.camera)); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .42, .55, .82); this.composer.addPass(this.bloom);
    const output = new OutputPass();
    if (this.fixed) {
      // RenderPass and bloom clear their own offscreen targets. Keep the last
      // screen image intact until OutputPass replaces it in one fullscreen draw.
      r.autoClear = false;
      output.material.depthTest = output.material.depthWrite = false;
      output.needsSwap = false; // screen only, no second HDR target needed
    }
    this.composer.addPass(output);
    this.ray = new THREE.Raycaster(); this.sphere = new THREE.Sphere(new THREE.Vector3(), 1); this.slow = 0;
    if (this.fixed) {
      const { width, height } = fixedBuffer(innerWidth, innerHeight, devicePixelRatio);
      r.setDrawingBufferSize(width, height, 1);
      this.composer.setSize(width, height);
    }
    this.#fit(innerWidth, innerHeight, this.pr);
    addEventListener("resize", () => { this.resizePending = true; });
  }
  get pr() { return this.pixelRatio.value; }
  async load(onProg = () => {}) {
    let n = 0; const img = src => new Promise((res, rej) => { const i = new Image(); i.src = src; i.decode().then(() => { onProg(++n / 4); res(i); }, () => rej(new Error("Could not load " + src))); }); // decode() decodes off the main thread, so the first upload does not
    const [p, d, h, l] = await Promise.all(["assets/provinces.png", "assets/earth-day.jpg", "assets/earth-relief.jpg", "assets/earth-night.jpg"].map(img));
    const tex = (i, srgb, near) => { const t = new THREE.Texture(i); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; if (near) { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; } else t.anisotropy = 8; t.needsUpdate = true; return t; };
    this.u.tProv.value = tex(p, false, true); this.u.tDay.value = tex(d, true); this.u.tRelief.value = tex(h, false); this.u.tNight.value = tex(l, false);
    // upload one texture per task before the first frame, so boot is several short tasks instead of one long one
    const tick = () => new Promise(r => setTimeout(r)); for (const t of [this.u.tProv.value, this.u.tDay.value, this.u.tRelief.value, this.u.tNight.value]) { this.renderer.initTexture(t); await tick(); }
    const c = document.createElement("canvas"); c.width = 2048; c.height = 1024; const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingEnabled = false; x.drawImage(p, 0, 0, 2048, 1024); const q = x.getImageData(0, 0, 2048, 1024).data;
    this.pmap = new Uint16Array(2048 * 1024); for (let i = 0; i < this.pmap.length; i++) this.pmap[i] = q[i * 4 + 2] > 90 ? q[i * 4] + q[i * 4 + 1] * 256 : 0; c.width = 1;
  }
  #sky() {
    const N = 7500, p = new Float32Array(N * 3), c = new Float32Array(N * 3), s = new Float32Array(N), v = new THREE.Vector3(), ax = new THREE.Vector3(.4, .8, .35).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax), G = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
    for (let i = 0; i < N; i++) { if (i % 5 < 3) { const a = Math.random() * 6.2832; v.set(Math.cos(a), G() * .22, Math.sin(a)).normalize().applyQuaternion(q); } else v.randomDirection(); v.multiplyScalar(60).toArray(p, i * 3); const w = Math.random(), b = .25 + Math.pow(Math.random(), 5) * 1.6; c.set(w < .2 ? [b, b * .8, b * .58] : w < .5 ? [b * .72, b * .84, b] : [b, b * .97, b * .92], i * 3); s[i] = 1 + Math.pow(Math.random(), 9) * 3.2; }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.setAttribute("s", new THREE.BufferAttribute(s, 1));
    this.starU = { uTime: this.u.uTime, uPR: this.pixelRatio, pointScale: this.pointScale };
    this.scene.add(this.stars = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.starU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute float s; attribute vec3 color; varying vec3 c; uniform float uTime,uPR; void main(){ c=color*(.8+.2*sin(uTime*(1.+fract(s*91.))+s*400.)); gl_PointSize=s*1.5*uPR; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, fragmentShader: `varying vec3 c; uniform vec2 pointScale; void main(){ float d=length((gl_PointCoord-.5)*pointScale); gl_FragColor=vec4(c,smoothstep(.5,.05,d)); }` })));
    // milky-way haze
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(80, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ax: { value: ax } }, vertexShader: `varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, fragmentShader: `varying vec3 d; uniform vec3 ax; float h(vec3 p){ return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5); } float ns(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); } void main(){ vec3 n=normalize(d); float a=dot(n,ax)*4.2; float b=exp(-a*a); float q=ns(n*4.)*.5+ns(n*9.)*.3+ns(n*21.)*.2; gl_FragColor=vec4((mix(vec3(.010,.014,.032),vec3(.060,.040,.030),q)*b*q*1.6+vec3(.0025,.003,.008)),1.); }` })));
  }
  #atmosphere() {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uSun: this.u.uSun }, vertexShader: `varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 p; uniform vec3 uSun; void main(){ vec3 V=normalize(p-cameraPosition); float b=length(cross(cameraPosition,V)); float h=clamp((b-1.)/.19,0.,1.); vec3 q=normalize(cameraPosition+V*dot(-cameraPosition,V)); float s=smoothstep(-.5,.9,dot(q,uSun)); float g=pow(1.-h,4.5); vec3 c=mix(vec3(.10,.24,.62),vec3(.42,.66,1.),pow(1.-h,8.)); c=mix(c,vec3(1.,.62,.30),smoothstep(.35,-.25,dot(q,uSun))*.35); gl_FragColor=vec4(c*g*(.12+1.05*s),1.); }` });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.2, 96, 64), m));
  }
  #fit(w, h, pr) {
    if (this.fixed) {
      if (!w || !h || (this.w === w && this.h === h)) return;
      // CSS fills the stage. Project in CSS pixels, compensating for unequal
      // scaling of square WebGL point sprites when the aspect ratio changes.
      const x = this.el.width / w, y = this.el.height / h;
      this.pixelRatio.value = Math.max(x, y);
      this.pointScale.value.set(this.pr / x, this.pr / y);
    } else {
      const plan = fitPlan(this, w, h, pr);
      if (!plan) return;
      this.pixelRatio.value = pr;
      this.renderer.setDrawingBufferSize(w, h, pr);
      this.composer.setSize(this.el.width, this.el.height);
      if (!plan.sized) return;
    }
    this.w = w; this.h = h;
    this.camera.fov = w < h ? 56 : 38;
    this.#view();
  }
  #view() { this.camera.setViewOffset(this.w, this.h, this.shift, this.shiftY, this.w, this.h); this.camera.updateProjectionMatrix(); }
  /** ownership array (1-based), colors: idx -> [r,g,b]; animate = wash in colours with a conquest flash */
  setOwners(own, colors, animate = true) {
    let ch = 0; for (let p = 1; p < own.length; p++) { const o = own[p]; if (o === this.owner[p] && !this.force) continue; ch++; this.owner[p] = o; const c = o ? colors[o] : null, i = p * 4; if (c) { this.tgt[i] = c[0]; this.tgt[i + 1] = c[1]; this.tgt[i + 2] = c[2]; if (this.cur[i + 3] < 8) { this.cur[i] = c[0]; this.cur[i + 1] = c[1]; this.cur[i + 2] = c[2]; } } this.tgt[i + 3] = c ? c[3] ?? 255 : 0; if (animate && c) this.flash[p] = 1; this.meta[i] = o & 255; this.meta[i + 1] = o >> 8; if (!animate) for (let k = 0; k < 4; k++) this.cur[i + k] = this.tgt[i + k]; }
    this.force = false; if (ch) { this.anim = 1.6; this.tMeta.needsUpdate = true; if (!animate) this.flash.fill(0); } return ch;
  }
  #animate(dt) { if (this.anim <= 0) return; this.anim -= dt; const k = this.anim <= 0 ? 1 : 1 - Math.exp(-dt * 7); for (let i = 0; i < this.cur.length; i++) { this.cur[i] += (this.tgt[i] - this.cur[i]) * k; this.col[i] = this.cur[i] + .5; } for (let p = 1; p < TW; p++) { if (this.flash[p] > 0) this.flash[p] = Math.max(0, this.flash[p] - dt * .9); this.meta[p * 4 + 3] = this.flash[p] * 255; } this.tCol.needsUpdate = this.tMeta.needsUpdate = true; }
  flyTo(lon, lat, dist = this.camera.position.length(), dur = 1.8) { const a = this.camera.position.clone(), d0 = a.length(); a.normalize(); const b = ll(lon, Math.max(-78, Math.min(78, lat))); const an = a.angleTo(b); this.fly = { a, b, d0, d1: dist, t: 0, dur: Math.max(.5, dur * (.6 + an * .5)), hop: Math.min(.7, an * .4) }; this.follow = null; this.controls.autoRotate = false; }
  #move(dt) {
    const f = this.fly, P = this.camera.position;
    if (f) { f.t = Math.min(1, f.t + dt / f.dur); const e = ease(f.t), v = slerp(f.a, f.b, e); P.copy(v.multiplyScalar(f.d0 + (f.d1 - f.d0) * e + Math.sin(e * Math.PI) * f.hop)); this.camera.up.set(0, 1, 0); if (f.t >= 1) this.fly = null; this.controls.target.set(0, 0, 0); this.camera.lookAt(0, 0, 0); }
    else if (this.follow) { const d = P.length(), a = P.clone().normalize(), an = a.angleTo(this.follow); if (an < .02) this.follow = null; else P.copy(slerp(a, this.follow, Math.min(1, dt * Math.min(.9, .25 / an + .18)))).multiplyScalar(d); }
    const d = P.length(); this.controls.rotateSpeed = Math.max(.06, Math.min(.75, (d - 1) * .42)); this.controls.update(dt);
  }
  hit(x, y) { const q = new THREE.Vector2(x / this.w * 2 - 1, -(y / this.h) * 2 + 1); this.ray.setFromCamera(q, this.camera); const p = this.ray.ray.intersectSphere(this.sphere, new THREE.Vector3()); return p ? toLL(p) : null; }
  provAt(lon, lat) { if (!this.pmap) return 0; const x = Math.floor((lon + 180) / 360 * 2048), y = Math.floor((90 - lat) / 180 * 1024); for (let r = 0; r < 4; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const yy = y + j; if (yy < 0 || yy > 1023) continue; const v = this.pmap[yy * 2048 + ((x + i + 2048) % 2048)]; if (v) return v; } return 0; }
  /** screen position of a surface point, or null when behind the horizon */
  project(v) { const d = this.camera.position.length(); if (v.clone().normalize().dot(this.camera.position) / d < 1 / d + .02) return null; const p = v.clone().project(this.camera); return [(p.x + 1) / 2 * this.w, (1 - p.y) / 2 * this.h]; }
  render(dt) {
    // A canvas resize clears the frame. Consume both changes here, before drawing.
    const pr = this.fixed ? this.pr : adaptRatio(this, dt);
    if (this.resizePending || pr !== this.pr) {
      this.resizePending = false;
      this.#fit(innerWidth, innerHeight, pr);
    }
    this.u.uTime.value += dt; this.#animate(dt); this.#move(dt);
    const k = 1 - Math.exp(-dt * 5); if (Math.abs(this.shiftT - this.shift) > .3 || Math.abs(this.shiftYT - this.shiftY) > .3) { this.shift += (this.shiftT - this.shift) * k; this.shiftY += (this.shiftYT - this.shiftY) * k; this.#view(); }
    const e = this.camera.matrixWorld.elements, f = this.camera.position.clone().normalize(); this.u.uSun.value.copy(f).multiplyScalar(.78).add(new THREE.Vector3(e[0], e[1], e[2]).multiplyScalar(-.62)).add(new THREE.Vector3(e[4], e[5], e[6]).multiplyScalar(.42)).normalize(); this.sunL.position.copy(this.u.uSun.value).multiplyScalar(5);
    this.composer.render(dt);
  }
}
export function slerp(a, b, t) { const w = a.angleTo(b); if (w < 1e-4) return b.clone(); const s = Math.sin(w); if (s < 1e-4) return a.clone().lerp(b, t).normalize(); return a.clone().multiplyScalar(Math.sin((1 - t) * w) / s).add(b.clone().multiplyScalar(Math.sin(t * w) / s)); }
