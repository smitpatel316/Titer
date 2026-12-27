import assert from "node:assert/strict";
import {
  computeDemingRegression,
  parseDemingPairs,
} from "../src/stats/xy/deming-method-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("noiseless positive line y = 2x + 3 recovers exact slope, intercept, and zero RMSE", () => {
  const pairs = [1, 2, 3, 4, 5, 6].map((x) => ({ x, y: 2 * x + 3 }));
  const res = computeDemingRegression({ pairs, errorRatioLambda: 1 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.slope - 2) < 1e-10);
  assert.ok(Math.abs(res.intercept - 3) < 1e-10);
  assert.ok(res.orthogonalRmse < 1e-10);
});

check("negative slope y = -1.5x + 10 recovers exact negative slope (+sqrt regression check)", () => {
  const pairs = [2, 4, 6, 8, 10, 12].map((x) => ({ x, y: -1.5 * x + 10 }));
  const res = computeDemingRegression({ pairs, errorRatioLambda: 1 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.slope - -1.5) < 1e-10);
  assert.ok(Math.abs(res.intercept - 10) < 1e-10);
  assert.ok(res.pearsonR < -0.999999);
});

check("lambda=1e6 converges to OLS while lambda=1 corrects attenuation bias", () => {
  const pairs = [
    { x: 10, y: 12 },
    { x: 20, y: 18 },
    { x: 30, y: 33 },
    { x: 40, y: 38 },
    { x: 50, y: 54 },
    { x: 60, y: 57 },
    { x: 70, y: 74 },
  ];
  const highLam = computeDemingRegression({ pairs, errorRatioLambda: 1e6 });
  const unitLam = computeDemingRegression({ pairs, errorRatioLambda: 1 });
  assert.ok(highLam.ok && unitLam.ok);
  assert.ok(Math.abs(highLam.slope - highLam.olsSlope) < 1e-5);
  assert.ok(Math.abs(unitLam.slope) > Math.abs(unitLam.olsSlope));
});

check("proportional and constant bias detected on y ≈ 1.25x + 5; invalid inputs rejected", () => {
  const pairs = [10, 20, 30, 40, 50, 60, 70, 80].map((x, i) => ({
    x,
    y: 1.25 * x + 5 + (i % 2 === 0 ? 0.3 : -0.3),
  }));
  const res = computeDemingRegression({ pairs, errorRatioLambda: 1 });
  assert.ok(res.ok);
  assert.equal(res.proportionalBiasDetected, true);
  assert.equal(res.constantBiasDetected, true);
  assert.equal(res.tableData.columns.join(","), "Parameter,Estimate,Jackknife SE,CI Low,CI High,Verdict");

  assert.equal(parseDemingPairs("1, 2\n3, 4\n5, 6").ok, false);
  assert.equal(parseDemingPairs("1, 2\n3, \n5, 6\n7, 8").ok, false);
  assert.equal(computeDemingRegression({ pairs, errorRatioLambda: 0 }).ok, false);
  assert.equal(
    computeDemingRegression({
      pairs: [
        { x: 5, y: 1 },
        { x: 5, y: 2 },
        { x: 5, y: 3 },
        { x: 5, y: 4 },
      ],
    }).ok,
    false,
  );
});

console.log(`deming-method-suite: ${passed} passed`);
