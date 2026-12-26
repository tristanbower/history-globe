// Soundtrack: generative ambient score + event/UI sound effects, synthesized live with WebAudio.
// No samples, no dependencies. No AudioContext exists until enable() is called from a user gesture.
//
//   const s = new Soundtrack();  await s.enable();  s.setYear(-490);  s.setPlaying(true);
//   s.event("battle", 3);  s.ui("click");  s.disable();

// ───────── small helpers
const mtof = m => 440 * 2 ** ((m - 69) / 12);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const chance = p => Math.random() < p;
const smooth = (x, a, b) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const wallMs = () => performance.now();

// ───────── era palettes (moods, not cultures). Everything is rooted on D so palettes crossfade in tune.
const ROOT = 50;                                        // D3
const BOUNDS = [[-800, 250], [500, 120], [1420, 60], [1770, 35], [1945, 15]];   // [year, half width of the crossfade]

// chords: scale degrees of root/third/fifth/colour. perc: [step, instrument, velocity, probability]
const ERAS = [
  { name: "deep antiquity", scale: [0, 1, 4, 5, 7, 8, 10], bpm: 54, steps: 16, trim: 1, drone: 1, overtone: 1,
    chords: [[0, 4], [0, 4, 7], [0, 3, 4], [3, 5, 7], [6, 8, 10], [1, 3, 5]], home: 0.5, chordBars: [3, 4],
    lead: { inst: "flute", lo: 5, hi: 13, rhythm: [2, 3, 4, 4, 6, 8], notes: [3, 6], rest: [1, 3], gain: 0.094 },
    arp: null,
    perc: [[0, "frame", 1, 1], [6, "frame", 0.5, 0.75], [10, "tek", 0.45, 0.6], [12, "frame", 0.65, 0.5], [14, "tek", 0.3, 0.45], [3, "tek", 0.2, 0.2]] },
  { name: "classical", scale: [0, 2, 3, 5, 7, 9, 10], bpm: 63, steps: 16, trim: 1, drone: 0.6, overtone: 0.35,
    chords: [[0, 2, 4], [3, 5, 7], [6, 8, 10], [2, 4, 6], [0, 4, 8], [4, 6, 8]], home: 0.35, chordBars: [2, 3],
    lead: { inst: "lyre", lo: 5, hi: 14, rhythm: [2, 2, 2, 4, 4, 6], notes: [4, 8], rest: [1, 2], gain: 0.213 },
    arp: { inst: "lyre", every: 2, prob: 0.5, gain: 0.085, oct: 0 },
    perc: [[0, "frame", 0.6, 0.9], [8, "tek", 0.35, 0.8], [11, "tek", 0.18, 0.35], [14, "frame", 0.3, 0.4], [4, "shaker", 0.4, 0.5], [12, "shaker", 0.45, 0.5]] },
  { name: "medieval", scale: [0, 2, 3, 5, 7, 8, 10], bpm: 58, steps: 12, trim: 1, drone: 0.7, overtone: 0.2,
    chords: [[0, 4, 7], [6, 8, 10], [5, 7, 9], [2, 4, 6], [3, 5, 7], [0, 2, 4]], home: 0.35, chordBars: [3, 4],
    lead: { inst: "bell", lo: 7, hi: 13, rhythm: [4, 6, 6, 8, 12], notes: [2, 5], rest: [1, 3], gain: 0.062 },
    arp: null,
    perc: [[0, "tom", 0.6, 0.9], [6, "tom", 0.35, 0.6], [8, "tek", 0.2, 0.4], [10, "tek", 0.25, 0.5]] },
  { name: "age of sail", scale: [0, 2, 4, 5, 7, 9, 11], bpm: 66, steps: 12, trim: 1, drone: 0.4, overtone: 0,
    chords: [[0, 2, 4], [5, 7, 9], [3, 5, 7], [4, 6, 8], [1, 3, 5], [3, 5, 7, 9], [2, 4, 6]], home: 0.28, chordBars: [2, 3],
    lead: { inst: "viol", lo: 4, hi: 12, rhythm: [2, 4, 4, 6, 6, 8], notes: [3, 7], rest: [1, 3], gain: 0.056 },
    arp: { inst: "harp", every: 2, prob: 0.62, gain: 0.085, oct: 0 },
    perc: [[0, "tom", 0.7, 0.95], [4, "shaker", 0.35, 0.5], [6, "tom", 0.35, 0.65], [10, "shaker", 0.5, 0.6], [11, "tom", 0.2, 0.25]] },
  { name: "industrial", scale: [0, 2, 3, 5, 7, 8, 10], bpm: 76, steps: 16, trim: 1, drone: 0.55, overtone: 0,
    chords: [[0, 2, 4], [5, 7, 9], [3, 5, 7], [6, 8, 10], [0, 4, 8], [5, 7, 9, 11]], home: 0.3, chordBars: [3, 4],
    lead: { inst: "felt", lo: 4, hi: 12, rhythm: [4, 4, 6, 8, 8], notes: [2, 5], rest: [1, 3], gain: 0.112 },
    arp: { inst: "pulse", every: 2, prob: 0.93, gain: 0.13, oct: -1, bass: true },
    perc: [[0, "kick", 0.8, 1], [8, "kick", 0.5, 0.85], [4, "anvil", 0.35, 0.45], [12, "anvil", 0.45, 0.6], [6, "shaker", 0.3, 0.5], [14, "shaker", 0.4, 0.6], [15, "tek", 0.15, 0.25]] },
  { name: "modern", scale: [0, 2, 4, 6, 7, 9, 11], bpm: 70, steps: 16, trim: 1, drone: 0.28, overtone: 0,
    chords: [[0, 2, 4, 8], [5, 7, 9, 11], [1, 3, 5], [4, 6, 8, 12], [2, 4, 6], [0, 4, 6]], home: 0.28, chordBars: [3, 4],
    lead: { inst: "glass", lo: 5, hi: 13, rhythm: [3, 3, 4, 6, 8], notes: [3, 6], rest: [1, 3], gain: 0.062 },
    arp: { inst: "drop", every: 2, prob: 0.4, gain: 0.032, oct: 1 },
    perc: [[0, "kick", 0.7, 1], [3, "kick", 0.25, 0.4], [10, "kick", 0.4, 0.6], [4, "shaker", 0.4, 0.7], [12, "shaker", 0.5, 0.8], [7, "shaker", 0.2, 0.5], [14, "tek", 0.12, 0.35]] },
];

