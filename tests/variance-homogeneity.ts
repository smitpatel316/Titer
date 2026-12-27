import assert from "node:assert/strict";
import {
  computeVarianceHomogeneity,
  parseLabeledGroups,
} from "../src/stats/column/variance-homogeneity";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("equal-variance shifted groups are homogeneous across BF, Levene, Bartlett", () => {
  const res = computeVarianceHomogeneity([
    { name: "A", values: [1, 2, 3, 4, 5, 6] },
    { name: "B", values: [11, 12, 13, 14, 15, 16] },
  ]);
  assert.ok(res.ok);
  assert.ok(res.brownForsytheP > 0.99);
  assert.ok(res.leveneP > 0.99);
  assert.ok(res.bartlettP !== null && res.bartlettP > 0.99);
  assert.equal(res.verdict, "Homogeneous");
  assert.ok(res.twoGroupFRatio !== null);
  assert.ok(Math.abs(res.twoGroupFRatio.ciLow * res.twoGroupFRatio.ciHigh - 1) < 1e-10);
});

check("strongly unequal-variance 3-group dataset triggers p < 0.01 across all tests", () => {
  const res = computeVarianceHomogeneity([
    { name: "Control", values: [10.1, 10.3, 9.9, 10.2, 10.0, 10.1] },
    { name: "LowDose", values: [10.0, 10.5, 9.6, 10.4, 9.8, 10.2] },
    { name: "HighDose", values: [6.0, 14.5, 8.2, 15.8, 5.5, 16.0] },
  ]);
  assert.ok(res.ok);
  assert.ok(res.brownForsytheP < 0.01);
  assert.ok(res.leveneP < 0.01);
  assert.ok(res.bartlettP !== null && res.bartlettP < 0.01);
  assert.equal(res.verdict, "Unequal variances");
  assert.equal(res.tableData.columns.join(","), "Test / Group,Statistic,df,p-value,Notes");
});

check("2-group exact F variance ratio detects 4x variance difference and guards bad input", () => {
  const res = computeVarianceHomogeneity([
    { name: "High", values: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22] },
    { name: "Low", values: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  ]);
  assert.ok(res.ok && res.twoGroupFRatio !== null);
  assert.ok(Math.abs(res.twoGroupFRatio.ratio - 4) < 1e-12);
  assert.ok(res.twoGroupFRatio.ciLow > 1);

  assert.equal(parseLabeledGroups("OnlyOne: 1, 2, 3").ok, false);
  assert.equal(parseLabeledGroups("A: 1\nB: 2, 3").ok, false);
  assert.equal(
    computeVarianceHomogeneity([
      { name: "A", values: [5, 5, 5] },
      { name: "B", values: [5, 5, 5] },
    ]).ok,
    false,
  );
});

console.log(`variance-homogeneity: ${passed} passed`);
