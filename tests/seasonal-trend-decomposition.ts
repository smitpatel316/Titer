import assert from "node:assert/strict";
import { decomposeSeasonalTrend } from "../src/stats/column/seasonal-trend-decomposition";

// Check 1: Exact synthetic additive trend + period-4 seasonal wave
const addSeason = [4, -1, -4, 1];
const addVals = Array.from({ length: 16 }, (_, t) => 10 + 0.5 * t + addSeason[t % 4]);
const rAdd = decomposeSeasonalTrend({ values: addVals, period: 4, mode: "additive" });
assert.equal(rAdd.ok, true);
assert.ok(rAdd.seasonalStrength > 0.99);
assert.ok(rAdd.trendStrength > 0.99);
for (let s = 0; s < 4; s++) {
  assert.ok(Math.abs(rAdd.seasonalIndices[s] - addSeason[s]) < 1e-6);
}

// Check 2: Multiplicative positive seasonal wave
const multSeason = [1.25, 0.9, 0.8, 1.05];
const multVals = Array.from({ length: 20 }, (_, t) => (20 + 0.2 * t) * multSeason[t % 4]);
const rMult = decomposeSeasonalTrend({ values: multVals, period: 4, mode: "multiplicative" });
assert.equal(rMult.ok, true);
assert.ok(rMult.seasonalStrength > 0.95);
for (let s = 0; s < 4; s++) {
  assert.ok(Math.abs(rMult.seasonalIndices[s] - multSeason[s]) < 0.02);
}

// Check 3: Validation guards
assert.equal(decomposeSeasonalTrend({ values: [1, 2, 3, 4, 5], period: 4, mode: "additive" }).ok, false);
assert.equal(decomposeSeasonalTrend({ values: addVals, period: 1, mode: "additive" }).ok, false);
assert.equal(
  decomposeSeasonalTrend({ values: addVals.map((v, i) => (i === 0 ? -1 : v)), period: 4, mode: "multiplicative" }).ok,
  false,
);

console.log("seasonal-trend-decomposition: 3/3 checks passed");
