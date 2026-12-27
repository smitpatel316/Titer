import assert from "node:assert/strict";
import { runHotellingMahalanobis } from "../src/stats/multiple/hotelling-mahalanobis";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  
check("sweep179 D7: small-scale features invert; raw vs unit-normalized LDA weights", () => {
  const s = Math.SQRT2;
  const base = [[-s, 0], [s, 0], [0, -s], [0, s], [0, 0]];
  const tinyA = base.map(([x, y]) => [(x! + 4) * 1e-7, y! * 1e-7]);
  const tinyB = base.map(([x, y]) => [x! * 1e-7, y! * 1e-7]);
  const res = runHotellingMahalanobis(tinyA, tinyB);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.mahalanobisD2 - 16) < 1e-6);

  const unit = runHotellingMahalanobis(
    base.map(([x, y]) => [x! + 4, y!]),
    base.map(([x, y]) => [x!, y!]),
  );
  assert.ok(!("error" in unit));
  assert.ok(Math.abs(unit.features[0]!.ldaWeightRaw - 4) < 1e-9);
  assert.ok(Math.abs(unit.features[0]!.ldaWeight - 1) < 1e-9);
});

console.log(`ok   ${name}`);
  passed++;
}

check("orthogonal 2D shift with S_p = I yields exact D² = 16, T² = 40, F = 17.5", () => {
  // Centered variance of [-1, 0, 0, 0, 1] is 2/4 = 0.5; scale by sqrt(2) for variance 1.
  // Use 5 points with sum 0, sum of squares 4 (variance = 1): [-sqrt(2), 0, 0, 0, sqrt(2)]
  // Wait: to keep covariance zero across dimensions, make vectors orthogonal:
  const s = Math.SQRT2;
  const base = [
    [-s, 0],
    [s, 0],
    [0, -s],
    [0, s],
    [0, 0],
  ];
  const groupA = base.map(([x, y]) => [x! + 4, y!]);
  const groupB = base.map(([x, y]) => [x!, y!]);

  const res = runHotellingMahalanobis(groupA, groupB, { featureNames: ["X", "Y"] });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.mahalanobisD2 - 16) < 1e-9);
  assert.ok(Math.abs(res.tSquared - 40) < 1e-9);
  // F = ((5+5-2-1) / ((5+5-2)*2)) * 40 = (7/16)*40 = 17.5
  assert.ok(Math.abs(res.f - 17.5) < 1e-9);
  assert.equal(res.significant, true);
  assert.equal(res.outlierCount, 0);
});

check("Mahalanobis outlier screen catches injected multivariate extreme", () => {
  const groupA = [
    [10, 20],
    [11, 22],
    [9, 19],
    [10.5, 21],
    [9.5, 20.5],
    [10.2, 19.8],
    [9.8, 20.2],
    [10.1, 21.1],
    [9.9, 19.5],
    [50, -30],
  ];
  const groupB = [
    [18, 30],
    [19, 31],
    [17, 29],
    [18.5, 32],
    [17.5, 28],
    [18, 30.5],
    [18.2, 29.8],
    [17.8, 30.2],
    [18.1, 31.1],
    [17.9, 29.5],
  ];
  const res = runHotellingMahalanobis(groupA, groupB);
  assert.ok(!("error" in res));
  assert.ok(res.outlierCount >= 1);
});

check("refuses collinear singular covariance loudly", () => {
  const groupA = [
    [1, 2],
    [2, 4],
    [3, 6],
    [4, 8],
  ];
  const groupB = [
    [5, 10],
    [6, 12],
    [7, 14],
    [8, 16],
  ];
  assert.ok("error" in runHotellingMahalanobis(groupA, groupB));
});

console.log(`hotelling-mahalanobis: ${passed} passed`);
