/// <reference types="node" />
import assert from "node:assert/strict";
import { computeDixonQ, computeRosnerEsd, parseValuesListText } from "../src/stats/column/grubb-dixon-rosner";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Rosner ESD & Dixon Q both flag clear outlier 25.0", () => {
  const p = parseValuesListText("10, 11, 10.5, 10.2, 10.8, 10.4, 9.9, 10.1, 25.0");
  assert.ok(p.ok);
  const esd = computeRosnerEsd({ values: p.values, maxOutliers: 2 });
  assert.ok(esd.ok && esd.nOutliers === 1 && esd.outliers[0] === 25);
  const q = computeDixonQ({ values: p.values });
  assert.ok(q.ok && q.isOutlier === true && q.suspectValue === 25);
  assert.equal(computeDixonQ({ values: [1, 2] }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
