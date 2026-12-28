import assert from "node:assert/strict";
import { computeEmpiricalBayes, parseEstimateText } from "../src/stats/multiple/empirical-bayes-shrinkage";
let passed = 0;
const same = computeEmpiricalBayes([0.5, 0.5, 0.5, 0.5], [0.1, 0.2, 0.1, 0.3]);
assert.equal(same.ok, true);
if (same.ok) {
  assert.equal(same.tau2, 0); assert.ok(Math.abs(same.mu - 0.5) < 1e-12);
  assert.ok(same.units.every((u) => u.shrinkage === 0 && Math.abs(u.posteriorMean - 0.5) < 1e-12));
}
passed++;
const het = computeEmpiricalBayes([0.2, 0.55, -0.1, 0.9, 0.35, 0.05, 0.6, 0.3], [0.1, 0.15, 0.12, 0.3, 0.08, 0.2, 0.25, 0.1]);
assert.equal(het.ok, true);
if (het.ok) {
  assert.ok(het.tau2 > 0); assert.ok(het.mu > 0 && het.mu < 0.9); assert.ok(het.i2Pct > 0);
  // Precise units shrink less (higher B) than imprecise ones.
  assert.ok(het.units[4].shrinkage > het.units[3].shrinkage);
  for (const u of het.units) {
    assert.ok(u.ciLow <= u.posteriorMean && u.posteriorMean <= u.ciHigh);
    const lo = Math.min(u.estimate, het.mu), hi = Math.max(u.estimate, het.mu);
    assert.ok(u.posteriorMean >= lo - 1e-12 && u.posteriorMean <= hi + 1e-12);
  }
  assert.equal(het.tableData.rows.length, 8);
}
passed++;
assert.equal(computeEmpiricalBayes([1, 2], [0.1, 0.1]).ok, false);
assert.equal(computeEmpiricalBayes([1, 2, 3], [0.1, 0, 0.1]).ok, false);
assert.equal(computeEmpiricalBayes([1, NaN, 3], [0.1, 0.1, 0.1]).ok, false);
assert.equal(parseEstimateText("estimate, se\n0.2, 0.1\n0.3, 0.2").ok, true);
assert.equal(parseEstimateText("0.2\n0.3, 0.2").ok, false);
passed++;
console.log(`empirical-bayes-shrinkage: ${passed}/3 checks passed`);
