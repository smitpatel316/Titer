/// <reference types="node" />
import assert from "node:assert/strict";
import { computeFlemingHarringtonLogrank, parseFlemingHarringtonRows } from "../src/stats/survival/fleming-harrington-logrank";

const raw = "time,event,group\n2,1,Ctrl\n4,1,Ctrl\n6,1,Ctrl\n8,1,Ctrl\n10,1,Ctrl\n12,1,Ctrl\n3,1,IO\n5,1,IO\n9,0,IO\n14,0,IO\n18,0,IO\n22,1,IO";
const p = parseFlemingHarringtonRows(raw);
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeFlemingHarringtonLogrank({ rows: p.rows, rho: 0, gamma: 1 });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.suite.length, 4);
    assert.ok(r.maxComboAbsZ >= Math.abs(r.custom.zStat) - 1e-12);
  }
}
assert.equal(parseFlemingHarringtonRows("2,1,NaN\n4,1,Ctrl\n6,1,Ctrl\n8,1,Ctrl").ok, false);
console.log("1/1 fleming-harrington-logrank tests passed.");
