/// <reference types="node" />
import assert from "node:assert/strict";
import { computeFleissKappa, parseFleissMatrixText } from "../src/stats/column/fleiss-kappa-rater";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("perfect agreement gives Fleiss kappa = 1 and Almost Perfect band", () => {
  const res = computeFleissKappa({
    counts: [
      [5, 0, 0],
      [0, 5, 0],
      [0, 0, 5],
      [5, 0, 0],
    ],
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.kappa - 1) < 1e-12);
  assert.equal(res.band, "Almost Perfect");
  assert.ok(res.pValue < 0.01);
});

check("header parsing and uneven rater-sum rejection", () => {
  const parsed = parseFleissMatrixText("Cat1,Cat2,Cat3\n0,0,5\n1,4,0\n0,5,0\n4,1,0");
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.categoryNames, ["Cat1", "Cat2", "Cat3"]);
  const res = computeFleissKappa({ counts: parsed.counts, categoryNames: parsed.categoryNames });
  assert.ok(res.ok && res.kappa > 0.5);

  const uneven = computeFleissKappa({ counts: [[2, 3], [1, 3]] });
  assert.ok(!uneven.ok && uneven.error.includes("match row 1"));

  assert.ok(!parseFleissMatrixText("NaN,2\n1,2").ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
