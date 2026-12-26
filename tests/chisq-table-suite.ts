import assert from "node:assert/strict";
import {
  analyzeContingencyTable,
  runGoodnessOfFit,
} from "../src/stats/contingency/chisq-table-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("R×C contingency computes Pearson χ², G-test, Cramér's V, and adjusted residuals", () => {
  const res = analyzeContingencyTable([
    [30, 10, 5],
    [10, 20, 25],
    [5, 15, 30],
  ]);
  assert.ok(!("error" in res));
  assert.equal(res.df, 4);
  assert.ok(res.chi2 > 40);
  assert.ok(res.gStat > 40);
  assert.ok(res.cramersV > 0.35);
  assert.ok(res.pValue < 0.0001);
  assert.equal(res.significant, true);
  assert.equal(res.table.columns.length, 4);
});

check("Goodness-of-fit normalizes Mendelian weights and refuses invalid inputs", () => {
  const gof = runGoodnessOfFit([92, 28, 30, 10], [9, 3, 3, 1]);
  assert.ok(!("error" in gof));
  assert.equal(gof.df, 3);
  assert.ok(gof.pValue > 0.8);
  assert.equal(gof.significant, false);

  assert.ok("error" in analyzeContingencyTable([[1, 0], [2, 0]]));
  assert.ok("error" in runGoodnessOfFit([10, 10], [1, 0]));
});

console.log(`\n${passed}/2 checks passed.`);
