import assert from "node:assert/strict";
import {
  computeWlsRegression,
  parseWlsPairs,
} from "../src/stats/xy/wls-heteroscedasticity";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("noiseless line y = 3x + 2 recovers exact parameters across all weightings", () => {
  const pairs = [1, 5, 10, 50, 100].map((x) => ({ x, y: 3 * x + 2 }));
  for (const weighting of ["ols", "inv_x", "inv_x2", "inv_y2"] as const) {
    const res = computeWlsRegression({ pairs, weighting });
    assert.ok(res.ok);
    assert.ok(Math.abs(res.slope - 3) < 1e-10);
    assert.ok(Math.abs(res.intercept - 2) < 1e-10);
    assert.ok(res.meanAbsPctError !== null && res.meanAbsPctError < 1e-10);
  }
});

check("1/X^2 strictly lowers MARE vs OLS on 3-decade heteroscedastic calibration curve", () => {
  const pairs = [
    { x: 1, y: 10.2 },
    { x: 5, y: 51.0 },
    { x: 10, y: 98.5 },
    { x: 50, y: 512.0 },
    { x: 100, y: 965.0 },
    { x: 500, y: 5210.0 },
    { x: 1000, y: 10450.0 },
  ];
  const ols = computeWlsRegression({ pairs, weighting: "ols" });
  const wls = computeWlsRegression({ pairs, weighting: "inv_x2" });
  assert.ok(ols.ok && wls.ok);
  assert.ok(wls.meanAbsPctError !== null && ols.meanAbsPctError !== null);
  assert.ok(wls.meanAbsPctError < ols.meanAbsPctError);
  assert.ok(Number.isFinite(wls.seSlopeHc3) && wls.seSlopeHc3 > 0);
});

check("Koenker Breusch-Pagan detects heteroscedasticity on replicate calibration curve", () => {
  const rep = [
    { x: 1, y: 9.8 },
    { x: 1, y: 10.3 },
    { x: 5, y: 48.5 },
    { x: 5, y: 51.5 },
    { x: 10, y: 96 },
    { x: 10, y: 104 },
    { x: 50, y: 480 },
    { x: 50, y: 520 },
    { x: 100, y: 950 },
    { x: 100, y: 1050 },
    { x: 500, y: 4750 },
    { x: 500, y: 5250 },
    { x: 1000, y: 9400 },
    { x: 1000, y: 10600 },
  ];
  const wls = computeWlsRegression({ pairs: rep, weighting: "inv_x2" });
  assert.ok(wls.ok);
  assert.ok(wls.bpPValue < 0.001);
  assert.equal(wls.heteroscedastic, true);
  assert.ok(Number.isFinite(wls.seSlopeHc3) && wls.seSlopeHc3 > 0);
});

check("rejects zero/negative denominators for weighted schemes and invalid inputs", () => {
  assert.equal(
    computeWlsRegression({
      pairs: [
        { x: 0, y: 1 },
        { x: 1, y: 2 },
        { x: 2, y: 3 },
        { x: 3, y: 4 },
      ],
      weighting: "inv_x",
    }).ok,
    false,
  );
  assert.equal(
    computeWlsRegression({
      pairs: [
        { x: 1, y: 0 },
        { x: 2, y: 2 },
        { x: 3, y: 3 },
        { x: 4, y: 4 },
      ],
      weighting: "inv_y2",
    }).ok,
    false,
  );
  assert.equal(parseWlsPairs("1, 2\n3, 4\n5, 6").ok, false);
  assert.equal(parseWlsPairs("1, \n2, 3\n4, 5\n6, 7").ok, false);
});

console.log(`wls-heteroscedasticity: ${passed} passed`);
