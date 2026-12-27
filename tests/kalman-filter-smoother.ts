import assert from "node:assert/strict";
import { runKalmanFilterSmoother } from "../src/stats/xy/kalman-filter-smoother";

let passed = 0;

// 1. pSmooth <= pFilt everywhere and smoother reduces MSE vs noisy observations on smooth signal
const truth = Array.from({ length: 30 }, (_, t) => Math.sin(t * 0.25) * 3);
const noise = truth.map((_, t) => Math.sin(t * 2.1) * 0.9 + Math.cos(t * 3.7) * 0.6);
const obs = truth.map((v, i) => v + noise[i]);
const res = runKalmanFilterSmoother(obs, 0.25, 1.0);
assert.equal(res.ok, true);
if (res.ok) {
  for (let i = 0; i < obs.length; i++) {
    assert.ok(res.pSmooth[i] <= res.pFilt[i] + 1e-12);
  }
  const mseObs = obs.reduce((s, z, i) => s + (z - truth[i]) ** 2, 0) / obs.length;
  const mseSmooth = res.xSmooth.reduce((s, x, i) => s + (x - truth[i]) ** 2, 0) / obs.length;
  assert.ok(mseSmooth < mseObs);
}
passed++;

// 2. Finite logLik, steady-state gain in (0, 1), valid TableData
if (res.ok) {
  assert.ok(Number.isFinite(res.logLik));
  assert.ok(res.steadyStateGain > 0 && res.steadyStateGain < 1);
  assert.ok(res.meanPSmooth < res.meanPFilt);
  assert.deepEqual(res.tableData.columns, ["t", "Observed", "Filtered", "Smoothed", "SD Smooth"]);
  assert.equal(res.tableData.rows.length, 30);
}
passed++;

// 3. Rejects Q<=0, R<=0, <5 observations, non-finite inputs
assert.equal(runKalmanFilterSmoother(obs, 0, 1).ok, false);
assert.equal(runKalmanFilterSmoother(obs, 1, -1).ok, false);
assert.equal(runKalmanFilterSmoother([1, 2, 3, 4], 0.5, 1).ok, false);
assert.equal(runKalmanFilterSmoother([1, 2, NaN, 4, 5], 0.5, 1).ok, false);
passed++;

console.log(`kalman-filter-smoother: ${passed}/3 checks passed`);