// Pad layers per era. f: "lp" = lowpass at cut, "ah" = vowel formants.
const PADS = [
  { gain: 0.052, atk: 1.5, rel: 1.4, vib: 3, layers: [{ wave: "breath", det: 5, f: "lp", cut: 620 }] },
  { gain: 0.060, atk: 1.2, rel: 1.2, vib: 3, layers: [{ wave: "reed", det: 5, f: "lp", cut: 900 }] },
  { gain: 0.050, atk: 1.2, rel: 1.4, vib: 4, layers: [{ wave: "organ", det: 3, f: "lp", cut: 1500 }, { wave: "string", det: 9, f: "ah", g: 1.3 }] },
  { gain: 0.068, atk: 1.0, rel: 1.1, vib: 6, layers: [{ wave: "string", det: 8, f: "lp", cut: 1250 }] },
  { gain: 0.066, atk: 1.2, rel: 1.2, vib: 4, layers: [{ wave: "string", det: 7, f: "lp", cut: 620 }] },
  { gain: 0.050, atk: 1.7, rel: 1.6, vib: 3, air: 0.010, layers: [{ wave: "air", det: 11, f: "lp", cut: 1700 }] },
];

// Harmonic amplitudes for PeriodicWaves
const WAVES = {
  breath: [1, 0.22, 0.12, 0.04, 0.02],
  reed: [1, 0.12, 0.42, 0.08, 0.2, 0.04, 0.09],
  organ: [1, 0.7, 0.3, 0.45, 0.06, 0.12, 0.02, 0.2],
  string: Array.from({ length: 24 }, (_, i) => 1 / (i + 1) ** 1.05),
  air: [1, 0.5, 0.16, 0.22, 0.05, 0.08, 0.02, 0.06],
  brass: [0.8, 1, 0.9, 0.7, 0.5, 0.36, 0.25, 0.17, 0.11, 0.07, 0.04],
};

// ───────── generated buffers
function makeNoise(ctx, seconds) {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
// Stone-hall impulse: short predelay, a few early reflections, diffuse tail that darkens as it decays.
function makeImpulse(ctx, seconds) {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds), b = ctx.createBuffer(2, n, sr), pre = Math.floor(sr * 0.022);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0;
    for (let i = pre; i < n; i++) {
      const x = (i - pre) / (n - pre), k = 0.5 * (1 - x) ** 2 + 0.035;
      lp += k * (Math.random() * 2 - 1 - lp);
      d[i] = lp * Math.exp(-6.2 * x) * (1 - x) * Math.min(1, (i - pre) / (sr * 0.03)) / Math.sqrt(k);
    }
    for (let r = 0; r < 7; r++) d[pre + Math.floor(sr * rnd(0.004, 0.075))] += rnd(0.25, 0.6) * (chance(0.5) ? 1 : -1);
  }
  return b;
}
// Karplus-Strong string rendered offline: a live DelayNode loop cannot tune above ~340 Hz.
function makePluck(ctx, freq, bright, seconds) {
  const sr = ctx.sampleRate, period = Math.max(8, Math.round(sr / freq - 0.5)), n = Math.floor(sr * seconds);
  const b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0), line = new Float32Array(period);
  let lp = 0, mean = 0;
  for (let i = 0; i < period; i++) { lp += bright * (Math.random() * 2 - 1 - lp); line[i] = lp; mean += lp / period; }
  let peak = 1e-6; for (let i = 0; i < period; i++) { line[i] -= mean; peak = Math.max(peak, Math.abs(line[i])); }
  const loss = 0.001 ** (1 / (freq * seconds * 0.95)), fade = Math.floor(sr * 0.08);
  for (let i = 0, p = 0; i < n; i++) {
    const q = p + 1 === period ? 0 : p + 1, y = line[p];
    d[i] = y / peak * Math.min(1, (n - i) / fade);
    line[p] = loss * 0.5 * (y + line[q]); p = q;
  }
  return { buffer: b, freq: sr / (period + 0.5) };
}

