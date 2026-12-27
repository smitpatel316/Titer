import assert from "node:assert/strict";
import { fitPlsRegression, parsePlsTable } from "../src/stats/multiple/pls-regression-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("collinear latent factor achieves R2Y > 0.95, Q2 > 0.90, and mean(VIP^2) === 1", () => {
  const xMatrix = [
    [1, 2.1, 3.4], [2, 4.0, 1.2], [3, 5.9, 4.8], [4, 8.2, 2.1],
    [5, 9.8, 0.9], [6, 12.1, 4.1], [7, 14.0, 1.7], [8, 15.9, 3.9],
  ];
  const y = [10.2, 20.1, 29.8, 40.3, 49.9, 60.2, 69.7, 80.1];
  const res = fitPlsRegression({ xMatrix, y, varNames: ["X1", "X2", "Noise"], nComp: 1 });
  assert.ok(res.ok);
  assert.ok(res.r2Y > 0.95);
  assert.ok(res.q2Loo > 0.9);
  const meanVip2 = res.vips.reduce((a, v) => a + v * v, 0) / res.vips.length;
  assert.ok(Math.abs(meanVip2 - 1) < 1e-12);
  assert.ok(res.vips[0] > 1 && res.vips[1] > 1);
  assert.ok(res.vips[2] < 0.8);
});

check("2-component fit keeps exact mean(VIP^2) === 1", () => {
  const xMatrix = [
    [1, 2, 0.5], [2, 1, 2.0], [3, 4, 1.5], [4, 3, 4.0],
    [5, 6, 2.5], [6, 5, 5.0], [7, 8, 3.5], [8, 7, 6.0],
  ];
  const y = xMatrix.map((r) => 2 * r[0] + r[1] - 0.5 * r[2]);
  const res = fitPlsRegression({ xMatrix, y, nComp: 2 });
  assert.ok(res.ok);
  const meanVip2 = res.vips.reduce((a, v) => a + v * v, 0) / res.vips.length;
  assert.ok(Math.abs(meanVip2 - 1) < 1e-12);
  assert.ok(res.r2Y > 0.99);
});

check("rejects invalid component count, <5 rows, and bad text", () => {
  const x = [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6]];
  const y = [1, 2, 3, 4, 5];
  assert.equal(fitPlsRegression({ xMatrix: x, y, nComp: 0 }).ok, false);
  assert.equal(fitPlsRegression({ xMatrix: x, y, nComp: 3 }).ok, false);
  assert.equal(fitPlsRegression({ xMatrix: x.slice(0, 4), y: y.slice(0, 4), nComp: 1 }).ok, false);
  assert.equal(parsePlsTable("").ok, false);
});

console.log(`pls-regression-suite: ${passed} passed`);
