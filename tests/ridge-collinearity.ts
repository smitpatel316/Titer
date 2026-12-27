import assert from "node:assert/strict";
import {
  computeRidgeCollinearity,
  parseMultipleRegressionTable,
} from "../src/stats/multiple/ridge-collinearity";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("orthogonal predictors yield VIF=1, cond=1, and lambda=0 matches exact OLS", () => {
  const x = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
    [2, 0],
    [-2, 0],
    [0, 2],
    [0, -2],
  ];
  const y = x.map(([x1, x2]) => 1 + 2 * x1 - 3 * x2);
  const res = computeRidgeCollinearity({ y, x, lambda: 0 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.maxVif - 1) < 1e-10);
  assert.ok(Math.abs(res.conditionNumber - 1) < 1e-10);
  assert.ok(Math.abs(res.intercept - 1) < 1e-10);
  assert.ok(Math.abs(res.features[0].ridgeCoef - 2) < 1e-10);
  assert.ok(Math.abs(res.features[1].ridgeCoef - -3) < 1e-10);
});

check("collinear predictors trigger VIF>50, cond>10, and ridge shrinks coefficient norm", () => {
  const parsed = parseMultipleRegressionTable(
    [
      "y, x1, x2, x3",
      "3.2, 1.0, 1.04, 1",
      "4.9, 2.0, 1.97, -1",
      "7.1, 3.0, 3.06, 1",
      "8.8, 4.0, 3.92, -1",
      "11.2, 5.0, 5.05, 1",
      "12.9, 6.0, 5.95, -1",
      "15.1, 7.0, 7.08, 1",
      "16.8, 8.0, 7.93, -1",
      "19.3, 9.0, 9.02, 1",
      "20.7, 10.0, 10.07, -1",
    ].join("\n"),
  );
  assert.ok(parsed.ok);
  const res = computeRidgeCollinearity({ y: parsed.y, x: parsed.x, lambda: 5 });
  assert.ok(res.ok);
  assert.ok(res.maxVif > 50);
  assert.ok(res.conditionNumber > 10);
  const normRidge = Math.hypot(...res.features.map((f) => f.ridgeStdCoef));
  const normOls = Math.hypot(...res.features.map((f) => f.olsStdCoef));
  assert.ok(normRidge < normOls);
});

check("rejects n < p+2, <2 predictors, zero variance, negative lambda, and blank input", () => {
  assert.equal(parseMultipleRegressionTable("").ok, false);
  assert.equal(parseMultipleRegressionTable("1, 2\n3, 4\n5, 6\n7, 8").ok, false);
  assert.equal(
    computeRidgeCollinearity({
      y: [1, 2, 3],
      x: [
        [1, 2],
        [2, 3],
        [3, 4],
      ],
    }).ok,
    false,
  );
  assert.equal(
    computeRidgeCollinearity({
      y: [1, 2, 3, 4, 5],
      x: [
        [1, 5],
        [2, 5],
        [3, 5],
        [4, 5],
        [5, 5],
      ],
    }).ok,
    false,
  );
  assert.equal(
    computeRidgeCollinearity({
      y: [1, 2, 3, 4, 5],
      x: [
        [1, 1],
        [2, -1],
        [3, 1],
        [4, -1],
        [5, 1],
      ],
      lambda: -1,
    }).ok,
    false,
  );
});

console.log(`ridge-collinearity: ${passed} passed`);
