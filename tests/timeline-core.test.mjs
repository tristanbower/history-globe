// node --test: the fast areaSeries must match the original per-sample own.at() version exactly, on the real data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOwnership, areaSeries, intYear, tToYear } from "../js/timeline-core.js";
import { PROVINCES } from "../data/provinces.js";
import meta from "../data/provinces-meta.js";
import { loadData } from "../data/index.js";

// the implementation before the speed-up, kept verbatim as the reference
function areaSeriesRef(list, own, meta, N = 480) {
  const s = list.map(() => new Float32Array(N + 1)), peak = list.map(() => ({ a: 0, y: 0 })), buf = new Uint16Array(PROVINCES.length + 1);
  for (let i = 0; i <= N; i++) { const y = intYear(tToYear(i / N)); own.at(y, buf); for (let p = 1; p < buf.length; p++) if (buf[p]) s[buf[p] - 1][i] += meta[p - 1][0]; }
  list.forEach((o, k) => { const seen = new Set([o.start, ...(o.territory || []).map(t => t.y)]); for (let i = 0; i <= N; i++) if (s[k][i] > peak[k].a) peak[k] = { a: s[k][i], y: intYear(tToYear(i / N)) };
    for (const y of seen) { own.at(y, buf); let a = 0; for (let p = 1; p < buf.length; p++) if (buf[p] === k + 1) a += meta[p - 1][0]; if (a > peak[k].a) peak[k] = { a, y }; } });
  return { s, peak, N };
}

const d = await loadData();
for (const [name, list] of [["empires", d.empires], ["peoples", d.peoples]]) {
  test(`areaSeries is bit-identical to the reference for ${name}`, () => {
    const own = buildOwnership(list), a = areaSeries(list, own, meta), b = areaSeriesRef(list, own, meta);
    assert.equal(a.N, b.N); assert.equal(a.s.length, list.length);
    for (let k = 0; k < list.length; k++) {
      assert.ok(Buffer.from(a.s[k].buffer).equals(Buffer.from(b.s[k].buffer)), `series differs for ${list[k].id}`);
      assert.ok(Object.is(a.peak[k].a, b.peak[k].a) && a.peak[k].y === b.peak[k].y, `peak differs for ${list[k].id}: ${JSON.stringify(a.peak[k])} vs ${JSON.stringify(b.peak[k])}`);
    }
  });
}

test("areaSeries matches the reference on a small synthetic list, including an entity with no land", () => {
  const list = [d.empires[0], d.empires[1], { id: "empty", start: -100, end: 100, territory: [] }];
  const own = buildOwnership(list), a = areaSeries(list, own, meta), b = areaSeriesRef(list, own, meta);
  for (let k = 0; k < list.length; k++) { assert.deepEqual([...a.s[k]], [...b.s[k]]); assert.deepEqual(a.peak[k], b.peak[k]); }
});
