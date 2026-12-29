import assert from "node:assert/strict";
import { computePointBiserial, parseGroupValueText } from "../src/stats/grouped/point-biserial-correlation";
const r = computePointBiserial({ rows: [{group:0,value:1},{group:0,value:2},{group:1,value:3},{group:1,value:4}] });
assert.ok(r.ok && r.mean0 === 1.5 && r.mean1 === 3.5 && r.rPb > 0.89 && r.rPb < 0.9);
const p = parseGroupValueText("group,value\n0,1\n0,2\n1,3\n1,4");
assert.ok(p.ok && p.rows.length === 4);
assert.ok(!parseGroupValueText("NaN,1\n0,2\n1,3\n1,4").ok);
assert.ok(!computePointBiserial({ rows: [{group:2,value:1},{group:0,value:2},{group:1,value:3},{group:1,value:4}] }).ok);
console.log("1/1 point-biserial-correlation tests passed.");
