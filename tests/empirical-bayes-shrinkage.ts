import assert from "node:assert/strict";
import { computeEmpiricalBayes } from "../src/stats/column/empirical-bayes-shrinkage";

let passed = 0;

// 1. Noisy outlier shrinks harder than precise unit, postSd <= se everywhere
const het = computeEmpiricalBayes([
  { label: "A", estimate: 1.0, se: 0.2 },
  { label: "B", estimate: 2.0, se: 0.25 },
  { label: "C", estimate: 3.0, se: 0.2 },
  { label: "Outlier", estimate: 5.0, se: 1.8 },
]);
assert.equal(het.ok, true);
if (het.ok) {
  assert.ok(het.tau2 > 0);
  assert.ok(het.units[3].shrinkageB > het.units[0].shrinkageB);
  for (const u of het.units) {
    assert.ok(u.posteriorSd <= u.se + 1e-12);
    assert.ok(u.ciLow <= u.posteriorMean && u.posteriorMean <= u.ciHigh);
  }
}
passed++;

// 2. Homogeneous units (Q <= k-1) yield tau2=0, B=1, theta_i = muPrior, valid TableData
const hom = computeEmpiricalBayes([
  { label: "A", estimate: 2.0, se: 0.5 },
  { label: "B", estimate: 2.1, se: 0.5 },
  { label: "C", estimate: 1.9, se: 0.5 },
]);
assert.equal(hom.ok, true);
if (hom.ok) {
  assert.equal(hom.tau2, 0);
  for (const u of hom.units) {
    assert.equal(u.shrinkageB, 1);
    assert.ok(Math.abs(u.posteriorMean - hom.muPrior) < 1e-12);
  }
  assert.deepEqual(hom.tableData.columns, ["Unit", "Observed", "SE", "EB Mean", "EB SD", "Shrinkage B"]);
}
passed++;

// 3. Rejects <3 units, se<=0, non-finite inputs
assert.equal(computeEmpiricalBayes([{ label: "A", estimate: 1, se: 0.2 }, { label: "B", estimate: 2, se: 0.2 }]).ok, false);
assert.equal(computeEmpiricalBayes([{ label: "A", estimate: 1, se: 0 }, { label: "B", estimate: 2, se: 0.2 }, { label: "C", estimate: 3, se: 0.2 }]).ok, false);
assert.equal(computeEmpiricalBayes([{ label: "A", estimate: NaN, se: 0.2 }, { label: "B", estimate: 2, se: 0.2 }, { label: "C", estimate: 3, se: 0.2 }]).ok, false);
passed++;

console.log(`empirical-bayes-shrinkage: ${passed}/3 checks passed`);