// ───────── Voice: a disposable group of nodes that disconnects itself when its last source ends
class Voice {
  constructor(eng, bus, { gain = 1, pan = 0, rev = 0.3, echo = 0 } = {}) {
    this.eng = eng; this.ctx = eng.ctx; this.nodes = []; this.srcs = []; this.left = 0;
    this.out = this.gain(gain);
    let tail = this.out;
    if (pan) { tail = this.add(this.ctx.createStereoPanner()); tail.pan.value = clamp(pan, -1, 1); this.out.connect(tail); }
    tail.connect(bus.dry);
    if (rev) tail.connect(this.gain(rev)).connect(bus.wet);
    if (echo) tail.connect(this.gain(echo)).connect(bus.echo);
    eng.voices.add(this);
  }
  add(n) { this.nodes.push(n); return n; }
  gain(v = 0) { const g = this.add(this.ctx.createGain()); g.gain.value = v; return g; }
  filter(type, f, q = 0.7) {
    const n = this.add(this.ctx.createBiquadFilter());
    n.type = type; n.frequency.value = clamp(f, 10, this.ctx.sampleRate * 0.45); n.Q.value = q; return n;
  }
  // percussive envelope: linear attack, exponential decay with time constant tau
  env(t, peak, a, tau, dest = this.out) {
    const g = this.gain(0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(0, t + a, tau); g.connect(dest); return g;
  }
  // sustained envelope: soft attack, hold for dur, soft release
  swell(t, peak, a, dur, r, dest = this.out) {
    const g = this.gain(0); g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(peak, t, a / 3);
    g.gain.setTargetAtTime(0, t + dur, r / 4); g.connect(dest); return g;
  }
  src(n, t, end, dest) {
    this.add(n); this.srcs.push(n); this.left++;
    n.onended = () => { n.onended = null; if (--this.left <= 0) this.dispose(); };
    if (dest) n.connect(dest);
    if (n.buffer && n.loop) n.start(t, rnd(n.buffer.duration * 0.9)); else n.start(t);
    if (end !== undefined) n.stop(end);
    return n;
  }
  osc(wave, f, t, end, dest, det = 0) {
    const o = this.ctx.createOscillator();
    if (WAVES[wave]) o.setPeriodicWave(this.eng.waves[wave]); else o.type = wave;
    o.frequency.value = f; o.detune.value = det; return this.src(o, t, end, dest);
  }
  noise(t, end, dest) { const s = this.ctx.createBufferSource(); s.buffer = this.eng.noiseBuf; s.loop = true; return this.src(s, t, end, dest); }
  dispose() { for (const n of this.nodes) n.disconnect(); this.nodes.length = this.srcs.length = 0; this.eng.voices.delete(this); }
}

// ───────── pitched instruments: (engine, bus, midi, t, seconds, gain, pan)
const INST = {
  flute(e, bus, m, t, dur, g, pan) {                    // breathy FM bone flute
    const v = new Voice(e, bus, { gain: g, pan, rev: 0.75 }), f = mtof(m), end = t + dur + 0.9;
    const a = v.swell(t, 1, 0.16, dur, 0.5), c = v.osc("sine", f, t, end, a);
    c.frequency.setValueAtTime(f * 0.965, t); c.frequency.setTargetAtTime(f, t, 0.05);
    const idx = v.gain(f * 0.35); idx.gain.setValueAtTime(f * 0.9, t); idx.gain.setTargetAtTime(f * 0.28, t, 0.09);
    v.osc("sine", f, t, end, idx); idx.connect(c.frequency);
    const vib = v.gain(0); vib.gain.setValueAtTime(0, t); vib.gain.setTargetAtTime(13, t + 0.35, 0.4);
    v.osc("sine", rnd(4.4, 5.2), t, end, vib); vib.connect(c.detune);
    const bp = v.filter("bandpass", f * 2, 2.5); v.noise(t, end, bp); bp.connect(v.swell(t, 0.16, 0.05, dur, 0.3));
  },
  pluck(e, bus, m, t, g, pan, bright, secs, cut, rev) {
    const p = e.pluckBuf(m, bright, secs), v = new Voice(e, bus, { gain: g, pan, rev });
    const s = v.ctx.createBufferSource(); s.buffer = p.buffer; s.playbackRate.value = mtof(m) / p.freq * 2 ** (rnd(-3, 3) / 1200);
    const lp = v.filter("lowpass", cut, 0.4); lp.connect(v.out); v.src(s, t, undefined, lp);
  },
  lyre(e, bus, m, t, dur, g, pan) { INST.pluck(e, bus, m, t, g, pan, 0.55, 2.6, 2600, 0.45); },
  harp(e, bus, m, t, dur, g, pan) { INST.pluck(e, bus, m, t, g, pan, 0.3, 3.2, 2000, 0.6); },
  bell(e, bus, m, t, dur, g, pan, long = 1) {           // cast bell: inharmonic partials with their own decays
    const v = new Voice(e, bus, { gain: g, pan, rev: 0.8 }), f = mtof(m);
    for (const [r, a, d] of [[0.5, 0.5, 1.5], [1, 1, 1.1], [1.19, 0.4, 0.8], [1.5, 0.25, 0.6], [2, 0.5, 0.5], [2.52, 0.14, 0.3], [3.01, 0.1, 0.2]])
      if (f * r < 6000) v.osc("sine", f * r, t, t + d * long * 6 + 0.1, v.env(t, a, 0.004, d * long), rnd(-3, 3));
  },
  viol(e, bus, m, t, dur, g, pan) {                     // bowed string
    const v = new Voice(e, bus, { gain: g, pan, rev: 0.65 }), f = mtof(m), end = t + dur + 0.9;
    const lp = v.filter("lowpass", 900, 0.6); lp.frequency.setValueAtTime(700, t); lp.frequency.setTargetAtTime(1900, t, 0.3);
    lp.connect(v.swell(t, 1, 0.28, dur, 0.5));
    const vib = v.gain(0); vib.gain.setValueAtTime(0, t); vib.gain.setTargetAtTime(10, t + 0.3, 0.35);
    v.osc("sine", rnd(4.8, 5.6), t, end, vib);
    for (const d of [-4, 4]) vib.connect(v.osc("string", f, t, end, lp, d).detune);
  },
  felt(e, bus, m, t, dur, g, pan) {                     // muted felt hammer
    const v = new Voice(e, bus, { gain: g, pan, rev: 0.6 }), f = mtof(m), end = t + 5;
    v.osc("sine", f, t, end, v.env(t, 1, 0.008, 0.8)); v.osc("sine", f * 2.002, t, end, v.env(t, 0.32, 0.006, 0.4));
    v.osc("sine", f * 3.006, t, t + 1.2, v.env(t, 0.1, 0.004, 0.16));
    const lp = v.filter("lowpass", 700); v.noise(t, t + 0.2, lp); lp.connect(v.env(t, 0.18, 0.003, 0.02));
  },
  glass(e, bus, m, t, dur, g, pan) {                    // soft FM glass
    const v = new Voice(e, bus, { gain: g, pan, rev: 0.7, echo: 0.4 }), f = mtof(m), end = t + 5.5;
    const c = v.osc("sine", f, t, end, v.env(t, 1, 0.03, 0.85)), idx = v.gain(0);
    idx.gain.setValueAtTime(f * 1.1, t); idx.gain.setTargetAtTime(f * 0.08, t, 0.22);
    v.osc("sine", f * 2, t, end, idx, 4); idx.connect(c.frequency);
  },
  drop(e, bus, m, t, dur, g, pan) {
    const v = new Voice(e, bus, { gain: g, pan, rev: 0.5, echo: 0.5 });
    v.osc("triangle", mtof(m), t, t + 1.4, v.env(t, 1, 0.008, 0.2));
  },
  pulse(e, bus, m, t, dur, g, pan) {                    // low engine-like ostinato
    const v = new Voice(e, bus, { gain: g, rev: 0.15 }), lp = v.filter("lowpass", 300, 1.5);
    lp.frequency.setValueAtTime(620, t); lp.frequency.setTargetAtTime(190, t, 0.09); lp.connect(v.env(t, 1, 0.012, 0.13));
    v.osc("string", mtof(m), t, t + 0.95, lp, -4); v.osc("string", mtof(m), t, t + 0.95, lp, 4);
  },
  brass(e, bus, m, t, dur, g, pan, { atk = 0.5, cut = 1300, bend = 0 } = {}) {
    const v = new Voice(e, bus, { gain: g, pan, rev: 0.7 }), f = mtof(m), end = t + dur + 1.6, lp = v.filter("lowpass", 250, 0.6);
    lp.frequency.setValueAtTime(220, t); lp.frequency.setTargetAtTime(cut, t, atk * 0.6); lp.frequency.setTargetAtTime(240, t + dur * 0.75, 0.4);
    lp.connect(v.swell(t, 1, atk, dur, 1));
    for (const d of [-6, 5]) {
      const o = v.osc("brass", f, t, end, lp, d);
      if (bend) { o.detune.setValueAtTime(d, t + dur * 0.35); o.detune.linearRampToValueAtTime(d + bend * 100, t + dur + 0.6); }
    }
  },
};

// ───────── unpitched instruments: (engine, bus, t, gain, pan)
const thump = (v, t, f0, f1, g, tau) => {
  const o = v.osc("sine", f0, t, t + tau * 6 + 0.05, v.env(t, g, 0.004, tau));
  o.frequency.setValueAtTime(f0, t); o.frequency.setTargetAtTime(f1, t, 0.035);
};
const burst = (v, t, type, f, q, g, a, tau) => { const n = v.filter(type, f, q); v.noise(t, t + a + tau * 6 + 0.02, n); n.connect(v.env(t, g, a, tau)); return n; };
const PERC = {
  frame(e, bus, t, g, pan) { const v = new Voice(e, bus, { gain: g * 0.34, pan, rev: 0.4 }); thump(v, t, 128, 82, 1, 0.17); burst(v, t, "bandpass", 420, 0.8, 0.5, 0.002, 0.03); },
  tek(e, bus, t, g, pan) { const v = new Voice(e, bus, { gain: g * 0.3, pan, rev: 0.45 }); burst(v, t, "bandpass", rnd(1300, 1700), 1.6, 0.8, 0.001, 0.02); v.osc("triangle", 330, t, t + 0.3, v.env(t, 0.35, 0.002, 0.035)); },
  tom(e, bus, t, g, pan) { const v = new Voice(e, bus, { gain: g * 0.36, pan, rev: 0.55 }); thump(v, t, 105, 68, 1, 0.22); burst(v, t, "lowpass", 380, 0.7, 0.35, 0.003, 0.04); },
  kick(e, bus, t, g, pan) { const v = new Voice(e, bus, { gain: g * 0.36, rev: 0.2 }); thump(v, t, 98, 52, 1, 0.15); burst(v, t, "lowpass", 300, 0.7, 0.3, 0.004, 0.025); },
  shaker(e, bus, t, g, pan) { const v = new Voice(e, bus, { gain: g * 0.06, pan, rev: 0.3 }); burst(v, t, "bandpass", 5200, 0.9, 1, 0.03, 0.035); },
  anvil(e, bus, t, g, pan) { const v = new Voice(e, bus, { gain: g * 0.05, pan, rev: 0.8 }); for (const f of [612, 987, 1523, 2210]) v.osc("sine", f * rnd(0.995, 1.005), t, t + 1.2, v.env(t, 1, 0.002, 220 / f * 0.5)); },
};

// ───────── event sounds: (engine, time, importance 1-3, gain). Pitched ones follow the current scale.
const IMP_GAIN = [0, 0.3, 0.62, 1], IMP_LEN = [0, 0.55, 0.8, 1.25];
const SFX = {
  battle(e, t, i, g) {
    const L = IMP_LEN[i], v = new Voice(e, e.sfx, { gain: g * 0.5, rev: 0.6 });
    for (let k = 0; k < i; k++) { const at = t + k * 0.24; thump(v, at, 92, 46, k ? 0.55 : 1, 0.2 * L); burst(v, at, "lowpass", 320, 0.7, 0.4, 0.003, 0.05); }
    const m = new Voice(e, e.sfx, { gain: g * 0.034, pan: rnd(-0.4, 0.4), rev: 1 }), n = t + (i > 1 ? 0.24 : 0.03);
    for (const f of [743, 1187, 1741, 2513, 3329]) m.osc("sine", f * rnd(0.98, 1.02), n, n + 2.6 * L, m.env(n, 1, 0.002, L * 260 / f));
    burst(m, n, "bandpass", 2800, 1.2, 1.6, 0.001, 0.028);
  },
  founding(e, t, i, g) {
    const L = 1.7 * IMP_LEN[i], notes = [0, 4, 7].slice(0, i === 1 ? 2 : 3);
    notes.forEach((d, k) => INST.brass(e, e.sfx, e.deg(d), t + k * 0.16, L, g * 0.085, (k - 1) * 0.35, { atk: 0.45, cut: 1250 }));
    if (i === 3) INST.brass(e, e.sfx, ROOT - 12, t, L + 0.4, g * 0.1, 0, { atk: 0.6, cut: 700 });
  },
  fall(e, t, i, g) {
    const L = 2.1 * IMP_LEN[i];
    INST.brass(e, e.sfx, ROOT - 5, t, L, g * 0.13, -0.2, { atk: 0.25, cut: 620, bend: -5 });
    if (i > 1) INST.brass(e, e.sfx, ROOT + 3, t + 0.1, L, g * 0.07, 0.25, { atk: 0.3, cut: 700, bend: -5 });
    rumble(e, t + 0.2, L, g * 0.4, 120);
  },
  invention(e, t, i, g) {
    [7, 9, 11, 14, 16, 18].slice(0, 2 + i).forEach((d, k) => INST.glass(e, e.sfx, e.deg(d), t + k * 0.075, 0.4, g * 0.11 * 0.9 ** k, rnd(-0.6, 0.6)));
  },
  religion(e, t, i, g) {
    INST.bell(e, e.sfx, ROOT - (i === 3 ? 12 : 0), t, 1, g * 0.12, 0, i === 3 ? 1.5 : 0.8);
    if (i > 1) {
      const L = 2.4 * IMP_LEN[i], v = new Voice(e, e.sfx, { gain: g * 0.05, rev: 0.9 }), ah = formants(v, v.swell(t + 0.1, 1, 0.9, L, 1.6));
      for (const d of [0, 4, 7]) for (const c of [-8, 7]) v.osc("string", mtof(e.deg(d)), t + 0.1, t + L + 2.3, ah, c);
    }
  },
  disaster(e, t, i, g) {
    const L = 2 * IMP_LEN[i]; rumble(e, t, L, g * 0.75, 150);
    const v = new Voice(e, e.sfx, { gain: g * 0.4, rev: 0.3 }); thump(v, t + 0.05, 72, 36, 1, 0.35 * L);
  },
  discovery(e, t, i, g) {
    const n = [0, 6, 9, 13][i], gap = 0.055 + 0.01 * i;
    for (let k = 0; k < n; k++) INST.harp(e, e.sfx, e.deg(k + 2), t + k * gap, 1, g * (0.14 + 0.14 * k / n), -0.5 + k / n);
  },
  culture(e, t, i, g) {
    [0, 4, 7, 9, 11].slice(0, 2 + i).forEach((d, k) => INST.lyre(e, e.sfx, e.deg(d), t + k * 0.045, 1, g * 0.3, -0.3 + k * 0.15));
  },
  trade(e, t, i, g) {
    let at = t;
    for (let k = 0; k < 2 + i * 2; k++) {
      const v = new Voice(e, e.sfx, { gain: g * rnd(0.06, 0.1), pan: rnd(-0.5, 0.5), rev: 0.35 }), f = rnd(1900, 2900);
      for (const [r, a] of [[1, 1], [1.52, 0.55], [2.13, 0.25]]) v.osc("sine", f * r, at, at + 0.7, v.env(at, a, 0.001, 0.09 / r));
      at += rnd(0.04, 0.11);
    }
  },
  politics(e, t, i, g) {
    const v = new Voice(e, e.sfx, { gain: g * 0.42, rev: 0.35 }), at = t + 0.13;
    const p = burst(v, t, "bandpass", 1500, 0.8, 0.12, 0.07, 0.03);
    p.frequency.setValueAtTime(1100, t); p.frequency.linearRampToValueAtTime(2300, t + 0.13);
    thump(v, at, 150, 74, 1, 0.07 + 0.02 * i); burst(v, at, "lowpass", 900, 0.7, 0.4, 0.001, 0.018);
    if (i === 3) thump(v, at + 0.28, 120, 62, 0.8, 0.14);
  },
};
function rumble(e, t, dur, g, cut) {
  const v = new Voice(e, e.sfx, { gain: g, rev: 0.25 }), lp = v.filter("lowpass", cut, 0.8);
  lp.frequency.setValueAtTime(cut, t); lp.frequency.setTargetAtTime(cut * 0.45, t + dur * 0.4, dur * 0.4);
  v.noise(t, t + dur + 1.9, lp); lp.connect(v.swell(t, 1.4, 0.3, dur, 1.7));
}
function formants(v, dest) {
  const g = v.gain(1);
  for (const [f, q, a] of [[620, 5, 1], [1050, 7, 0.55], [2500, 9, 0.16]]) { const b = v.filter("bandpass", f, q); g.connect(b); b.connect(v.gain(a)).connect(dest); }
  return g;
}

// ───────── interface sounds: wood and bronze
const wood = (v, t, f, g) => { v.osc("sine", f, t, t + 0.2, v.env(t, g, 0.001, 0.018)); burst(v, t, "bandpass", f * 2.1, 2, g * 0.6, 0.001, 0.007); };
const bronze = (v, t, f, g, tau) => { for (const [r, a] of [[1, 1], [2.76, 0.3], [4.1, 0.1]]) v.osc("sine", f * r, t, t + tau * 6 + 0.05, v.env(t, g * a, 0.003, tau / Math.sqrt(r))); };
const UI = {
  click(v, t) { wood(v, t, 760 * rnd(0.97, 1.03), 0.22); },
  open(v, t) { wood(v, t, 520, 0.16); bronze(v, t + 0.03, mtof(ROOT + 12), 0.07, 0.22); bronze(v, t + 0.1, mtof(ROOT + 19), 0.06, 0.3); },
  close(v, t) { bronze(v, t, mtof(ROOT + 19), 0.05, 0.14); bronze(v, t + 0.07, mtof(ROOT + 12), 0.06, 0.2); wood(v, t + 0.1, 430, 0.16); },
  scrub(v, t) { burst(v, t, "bandpass", rnd(1700, 2300), 3, 0.12, 0.0008, 0.004); },
  play(v, t) { wood(v, t, 480, 0.26); bronze(v, t + 0.02, mtof(ROOT + 7), 0.09, 0.4); bronze(v, t + 0.09, mtof(ROOT + 12), 0.08, 0.5); },
  pause(v, t) { wood(v, t, 400, 0.26); bronze(v, t + 0.02, mtof(ROOT), 0.1, 0.3); },
};
const UI_GAP = { scrub: 55 };                           // ms between repeats; others use 40

const TICK_MS = 60, LOOKAHEAD = 0.35, LOOKAHEAD_HIDDEN = 2.4;   // hidden tabs throttle timers to about 1 Hz
const EVENT_GAP = 250, MAX_VOICES = 90, FADE = 0.6;
const MASTER = 1;

export class Soundtrack {
  constructor() {
    this.ctx = null; this.voices = new Set();
    this._on = false; this._playing = false; this._year = -3500;
    this._timer = this._offTimer = this._pendTimer = 0; this._pending = null;
    this._lastEvent = -1e9; this._heat = 0; this._lastUi = {};
    this._onVisible = () => { if (this._on && !document.hidden) { this._resume(); this._tick(); } };
  }

