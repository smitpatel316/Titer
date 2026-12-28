/// <reference types="node" />
import assert from "node:assert/strict";
import { computeTimeDependentRoc, parseTimeDepMarkerRows } from "../src/stats/survival/time-dependent-roc";

const p = parseTimeDepMarkerRows("time,event,marker\n2,1,8.5\n4,1,7.2\n5,0,6.0\n6,1,6.8\n8,1,5.1\n11,0,3.2\n14,0,2.4\n18,0,1.9");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeTimeDependentRoc({ rows: p.rows, horizon: 10 });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.ok(r.aucAtHorizon > 0.9 && r.youdenJ > 0.8);
  }
}
assert.equal(computeTimeDependentRoc({ rows: [{ time: 1, event: 0, marker: 1 }, { time: 2, event: 0, marker: 2 }, { time: 3, event: 0, marker: 3 }, { time: 4, event: 0, marker: 4 }], horizon: 2 }).ok, false);
console.log("1/1 time-dependent-roc tests passed.");
