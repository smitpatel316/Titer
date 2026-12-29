import assert from "node:assert/strict";
import { computeRepeatedMedian, parseXyRowsText } from "../src/stats/xy/repeated-median-regression";
const r = computeRepeatedMedian({ x: [1,2,3,4,5], y: [3,5,7,9,100] });
assert.ok(r.ok && r.slope === 2 && r.intercept === 1 && r.olsSlope > 10);
const p = parseXyRowsText("x,y\n1,3\n2,5\n3,7\n4,9");
assert.ok(p.ok && p.x.length === 4);
assert.ok(!parseXyRowsText("NaN,3\n2,5\n3,7\n4,9").ok);
assert.ok(!computeRepeatedMedian({ x: [1,1,1,1], y: [1,2,3,4] }).ok);
console.log("1/1 repeated-median-regression tests passed.");
