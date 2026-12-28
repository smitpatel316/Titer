/// <reference types="node" />
import assert from "node:assert/strict";
import { computeControlChartXbarR, parseXbarRSubgroupsText } from "../src/stats/column/control-chart-xbar-r";

const p = parseXbarRSubgroupsText("10.1,10.0,10.2,9.9\n10.0,10.1,9.8,10.1\n10.2,10.3,10.0,10.1\n9.9,10.0,9.8,10.0\n10.1,10.2,10.0,10.1");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeControlChartXbarR({ subgroups: p.subgroups });
  assert.equal(r.ok, true);
  if (r.ok) assert.ok(r.xUcl > r.xDoubleBar && r.xLcl < r.xDoubleBar && r.outOfControlSubgroups.length === 0);
}
const ooc = computeControlChartXbarR({ subgroups: [[10, 10.1, 9.9], [10, 10, 10], [10, 10.1, 9.9], [15, 15.1, 14.9]] });
assert.equal(ooc.ok, true);
if (ooc.ok) assert.ok(ooc.outOfControlSubgroups.includes(4));
console.log("1/1 control-chart-xbar-r tests passed.");
