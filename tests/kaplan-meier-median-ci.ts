/// <reference types="node" />
import assert from "node:assert/strict";
import { computeKaplanMeierMedianCi, parseKmMedianRows } from "../src/stats/survival/kaplan-meier-median-ci";

const raw = "time,event,group\n2,1,Ctrl\n4,1,Ctrl\n5,0,Ctrl\n7,1,Ctrl\n9,1,Ctrl\n12,1,Ctrl\n5,1,Trt\n10,0,Trt\n15,0,Trt\n20,0,Trt";
const p = parseKmMedianRows(raw);
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeKaplanMeierMedianCi({ rows: p.rows });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.groups.length, 2);
    assert.equal(r.groups[0].median.estimate, 7);
    assert.equal(r.groups[1].median.estimate, null);
    assert.equal(r.tableData.columns.length, 4);
  }
}
assert.equal(parseKmMedianRows("2,1,NaN\n3,0,Ctrl").ok, false);
assert.equal(computeKaplanMeierMedianCi({ rows: [{ time: 1, event: 0 }, { time: 2, event: 0 }] }).ok, false);
console.log("1/1 kaplan-meier-median-ci tests passed.");
