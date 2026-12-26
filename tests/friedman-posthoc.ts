import assert from "node:assert/strict";
import { runFriedmanPostHoc } from "../src/stats/column/friedman-posthoc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Friedman detects perfect rank concordance with Kendall's W=1", () => {
  const mat = [
    [1, 3, 5],
    [2, 4, 6],
    [1, 2, 5],
    [2, 5, 7],
    [3, 4, 8],
    [1, 3, 6],
  ];
  const res = runFriedmanPostHoc(mat, { conditionNames: ["Pre", "Mid", "Post"] });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.chi2 - 12) < 1e-9);
  assert.ok(Math.abs(res.kendallsW - 1) < 1e-9);
  assert.ok(res.pValue < 0.005);
  assert.equal(res.significant, true);
  assert.equal(res.pairwise.length, 3);
  assert.equal(res.table.columns.length, 6);
});

check("handles all-tied rows and refuses invalid dimensions loudly", () => {
  const tied = runFriedmanPostHoc([
    [5, 5, 5],
    [2, 2, 2],
  ]);
  assert.ok(!("error" in tied));
  assert.equal(tied.chi2, 0);
  assert.equal(tied.pValue, 1);

  assert.ok("error" in runFriedmanPostHoc([[1, 2], [3, 4]]));
  assert.ok("error" in runFriedmanPostHoc([[1, 2, 3]]));
  assert.ok("error" in runFriedmanPostHoc([[1, 2, 3], [1, 2]]));
});

console.log(`\n${passed}/2 checks passed.`);
