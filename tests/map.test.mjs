import test from "node:test";
import assert from "node:assert/strict";
import { nearby, project, invert, parseYear, regions, viewLink } from "../map/core.js";
import { territories } from "../map/world.js";
import { PROVINCES } from "../data/provinces.js";
import { loadData } from "../data/index.js";
import { buildOwnership } from "../js/timeline-core.js";

test("every seed round trips and has a geographic filter", () => {
  assert.equal(new Set(regions.slice(1)).size,11);
  for (const p of PROVINCES) {
    const [lon,lat] = invert(...project(p.lon,p.lat));
    assert.ok(Math.abs(lon-p.lon)<1e-9 && Math.abs(lat-p.lat)<1e-9);
    assert.ok(regions[p.index]);
  }
});
test("year search, event range and view links preserve historical dates", () => {
  for (const [q,y] of [["500 bc",-500],["3500 BCE",-3500],["0",null],["-1",-1],["1 CE",1],["2026",2026],["2027",null],["",null]])
    assert.equal(parseYear(q),y);
  assert.deepEqual(nearby([{y:-1},{y:1},{y:1000}],-1),[{y:-1},{y:1}]);
  assert.equal(viewLink(false,-1,"peo","test"),"/?nointro#y=-1&m=peo&e=test");
  assert.equal(viewLink(true,2026,"emp"),"/map/#y=2026");
});
test("index represents all unique globe owners, including fragmented territories",async () => {
  const d = await loadData();
  for (const list of [d.empires,d.peoples]) {
    const own = buildOwnership(list);
    for (const y of [-3500,-1,1,1279,2026]) {
      const owners = own.at(y);
      const groups = territories(owners,list);
      assert.deepEqual(new Set(groups.map(t=>t.id)),new Set(owners.filter(Boolean)));
      for (const t of groups) {
        assert.equal(t.item,list[t.id-1]);
        assert.ok(t.points.includes(t.anchor));
      }
    }
  }
});
