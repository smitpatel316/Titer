// Sweep 182 Lane C pins (UNRUN by the sweep lane; coordinator gates).
import assert from "node:assert/strict";
import { runKalmanFilterSmoother } from "../../src/stats/xy/kalman-filter-smoother";
import { analyzeMarkovChain } from "../../src/stats/multiple/markov-chain-suite";
import {
  computeSpatialAutocorr,
  parseSpatialText,
} from "../../src/stats/multiple/moran-spatial-autocorr";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Kalman steady-state gain is analytic, not the final finite-sample gain", () => {
  const obs = Array.from({ length: 15 }, (_, t) => 10 + Math.sin(t));
  const res = runKalmanFilterSmoother(obs, 1e-6, 1);
  assert.ok(res.ok);
  // K solves K^2/(1-K) = Q/R = 1e-6, so K ~= 0.001 (final-sample gain ~0.07).
  assert.ok(Math.abs(res.steadyStateGain - 0.0009995) < 1e-6, `K=${res.steadyStateGain}`);
});

check("Kalman extreme Q/R scale refuses instead of returning NaN outputs", () => {
  const res = runKalmanFilterSmoother([1, 2, 3, 4, 5, 6], 1e308, 1e308);
  assert.equal(res.ok, false);
});

check("Markov huge step count via binary exponentiation (periodic chain)", () => {
  const res = analyzeMarkovChain(
    [
      [0, 1],
      [1, 0],
    ],
    1_000_000_001,
  );
  assert.ok(res.ok);
  assert.ok(Math.abs(res.pN[0][1] - 1) < 1e-12);
  assert.ok(Math.abs(res.pN[1][0] - 1) < 1e-12);
  assert.ok(Math.abs(res.stationary[0] - 0.5) < 1e-12);
});

check("Markov ergodic chain with tiny stationary mass is not rejected as transient", () => {
  const res = analyzeMarkovChain(
    [
      [1 - 1e-13, 1e-13],
      [1, 0],
    ],
    5,
  );
  assert.ok(res.ok);
  assert.ok(Math.abs(res.stationary[1] / 1e-13 - 1) < 1e-3, `pi2=${res.stationary[1]}`);
  assert.ok(Math.abs(res.mfpt[0][1] / 1e13 - 1) < 1e-3, `mfpt=${res.mfpt[0][1]}`);
});

const grid = (size: number, scale: number) => {
  const xs: number[] = [];
  const ys: number[] = [];
  const vals: number[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      xs.push(c);
      ys.push(r);
      vals.push((c < size / 2 ? 1 : 9) * scale);
    }
  }
  return { xs, ys, vals };
};

check("Moran is scale-invariant at 1e-9 value scale", () => {
  const base = grid(4, 1);
  const tiny = grid(4, 1e-9);
  const a = computeSpatialAutocorr(base.xs, base.ys, base.vals, 3);
  const b = computeSpatialAutocorr(tiny.xs, tiny.ys, tiny.vals, 3);
  assert.ok(a.ok && b.ok);
  assert.ok(Math.abs(a.moranI - b.moranI) < 1e-9);
  assert.ok(Math.abs(a.gearyC - b.gearyC) < 1e-9);
  assert.equal(b.pattern, "Clustered");
});

check("Moran huge IDW power stays finite (no weight under/overflow to NaN)", () => {
  const g = grid(4, 1);
  const res = computeSpatialAutocorr(g.xs, g.ys, g.vals, 1000);
  assert.ok(res.ok);
  assert.ok(Number.isFinite(res.moranI) && Number.isFinite(res.gearyC));
  assert.ok(Number.isFinite(res.pValue));
});

check("Moran strong cluster p-value does not cancel to exactly 0", () => {
  const g = grid(10, 1);
  const res = computeSpatialAutocorr(g.xs, g.ys, g.vals, 2);
  assert.ok(res.ok);
  assert.ok(res.pValue > 0, `p=${res.pValue}`);
  assert.ok(res.pValue < 1e-10, `p=${res.pValue}`);
});

check("Moran malformed first data row is not silently skipped as a header", () => {
  const bad = parseSpatialText("1, 2, foo\n0, 0, 1\n1, 0, 2\n2, 0, 5\n3, 0, 6\n0, 1, 1");
  assert.equal(bad.ok, false);
  const headed = parseSpatialText("x, y, value\n0, 0, 1\n1, 0, 2\n2, 0, 5\n3, 0, 6\n0, 1, 1");
  assert.ok(headed.ok);
  assert.equal(headed.xs.length, 5);
});

check("Moran point cap refuses dense-matrix blowup", () => {
  const n = 2001;
  const xs = Array.from({ length: n }, (_, i) => i % 50);
  const ys = Array.from({ length: n }, (_, i) => Math.floor(i / 50));
  const vals = Array.from({ length: n }, (_, i) => (i % 7) + 1);
  assert.equal(computeSpatialAutocorr(xs, ys, vals, 1).ok, false);
});

console.log(`sweep182 stats-c: ${passed} checks passed`);
