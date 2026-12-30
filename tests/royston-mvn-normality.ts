import assert from "node:assert/strict";
import { computeRoystonMvnNormality, parseRoystonText } from "../src/stats/column/royston-mvn-normality";

const p = parseRoystonText("1.2 2.1\n1.5 2.4\n1.8 2.9\n2.1 3.0\n2.4 3.5\n1.9 2.7\n2.6 3.8\n1.4 2.0");
assert.equal(p.ok, true);
const r = computeRoystonMvnNormality(p);
assert.equal(r.ok, true);
assert.equal(r.p, 2);
assert.ok(r.hStat >= 0 && Number.isFinite(r.pValue) && r.effDf > 0);
assert.equal(computeRoystonMvnNormality({ matrix: [[5, 1], [5, 2], [5, 3], [5, 4], [5, 5], [5, 6]] }).ok, false);
console.log("ok   royston-mvn-normality tests passed");
