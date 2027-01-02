import assert from "node:assert/strict";
import { computeRosenbergFailsafeN, parseRosenbergStudiesText } from "../src/stats/column/rosemberg-failsafe-n";

// 4 identical studies y=1, v=1 => sumW=4, mu=1, SE=0.5, Z=2.0
// At alpha=0.05 (zCrit=1.9599639845), N+ = 4*((2/zCrit)^2 - 1) > 0
const r = computeRosenbergFailsafeN({
  studies: [{ effect: 1, variance: 1 }, { effect: 1, variance: 1 }, { effect: 1, variance: 1 }, { effect: 1, variance: 1 }],
  alpha: "0.05",
});
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs(r.summaryZ - 2) < 1e-12);
  assert.ok((r.failsafeNPlusExact as number) > 0 && r.failsafeNPlusCeil === 1);
  assert.equal(r.tableData.columns.length, 3);
}

// Non-significant summary => N+ = 0
const ns = computeRosenbergFailsafeN({ studies: [{ effect: 0.1, variance: 1 }, { effect: 0.1, variance: 1 }], alpha: "0.05" });
assert.equal(ns.ok, true);
if (ns.ok) assert.equal(ns.failsafeNPlusCeil, 0);

assert.equal(parseRosenbergStudiesText("0.5 0.1").ok, false);
assert.equal(computeRosenbergFailsafeN({ studies: [{ effect: 0.5, variance: 0 }, { effect: 0.5, variance: 0.1 }], alpha: "0.05" }).ok, false);
assert.equal(computeRosenbergFailsafeN({ studies: [{ effect: 0.5, variance: 0.1 }, { effect: 0.5, variance: 0.1 }], alpha: "0.10" as never }).ok, false);
console.log("ok   rosemberg-failsafe-n tests passed");
