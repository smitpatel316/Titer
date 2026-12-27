import assert from "node:assert/strict";
import { fitZeroInflatedPoisson, parseCountSeries } from "../src/stats/column/zero-inflated-poisson";

// Check 1: Excess-zero counts recover strong pi > 0.25, lambda > 2, LRT p < 0.01
const excessZeros = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3, 4, 3, 5, 4, 2, 3, 6, 4, 3, 5, 4, 3];
const rZip = fitZeroInflatedPoisson(excessZeros);
assert.equal(rZip.ok, true);
assert.ok(rZip.structuralZeroPi > 0.25, `pi=${rZip.structuralZeroPi}`);
assert.ok(rZip.poissonLambda > 2, `lambda=${rZip.poissonLambda}`);
assert.ok(rZip.pValue < 0.01, `p=${rZip.pValue}`);

// Check 2: Pure Poisson-like counts with no excess zeros yield pi < 0.05 and p > 0.2
const purePois = [0, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5, 1, 2, 3, 2, 1, 4, 2, 3];
const rPois = fitZeroInflatedPoisson(purePois);
assert.equal(rPois.ok, true);
assert.ok(rPois.structuralZeroPi < 0.05, `pi=${rPois.structuralZeroPi}`);
assert.ok(rPois.pValue > 0.2, `p=${rPois.pValue}`);

// Check 3: Validation guards
assert.equal(parseCountSeries("0, -1, 2").ok, false);
assert.equal(parseCountSeries("0, 1.5, 2").ok, false);
assert.equal(fitZeroInflatedPoisson([0, 1, 2, 3]).ok, false);
assert.equal(fitZeroInflatedPoisson(new Array(12).fill(0)).ok, false);

console.log("zero-inflated-poisson: 3/3 checks passed");
