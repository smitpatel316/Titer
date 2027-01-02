import assert from "node:assert/strict";
import { computeAngoffSplit, parseAngoffSplitText } from "../src/stats/column/angoff-split-rel";
assert.equal(parseAngoffSplitText("9 16 10").ok, true);
const r = computeAngoffSplit({ var1: 9, var2: 16, cov12: 10 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.angoffRel - 225 / 247) < 1e-12);
assert.equal(computeAngoffSplit({ var1: 9, var2: 16, cov12: 20 }).ok, false);
console.log("ok   angoff-split-rel tests passed");
