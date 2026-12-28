import assert from "node:assert/strict";
import { computeViabilityIc50, parseDoseResponseText } from "../src/lib/viability-ic50-calc";
let passed = 0;
// Synthetic exact 4PL: top 100, bottom 5, IC50 50, hill 1.2.
const points: Array<{ dose: number; response: number }> = [];
for (const dose of [0.5, 2, 8, 25, 50, 100, 400, 1600]) {
  const v = 5 + 95 / (1 + (dose / 50) ** 1.2);
  points.push({ dose, response: v - 0.4 }, { dose, response: v + 0.4 });
}
const r = computeViabilityIc50({ points });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs(r.ic50 - 50) / 50 < 0.05, `ic50 ${r.ic50}`);
  assert.ok(Math.abs(r.hill - 1.2) < 0.15, `hill ${r.hill}`);
  assert.ok(r.weightedRSquared > 0.99);
  assert.equal(r.nDoses, 8);
}
passed++;
const unweighted = computeViabilityIc50({ points, weighting: "none" });
assert.equal(unweighted.ok, true);
if (unweighted.ok) assert.ok(Math.abs(unweighted.ic50 - 50) / 50 < 0.05);
passed++;
assert.equal(computeViabilityIc50({ points: points.slice(0, 4) }).ok, false);
assert.equal(computeViabilityIc50({ points: points.map((p) => ({ ...p, dose: 0 })) }).ok, false);
assert.equal(parseDoseResponseText("1, x").ok, false);
passed++;
console.log(`viability-ic50-calc: ${passed}/3 checks passed`);
