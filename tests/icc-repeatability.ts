import assert from "node:assert/strict";
import { runIccRepeatability } from "../src/stats/column/icc-repeatability";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  
check("sweep179 D2: degenerate negative-ICC matrix is clamped, never Excellent; identical matrix errors", () => {
  const res = runIccRepeatability([[1, 3], [3, 1], [2, 2], [1, 3], [3, 1]]);
  assert.ok(!("error" in res));
  for (const e of Object.values(res.models)) {
    assert.ok(e.icc >= -1 && e.icc <= 1, `${e.model} icc ${e.icc}`);
    assert.ok(e.ciLow <= e.icc && e.icc <= e.ciHigh, `${e.model} CI contains icc`);
    assert.notEqual(e.grade, "Excellent");
  }
  assert.equal(res.models["ICC(A,k)"].icc, -1);
  assert.ok(res.warnings.length >= 1);
  assert.ok("error" in runIccRepeatability([[2, 2], [2, 2], [2, 2]]));
});

console.log(`ok   ${name}`);
  passed++;
}

check("Shrout & Fleiss (1979) 6x4 benchmark matches all 5 published ICC values", () => {
  const mat = [
    [9, 2, 5, 8],
    [6, 1, 3, 2],
    [8, 4, 6, 8],
    [7, 1, 2, 6],
    [10, 5, 6, 9],
    [6, 2, 4, 7],
  ];
  const res = runIccRepeatability(mat);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.models["ICC(1)"].icc - 0.166) < 0.002);
  assert.ok(Math.abs(res.models["ICC(C,1)"].icc - 0.715) < 0.002);
  assert.ok(Math.abs(res.models["ICC(C,k)"].icc - 0.909) < 0.002);
  assert.ok(Math.abs(res.models["ICC(A,1)"].icc - 0.290) < 0.002);
  assert.ok(Math.abs(res.models["ICC(A,k)"].icc - 0.620) < 0.002);
  for (const entry of Object.values(res.models)) {
    assert.ok(entry.ciLow <= entry.icc + 1e-9 && entry.icc <= entry.ciHigh + 1e-9);
  }
});

check("additive rater bias yields ICC(C,1) = 1.0 but ICC(A,1) < 1.0 and exact MDC95", () => {
  const biased = [
    [1, 11],
    [2, 12],
    [3, 13],
    [4, 14],
    [5, 15],
  ];
  const res = runIccRepeatability(biased);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.models["ICC(C,1)"].icc - 1.0) < 1e-12);
  assert.ok(res.models["ICC(A,1)"].icc < 0.1);
  assert.ok(Math.abs(res.mdc95) < 1e-12);
});

check("refuses fewer than 3 subjects or fewer than 2 raters", () => {
  assert.ok("error" in runIccRepeatability([[1, 2], [3, 4]]));
  assert.ok("error" in runIccRepeatability([[1], [2], [3]]));
});

console.log(`icc-repeatability: ${passed} passed`);
