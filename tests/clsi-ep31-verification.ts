import assert from "node:assert/strict";
import { computeClsiEp31Verification, parseEp31PairsText } from "../src/stats/column/clsi-ep31-verification";

const p = parseEp31PairsText("100 101\n120 119\n140 142\n160 161\n180 179\n200 202");
assert.ok(p.ok);
const r = computeClsiEp31Verification(p);
assert.ok(
  r.ok &&
    r.n === 6 &&
    Math.abs(r.meanDiff - 4 / 6) < 1e-9 &&
    r.withinTolCount === 6 &&
    r.pctWithinTol === 100 &&
    r.loaLo < r.meanDiff &&
    r.loaHi > r.meanDiff,
);
assert.ok(!parseEp31PairsText("100 101\n120 119\n140 142\n160 161").ok);
assert.ok(!parseEp31PairsText("100 101\n120 NaN\n140 142\n160 161\n180 179").ok);
assert.ok(!computeClsiEp31Verification({ ref: p.ref, test: p.test, tolerance: 0 }).ok);
console.log("1/1 clsi-ep31-verification tests passed.");
