import assert from "node:assert/strict";
import { computeTheilSen, parseXyText } from "../src/stats/column/theil-sen-slope";
const r = computeTheilSen({ points: [{x:0,y:1},{x:1,y:3},{x:2,y:5},{x:3,y:7},{x:4,y:20}] });
assert.ok(r.ok && r.slope === 2 && r.intercept === 1 && r.tau === 1);
const p = parseXyText("x,y\n0,1\n1,3\n2,5");
assert.ok(p.ok && p.points.length === 3);
assert.ok(!parseXyText("NaN,1\n1,3\n2,5").ok);
assert.ok(!computeTheilSen({ points: [{x:1,y:1},{x:1,y:2},{x:1,y:3}] }).ok);
console.log("1/1 theil-sen-slope tests passed.");
