/// <reference types="node" />
import assert from "node:assert/strict";
import { computeHosmerLemeshowGof, parseHosmerLemeshowRows } from "../src/stats/contingency/hosmer-lemeshow-gof";

const p = parseHosmerLemeshowRows("y,prob\n0,0.08\n0,0.12\n0,0.18\n0,0.22\n0,0.31\n1,0.42\n0,0.48\n1,0.61\n1,0.72\n1,0.85\n1,0.88\n1,0.92");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeHosmerLemeshowGof({ rows: p.rows, groups: 4 });
  assert.equal(r.ok, true);
  if (r.ok) assert.ok(r.goodFit && r.brierScore < 0.2);
}
assert.equal(parseHosmerLemeshowRows("0,1.2\n1,0.5\n0,0.3\n1,0.7\n0,0.2\n1,0.8\n0,0.1\n1,0.9\n0,0.4\n1,0.6").ok, false);
console.log("1/1 hosmer-lemeshow-gof tests passed.");
