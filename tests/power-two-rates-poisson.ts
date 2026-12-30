import assert from "node:assert/strict";
import { computePowerTwoRatesPoisson } from "../src/stats/column/power-two-rates-poisson";

const r = computePowerTwoRatesPoisson({ lambda1: 0.5, lambda2: 0.8, allocationRatio: 1, alpha: 0.05, power: 0.8 });
assert.ok(r.ok && r.t1Required > 100 && r.t1Required < 130 && Math.abs(r.achievedPower - 0.8) < 1e-3);
const r2 = computePowerTwoRatesPoisson({ lambda1: 0.5, lambda2: 0.8, t1Given: 200 });
assert.ok(r2.ok && r2.achievedPower > 0.9);
assert.ok(!computePowerTwoRatesPoisson({ lambda1: 0.5, lambda2: 0.5 }).ok);
assert.ok(!computePowerTwoRatesPoisson({ lambda1: -1, lambda2: 0.5 }).ok);
console.log("1/1 power-two-rates-poisson tests passed.");
