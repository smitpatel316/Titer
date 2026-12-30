import assert from "node:assert/strict";
import { computeSpearmanFootrule, parseFootrulePairsText } from "../src/stats/column/spearman-footrule-rank";

const p = parseFootrulePairsText("1 1\n2 2\n3 3\n4 4\n5 5\n6 6\n7 7\n8 8");
assert.ok(p.ok);
const r = computeSpearmanFootrule(p);
assert.ok(
  r.ok &&
    r.n === 8 &&
    r.footrule === 0 &&
    r.maxFootrule === 32 &&
    Math.abs(r.normalizedSim - 1) < 1e-9 &&
    Math.abs(r.expectedF - 21) < 1e-9 &&
    Math.abs(r.varianceF - 27) < 1e-9 &&
    r.zScore < -4 &&
    r.pValue < 0.001,
);
assert.ok(!parseFootrulePairsText("1 1\n2 2\n3 3\n4 4").ok);
assert.ok(!parseFootrulePairsText("1 1\n2 NaN\n3 3\n4 4\n5 5").ok);
assert.ok(!computeSpearmanFootrule({ x: [1, 2, 3, 4], y: [1, 2, 3, 4] }).ok);
console.log("1/1 spearman-footrule-rank tests passed.");
