import assert from "node:assert/strict";
import { fitGpdPwm, parseSeries } from "../src/stats/column/extreme-value-gpd-suite";

// Check 1: Exponential quantile sample above u=10 yields xi near 0, sigma near 5, monotone return levels
const expExceed = Array.from({ length: 20 }, (_, i) => {
  const p = (i + 0.5) / 20;
  return 10 + -5 * Math.log(1 - p);
});
const base = [1, 2, 3, 4, 5, 6, 7, 8, 9, 9.5];
const expFit = fitGpdPwm([...base, ...expExceed], 10, 100);
assert.equal(expFit.ok, true);
assert.ok(Math.abs(expFit.xi) < 0.2, `expected |xi| < 0.2, got ${expFit.xi}`);
assert.ok(Math.abs(expFit.sigma - 5) < 1.2, `expected sigma ~ 5, got ${expFit.sigma}`);
assert.ok(expFit.rl10 < expFit.rl50 && expFit.rl50 < expFit.rl100);
assert.ok(Math.abs(expFit.exceedanceProb(10) - expFit.zeta) < 1e-12); // P(X > u) = zeta, not 1 (sweep 181)
assert.ok(Number.isNaN(expFit.exceedanceProb(5))); // below threshold: POT model does not identify it
assert.ok(expFit.exceedanceProb(15) < expFit.zeta);

// Check 2: Heavy-tailed Pareto sample yields xi > 0.15 and Heavy Tail classification
const paretoData = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
  11.5, 13.0, 14.8, 17.5, 21.0, 26.5, 35.0, 49.0, 74.0, 125.0,
];
const pFit = fitGpdPwm(paretoData, 10, 100);
assert.equal(pFit.ok, true);
assert.ok(pFit.xi > 0.15, `expected xi > 0.15, got ${pFit.xi}`);
assert.equal(pFit.tailRegime, "Heavy Tail (Fréchet/Pareto)");

// Check 3: Rejects < 5 exceedances, invalid threshold/period, bad text
assert.equal(fitGpdPwm(paretoData, 100, 100).ok, false);
assert.equal(fitGpdPwm(paretoData, 10, 1).ok, false);
assert.equal(fitGpdPwm([1, 2, 3], 0, 10).ok, false);
assert.equal(parseSeries("1, 2, abc").ok, false);
assert.equal(parseSeries("  ").ok, false);

console.log("extreme-value-gpd-suite: 3/3 checks passed");