  get enabled() { return this._on; }

  /** Call from a user gesture. Resolves to true when sound is on, false if WebAudio is unavailable. */
  async enable() {
    if (this._on) { await this._resume(); return this._on; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return false;
    if (!this.ctx) {
      let ctx;
      try { ctx = new AC({ latencyHint: "playback" }); this._build(ctx); }
      catch (err) { console.warn("Soundtrack: audio unavailable", err); this.ctx = null; ctx?.close?.().catch(() => {}); return false; }
    }
    this._on = true;
    clearTimeout(this._offTimer); this._offTimer = 0;
    const resumed = this._resume();
    this._ramp(this.master.gain, MASTER, 0.5);
    clearInterval(this._timer); this._timer = setInterval(() => this._tick(), TICK_MS);
    document.addEventListener("visibilitychange", this._onVisible);
    this._tick();
    await resumed;
    return this._on;
  }

  disable() {
    if (!this._on) return;
    this._on = false;
    clearInterval(this._timer); clearTimeout(this._pendTimer); this._timer = this._pendTimer = 0; this._pending = null;
    document.removeEventListener("visibilitychange", this._onVisible);
    this._ramp(this.master.gain, 0, FADE / 5);
    this._offTimer = setTimeout(() => { this._offTimer = 0; if (!this._on) this.ctx.suspend().catch(() => {}); }, FADE * 1000 + 60);
  }

  /** Cheap enough to call every frame. Remembered while disabled. */
  setYear(year) { if (Number.isFinite(year)) this._year = year; }

  setPlaying(on) {
    on = !!on; if (on === this._playing) return;
    this._playing = on; if (this._on) this._applyPlaying();
  }

  /** At most one sound per 250 ms; the most important waiting event wins, imp 1 never waits. */
  event(type, imp = 1) {
    if (!this._on || !Object.hasOwn(SFX, type)) return;
    imp = clamp(Math.round(imp) || 1, 1, 3);
    const wait = EVENT_GAP - (wallMs() - this._lastEvent);
    if (wait <= 0 && !this._pending) return this._emit(type, imp);
    if (imp < 2 || (this._pending && this._pending.imp >= imp)) return;
    this._pending = { type, imp };
    if (!this._pendTimer) this._pendTimer = setTimeout(() => {
      const p = this._pending; this._pendTimer = 0; this._pending = null; if (p && this._on) this._emit(p.type, p.imp);
    }, Math.max(0, wait));
  }

  ui(kind) {
    if (!this._on || !Object.hasOwn(UI, kind)) return;
    if (this.ctx.state !== "running") this._resume();
    const now = wallMs();
    if (now - (this._lastUi[kind] ?? -1e9) < (UI_GAP[kind] ?? 40)) return;
    this._lastUi[kind] = now;
    UI[kind](new Voice(this, this.uiBus, { gain: 0.6, rev: kind === "scrub" ? 0.05 : 0.2 }), this.ctx.currentTime + 0.005);
  }

  // ───────── internals
  _resume() {                                           // resume() can stay pending without a gesture, so never wait on it for long
    if (this.ctx.state === "running") return Promise.resolve();
    return Promise.race([this.ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 800))]);
  }

