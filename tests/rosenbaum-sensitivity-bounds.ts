import assert from "node:assert/strict";
import { computeRosenbaumSensitivity, parseMatchedDifferencesText } from "../src/stats/column/rosenbaum-sensitivity-bounds";
const r = computeRosenbaumSensitivity({ differences: [2.1,1.4,0.8,3.2,1.1,-0.4,2.6,1.9,0.6,2.8,1.3,0.9], gamma: 1.5 });
assert.ok(r.ok && r.pairs === 12 && r.positive === 11 && r.pLower < r.pUpper && r.criticalGamma !== null && r.criticalGamma > 1);
const g1 = computeRosenbaumSensitivity({ differences: [1,1,1,1,1,1,1,1,1,-1], gamma: 1 });
assert.ok(g1.ok && Math.abs(g1.pUpper - g1.pLower) < 1e-12);
assert.ok(!parseMatchedDifferencesText("1, 2, NaN, 4, 5").ok);
assert.ok(!computeRosenbaumSensitivity({ differences: [1,2,3,4,5], gamma: 0.5 }).ok);
console.log("1/1 rosenbaum-sensitivity-bounds tests passed.");
