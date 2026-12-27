import assert from "node:assert/strict";
import {
  computeAutocorrelation,
  computePacfFromAcf,
  parseNumericSeries,
} from "../src/stats/column/autocorrelation-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("smooth sinusoidal series shows strong positive autocorrelation", () => {
  const series = [1.0, 1.9, 2.7, 3.4, 3.9, 4.2, 4.3, 4.1, 3.6, 2.9, 2.1, 1.3, 0.7, 0.3, 0.2, 0.5];
  const res = computeAutocorrelation({ series, maxLag: 5 });
  assert.ok(res.ok);
  assert.ok(res.lags[0].acf > 0.7);
  assert.ok(res.durbinWatson < 0.6);
  assert.ok(res.pLjungBox < 0.001);
  assert.equal(res.verdict, "Positive autocorrelation");
});

check("alternating series yields negative r1 and Durbin-Watson > 3.5", () => {
  const series = [-1, 1, -1, 1, -1, 1, -1, 1, -1, 1, -1, 1];
  const res = computeAutocorrelation({ series, maxLag: 3 });
  assert.ok(res.ok);
  assert.ok(res.lags[0].acf < -0.8);
  assert.ok(res.durbinWatson > 3.5);
  assert.equal(res.verdict, "Negative autocorrelation");
});

check("Levinson-Durbin PACF recovers AR(1) cutoff and guards invalid inputs", () => {
  const ar1Acf = [1, 2, 3, 4, 5].map((k) => Math.pow(0.8, k));
  const pacf = computePacfFromAcf(ar1Acf);
  assert.ok(Math.abs(pacf[0] - 0.8) < 1e-12);
  assert.ok(Math.abs(pacf[1]) < 1e-12);
  assert.ok(Math.abs(pacf[2]) < 1e-12);

  assert.equal(parseNumericSeries("").ok, false);
  assert.equal(parseNumericSeries("1, 2, 3, 4, 5").ok, false);
  assert.equal(computeAutocorrelation({ series: [5, 5, 5, 5, 5, 5, 5] }).ok, false);
  assert.equal(computeAutocorrelation({ series: [1, 2, 3, 4, 5, 6], maxLag: 5 }).ok, false);
});

console.log(`autocorrelation-suite: ${passed} passed`);