  _ramp(param, to, tau, t = this.ctx.currentTime) {
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t); else param.cancelScheduledValues(t);
    param.setTargetAtTime(to, t, tau);
  }

  _emit(type, imp) {
    const now = wallMs(), dt = now - this._lastEvent;
    this._heat *= Math.exp(-dt / 2500);                 // busy timeline: later sounds get quieter, trivial ones vanish
    if (imp === 1 && (this._heat > 1.6 || this.voices.size > MAX_VOICES * 0.6)) return;
    if (imp === 2 && this.voices.size > MAX_VOICES) return;
    this._lastEvent = now;
    this._fire(type, imp, this.ctx.currentTime + 0.01, 1 / (1 + 0.3 * this._heat));
    this._heat += IMP_GAIN[imp];
  }

  _fire(type, imp, t, scale = 1) {
    SFX[type](this, t, imp, IMP_GAIN[imp] * scale * rnd(0.92, 1.05));
    if (imp === 3) {                                    // big moments dip the music slightly
      const g = this.duck.gain; this._ramp(g, 0.62, 0.08, t); g.setTargetAtTime(1, t + 1.3, 0.9);
    }
  }

  _applyPlaying() {
    const b = this.play, on = this._playing ? 1 : 0;
    for (const n of [b.dry, b.wet, b.echo]) this._ramp(n.gain, on, on ? 0.7 : 0.45);
  }

  /** Scale degree (may exceed the octave) to MIDI note in the current mode. */
  deg(d, base = ROOT) {
    const s = ERAS[this._era].scale, n = s.length, o = Math.floor(d / n); return base + 12 * o + s[d - o * n];
  }

  pluckBuf(m, bright, secs) {                           // small LRU of rendered strings
    const key = `${m}|${bright}`, c = this._plucks; let p = c.get(key);
    if (p) c.delete(key); else { p = makePluck(this.ctx, mtof(m), bright, secs); if (c.size >= 36) c.delete(c.keys().next().value); }
    c.set(key, p); return p;
  }

  _build(ctx) {
    this.ctx = ctx; this._plucks = new Map(); this.voices.clear();
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    this.noiseBuf = makeNoise(ctx, 3); this.waves = {};
    for (const k in WAVES) this.waves[k] = ctx.createPeriodicWave(new Float32Array(WAVES[k].length + 1), Float32Array.from([0, ...WAVES[k]]));

    // sum → rumble filter → glue compressor → limiter → soft ceiling → master fade
    this.master = gain(0, ctx.destination);
    const clip = ctx.createWaveShaper(), curve = new Float32Array(4097);
    for (let i = 0; i < curve.length; i++) { const x = i / 2048 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.3 * Math.tanh((a - 0.6) / 0.3)); }
    clip.curve = curve; clip.connect(this.master);
    const comp = (thr, ratio, knee, a, r, to) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = thr; c.ratio.value = ratio; c.knee.value = knee; c.attack.value = a; c.release.value = r; c.connect(to); return c; };
    // DynamicsCompressor adds automatic makeup gain; the trims after each stage offset it
    const limit = comp(-8, 20, 2, 0.002, 0.15, gain(0.6, clip)), glue = comp(-22, 2.2, 14, 0.03, 0.35, gain(0.8, limit));
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 30; hp.connect(glue);

    const rev = ctx.createConvolver(); rev.buffer = makeImpulse(ctx, 4.6);
    const revHp = ctx.createBiquadFilter(); revHp.type = "highpass"; revHp.frequency.value = 140;
    const revIn = gain(1, revHp); revHp.connect(rev); rev.connect(gain(0.9, hp));

    // gentle ping-pong echo for the modern era
    const echoIn = gain(1), dl = ctx.createDelay(1.5), dr = ctx.createDelay(1.5), fb = gain(0.34), damp = ctx.createBiquadFilter();
    dl.delayTime.value = dr.delayTime.value = 60 / 70 * 0.75; damp.type = "lowpass"; damp.frequency.value = 1800;
    const pl = ctx.createStereoPanner(), pr = ctx.createStereoPanner(); pl.pan.value = -0.6; pr.pan.value = 0.6;
    echoIn.connect(damp); damp.connect(dl); dl.connect(dr); dr.connect(fb); fb.connect(damp);
    dl.connect(pl); dr.connect(pr); const echoOut = gain(0.6, hp); pl.connect(echoOut); pr.connect(echoOut); echoOut.connect(gain(0.3, revIn));

    this.duck = gain(1, hp);
    const bus = (to, v = 1) => ({ dry: gain(v, to), wet: gain(v, revIn), echo: gain(v, echoIn) });
    this.bed = bus(this.duck); this.play = bus(this.duck, this._playing ? 1 : 0); this.sfx = bus(hp); this.uiBus = bus(hp);
    this._buildDrone(ctx, gain);

    this._w = this._weights(this._year); this._era = this._w.indexOf(Math.max(...this._w));
    this._next = ctx.currentTime + 0.12; this._step = 0; this._bar = 0; this._chordLeft = 0; this._chord = null; this._pads = [];
    this._notes = []; this._motif = null; this._rest = 1; this._phraseLeft = 0; this._pos = 9; this._arp = []; this._drone = this._over = -1; this._energy = 0.6; this._breath = false; this._upper = [57, 62, 65];
  }

  _buildDrone(ctx, gain) {                              // permanent pedal tone on D with slow filter drift
    const filt = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const lfo = (f, depth, param) => { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(gain(depth, param)); o.start(); };
    const lp = filt("lowpass", 300, 0.7), bp = filt("bandpass", 620, 9), mix = gain(1);
    this.droneGain = gain(0, this.bed.dry); this.overGain = gain(0, this.bed.dry); this.overGain.connect(gain(0.8, this.bed.wet)); this.droneGain.connect(gain(0.25, this.bed.wet));
    mix.connect(lp); lp.connect(this.droneGain); mix.connect(bp); bp.connect(this.overGain);
    lfo(0.043, 90, lp.frequency); lfo(0.031, 260, bp.frequency); lfo(0.071, 0.12, mix.gain);
    for (const [m, g, d] of [[ROOT - 12, 1, -3], [ROOT - 12, 0.8, 4], [ROOT - 5, 0.4, 2], [ROOT, 0.3, -4]]) {
      const o = ctx.createOscillator(); o.setPeriodicWave(this.waves.string); o.frequency.value = mtof(m); o.detune.value = d; o.connect(gain(g, mix)); o.start();
    }
    // shared slow vibrato (cents) for every pad
    this.vib = ctx.createOscillator(); this.vib.frequency.value = 4.6; this.vib.start();
  }

  _weights(y) {                                         // crossfade weights, always summing to 1
    const s = [1, ...BOUNDS.map(([c, w]) => smooth(y, c - w, c + w)), 0];
    return ERAS.map((_, i) => s[i] * (1 - s[i + 1]));
  }

  _tick() {
    const { ctx } = this; if (!ctx) return;
    const now = ctx.currentTime, target = this._weights(this._year), k = 0.05;
    for (let i = 0; i < target.length; i++) this._w[i] += (target[i] - this._w[i]) * k;   // smooth over about a second
    const mixOf = key => ERAS.reduce((a, e, i) => a + e[key] * this._w[i], 0);
    const drone = mixOf("drone"), over = mixOf("overtone");
    if (Math.abs(drone - this._drone) + Math.abs(over - this._over) > 0.01) {             // only on change, so automation events never pile up
      this._drone = drone; this._over = over;
      this._ramp(this.droneGain.gain, 0.026 * drone, 0.8, now); this._ramp(this.overGain.gain, 0.07 * over, 0.8, now);
    }
    const ahead = now + (globalThis.document?.hidden ? LOOKAHEAD_HIDDEN : LOOKAHEAD);
    if (this._next < now - 0.03) this._next = now + 0.06;                                // late timer: skip, never machine-gun
    while (this._next < ahead) this._playStep(this._next);
  }

  _playStep(t) {
    if (this._step === 0) this._startBar(t);
    const E = ERAS[this._era], s = this._step, len = 15 / this._bpm, busy = this.voices.size > MAX_VOICES;
    const active = this._playing && !busy, human = () => t + rnd(0.012);
    if (active) {
      if (!this._breath) for (const [at, inst, vel, p] of E.perc)
        if (at === s && chance(p * (0.45 + 0.55 * this._energy))) PERC[inst](this, this.play, human(), vel * rnd(0.75, 1) * (0.6 + 0.4 * this._energy) * E.trim, inst === "shaker" ? 0.3 : inst === "tek" || inst === "anvil" ? -0.3 : 0);
      const A = E.arp, a = this._arp[s];
      if (A && a != null) INST[A.inst](this, this.play, a, human(), len * 2, A.gain * (s % 4 ? rnd(0.55, 0.8) : 1) * E.trim, A.bass ? 0 : rnd(-0.45, 0.45));
    }
    for (const n of this._notes) if (n.at === s && active) INST[n.inst](this, this.play, n.m, human(), n.len * len * 0.92, n.g * rnd(0.8, 1), n.pan);
    this._next = t + len;
    if (++this._step >= E.steps) { this._step = 0; this._bar++; }
  }

  _startBar(t) {
    const top = this._w.indexOf(Math.max(...this._w)), changed = top !== this._era;
    if (changed) { this._era = top; this._motif = null; this._phraseLeft = 0; this._rest = 1; this._notes = []; }
    const E = ERAS[this._era];
    this._bpm = ERAS.reduce((a, e, i) => a + e.bpm * this._w[i], 0);
    if (changed || --this._chordLeft < 0 || !this._chord) this._nextChord(t, E, changed);
    this._energy = clamp(this._energy + rnd(-0.22, 0.22), 0.25, 1);
    this._breath = this._bar % 4 === 3 ? chance(0.3) : chance(0.06);
    this._compose(E);
  }

  _nextChord(t, E, changed) {
    let c = this._chord;
    if (changed || !c) c = E.chords[0];
    else { const others = E.chords.filter(x => x !== this._chord); c = this._chord !== E.chords[0] && chance(E.home) ? E.chords[0] : pick(others); }
    this._chord = c; this._chordLeft = pick(E.chordBars) - 1;

    // voice leading: each upper voice takes the nearest octave of its chord tone to where the previous chord sat
    const root = this.deg(c[0], ROOT - 12), bass = root > ROOT - 3 ? root - 12 : root;
    this._bass = bass;
    const prev = this._upper, tones = c.map(d => this.deg(d) % 12), used = new Set();
    const upper = (tones.length < 3 ? [...tones, tones[0]] : tones).slice(0, 4).map((pc, i) => {
      const near = prev[Math.min(i, prev.length - 1)], want = clamp(near, 55, 69);
      let m = pc + 12 * Math.round((want - pc) / 12); while (used.has(m)) m += 12; used.add(m); return m;
    });
    this._upper = upper;

    for (const p of this._pads) p.release(t);
    this._pads = [];
    this._w.forEach((w, i) => { if (w > 0.06) this._pads.push(this._pad(t, PADS[i], [bass, ...upper], Math.sqrt(w) * ERAS[i].trim)); });
    this._makeArp(E, c);
  }

  /** One era's pad for one chord; sustains until released by the next chord. */
  _pad(t, P, notes, level) {
    const v = new Voice(this, this.bed, { gain: 1, rev: 0.5 }), amp = v.gain(0), depth = v.gain(P.vib); amp.connect(v.out);
    amp.gain.setValueAtTime(0, t); amp.gain.setTargetAtTime(P.gain * level, t, P.atk);
    this.vib.connect(depth);
    const slow = v.osc("sine", rnd(0.05, 0.11), t);
    P.layers.forEach((L, k) => {
      let into;
      if (L.f === "ah") { const g = v.gain(L.g ?? 1); g.connect(amp); into = formants(v, g); }
      else { into = v.filter("lowpass", L.cut * rnd(0.85, 1.1), 0.5); into.connect(amp); const sweep = v.gain(L.cut * 0.25); slow.connect(sweep); sweep.connect(into.frequency); }
      const sides = [-0.45, 0.45].map(p => { const s = v.add(this.ctx.createStereoPanner()); s.pan.value = p; s.connect(into); return s; });
      notes.forEach((m, n) => {
        if (L.f === "ah" && n === 0) return;            // voices skip the bass
        sides.forEach((s, j) => { const g = v.gain(n === 0 ? 0.42 : 0.62); g.connect(s); depth.connect(v.osc(L.wave, mtof(m), t, undefined, g, (j ? 1 : -1) * L.det * rnd(0.7, 1.2)).detune); });
      });
    });
    if (P.air) { const bp = v.filter("bandpass", 2600, 0.5); v.noise(t, undefined, bp); bp.connect(v.gain(P.air / P.gain)).connect(amp); }
    const vib = this.vib;
    return { release(at) {
      amp.gain.cancelScheduledValues(at); amp.gain.setTargetAtTime(0, at, P.rel);
      for (const s of v.srcs) s.stop(at + P.rel * 7);
      const done = v.dispose.bind(v); v.dispose = () => { vib.disconnect(depth); done(); };
    } };
  }

  _makeArp(E, c) {                                      // fresh accompaniment figure for each chord
    const A = E.arp; this._arp = []; if (!A) return;
    const pool = A.bass ? [this._bass, this._bass, this._bass, this._bass + 7, this._bass + 12] : [...this._upper, ...this._upper.map(m => m + 12)].filter(m => m < 80);
    let i = Math.floor(rnd(pool.length)), dir = 1;
    for (let s = 0; s < E.steps; s += A.every) {
      if (A.bass) this._arp[s] = s % 8 === 0 ? this._bass : chance(A.prob) ? pick(pool) : null;
      else if (chance(s === 0 ? 0.9 : A.prob)) { this._arp[s] = pool[i]; if (chance(0.25)) dir = -dir; i = (i + dir + pool.length) % pool.length; }
    }
    if (!A.bass) this._arp = this._arp.map(m => m == null ? m : m + 12 * (A.oct > 0 && m < 68 ? 1 : 0));
  }

  _compose(E) {                                         // phrases of 2 bars from short motifs, then silence
    this._notes = this._notes.filter(n => (n.at -= E.steps) >= 0);
    if (this._phraseLeft > 0) { this._phraseLeft--; return; }
    if (this._rest > 0) { this._rest--; return; }
    if (!this._playing) return;
    const L = E.lead, span = E.steps * 2;
    if (!this._motif || chance(0.45)) this._motif = Array.from({ length: Math.round(rnd(...L.notes)) }, () => ({ step: pick([-2, -1, -1, -1, 1, 1, 1, 2, 3, -3, 0]), len: pick(L.rhythm) }));
    else {                                              // vary: nudge one note, sometimes invert
      const m = this._motif.map(n => ({ ...n })), n = pick(m); n.step += pick([-1, 1]); n.len = pick(L.rhythm);
      if (chance(0.25)) for (const x of m) x.step = -x.step; this._motif = m;
    }
    const inChord = d => this._chord.some(c => (c - d) % 7 === 0), settle = d => { for (const o of [0, -1, 1, -2, 2]) if (inChord(d + o)) return d + o; return d; };
    // the timbre may come from the neighbouring era while the two overlap
    let r = Math.random(), src = 0; while (src < ERAS.length - 1 && (r -= this._w[src]) > 0) src++;
    const V = ERAS[src].lead, pan = rnd(-0.3, 0.3);
    let at = pick([0, 0, 2, 4]), d = settle(clamp(this._pos + pick([-2, 0, 0, 2]), L.lo, L.hi));
    this._motif.forEach((n, k) => {
      if (at >= span) return;
      const last = k === this._motif.length - 1 || at + n.len >= span;
      if (k) d += n.step; if (d > L.hi) d -= 3; if (d < L.lo) d += 3; if (last || at % 8 === 0) d = settle(d);
      const len = last ? Math.max(n.len, 6) : n.len;
      this._notes.push({ at, m: this.deg(d), len, inst: V.inst, g: V.gain * ERAS[src].trim * (k ? 0.85 : 1), pan }); at += n.len;
    });
    this._pos = d; this._phraseLeft = 1; this._rest = Math.round(rnd(...L.rest));
  }
}
