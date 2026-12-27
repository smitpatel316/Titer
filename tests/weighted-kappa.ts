import assert from "node:assert/strict";
import {
  computeWeightedKappa,
  parseConfusionMatrix,
} from "../src/stats/contingency/weighted-kappa";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("perfect diagonal matrix yields kappa=1, AC1=1, PABAK=1, SE=0", () => {
  const res = computeWeightedKappa({
    matrix: [
      [15, 0, 0],
      [0, 20, 0],
      [0, 0, 10],
    ],
    weighting: "quadratic",
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.kappa - 1) < 1e-12);
  assert.ok(Math.abs(res.gwetAc - 1) < 1e-12);
  assert.ok(Math.abs(res.pabak - 1) < 1e-12);
  assert.ok(res.se < 1e-12);
  assert.equal(res.grade, "Almost Perfect");
});

check("classic kappa paradox [[90,5],[5,0]] gives low kappa vs high Gwet AC1 and PABAK", () => {
  const res = computeWeightedKappa({
    matrix: [
      [90, 5],
      [5, 0],
    ],
    weighting: "unweighted",
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.kappa - -1 / 19) < 1e-12);
  assert.ok(Math.abs(res.gwetAc - (0.9 - 0.095) / (1 - 0.095)) < 1e-12);
  assert.ok(Math.abs(res.pabak - 0.8) < 1e-12);
  assert.equal(res.grade, "Poor");
});

check("ordinal 3x3 matrix obeys quadratic > linear > unweighted with valid CIs", () => {
  const matrix = [
    [25, 4, 0],
    [3, 22, 3],
    [0, 2, 21],
  ];
  const u = computeWeightedKappa({ matrix, weighting: "unweighted" });
  const l = computeWeightedKappa({ matrix, weighting: "linear" });
  const q = computeWeightedKappa({ matrix, weighting: "quadratic" });
  assert.ok(u.ok && l.ok && q.ok);
  assert.ok(q.kappa > l.kappa && l.kappa > u.kappa);
  assert.ok(q.ciLow < q.kappa && q.kappa < q.ciHigh);
  assert.ok(q.pValue < 0.001);
  assert.equal(q.tableData.columns.join(","), "Metric,Value,Notes");
});

check("parser and solver reject non-square, negative, empty, and N<2 inputs", () => {
  assert.equal(parseConfusionMatrix("").ok, false);
  assert.equal(parseConfusionMatrix("10, 2\n3").ok, false);
  assert.equal(parseConfusionMatrix("10, -1\n2, 5").ok, false);
  assert.equal(computeWeightedKappa({ matrix: [[1, 0], [0, 0]] }).ok, false);
  assert.equal(computeWeightedKappa({ matrix: [[5, 1], [1, 5]], alpha: 1 }).ok, false);
});

console.log(`weighted-kappa: ${passed} passed`);
