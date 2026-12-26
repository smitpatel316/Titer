import assert from "node:assert/strict";
import {
  computeCorrelationMatrix,
  computePartialCorrelation,
} from "../src/stats/xy/correlation-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Pearson, Spearman, and Kendall matrices give exact 1.0 on perfect monotonic data", () => {
  const vars = [
    { name: "X", values: [1, 2, 3, 4, 5, 6] },
    { name: "Y", values: [2, 4, 6, 8, 10, 12] },
    { name: "Z", values: [12, 10, 8, 6, 4, 2] },
  ];
  for (const method of ["pearson", "spearman", "kendall"] as const) {
    const res = computeCorrelationMatrix(vars, method);
    assert.ok(!("error" in res));
    assert.ok(Math.abs(res.matrix[0]![1]!.r - 1) < 1e-9, `${method} X-Y`);
    assert.ok(Math.abs(res.matrix[0]![2]!.r - -1) < 1e-9, `${method} X-Z`);
  }
});

check("partial correlation controls confounder and refuses collinearity", () => {
  const z = [1, 2, 3, 4, 5, 6, 7, 8];
  const x = [2, 4, 6, 8, 10, 12, 14, 16];
  const y = [3, 6, 9, 12, 15, 18, 21, 24];
  assert.ok("error" in computePartialCorrelation(x, y, z));

  const pc = computePartialCorrelation(
    [1, 2, 3, 4, 5, 6, 7, 8],
    [2.1, 3.9, 6.2, 7.8, 10.1, 12.2, 13.9, 16.0],
    [5, 3, 7, 2, 8, 4, 6, 9],
  );
  assert.ok(!("error" in pc));
  assert.ok(pc.partialR > 0.99);
  assert.equal(pc.significant, true);
});

check("refuses mismatched variable lengths and <4 observations", () => {
  assert.ok(
    "error" in
      computeCorrelationMatrix([
        { name: "A", values: [1, 2, 3, 4] },
        { name: "B", values: [1, 2, 3] },
      ]),
  );
  assert.ok(
    "error" in
      computeCorrelationMatrix([
        { name: "A", values: [1, 2, 3] },
        { name: "B", values: [2, 3, 4] },
      ]),
  );
});

console.log(`\n${passed}/3 checks passed.`);
