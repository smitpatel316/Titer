import assert from "node:assert/strict";
import { computeToleranceIntervals } from "../src/stats/column/tolerance-intervals";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("sweep179 D10: Wilks min-n beyond old 1e6 cap; percent labels not rounded to 100%", () => {
  const vals = [97, 98, 98, 99, 100, 100, 101, 102, 102, 103];
  const extreme = computeToleranceIntervals(vals, {
    coverageP: 0.99999,
    confidence: 0.99999,
    sided: "two-sided",
  });
  assert.ok(!("error" in extreme));
  assert.ok(extreme.npMinN > 1_000_000);

  const res = computeToleranceIntervals(vals, { coverageP: 0.995, confidence: 0.95 });
  assert.ok(!("error" in res));
  assert.ok(res.table.rows[0]!.some((c) => c?.includes("99.5%")));
});

check("two-sided n=10 95%/95% matches ISO 16269-6 k2 ≈ 3.379 and Wilks n_min = 93", () => {
  const vals = [97, 98, 98, 99, 100, 100, 101, 102, 102, 103];
  const res = computeToleranceIntervals(vals, { coverageP: 0.95, confidence: 0.95, sided: "two-sided" });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.mean - 100) < 1e-12);
  assert.ok(Math.abs(res.sd - 2) < 1e-12);
  assert.ok(Math.abs(res.kFactor - 3.379) < 0.01);
  assert.equal(res.npMinN, 93);
  assert.equal(res.npAchieved, false);
});

check("one-sided n=10 95%/95% matches exact noncentral-t k1 ≈ 2.911 and Wilks n_min = 59", () => {
  const vals = [97, 98, 98, 99, 100, 100, 101, 102, 102, 103];
  const res = computeToleranceIntervals(vals, { coverageP: 0.95, confidence: 0.95, sided: "upper" });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.kFactor - 2.911) < 0.01);
  assert.equal(res.npMinN, 59);
  assert.equal(res.paramLower, null);
  assert.ok(res.paramUpper !== null && res.paramUpper > 105);
});

check("n=100 achieves nonparametric 95%/95% and invalid inputs fail loudly", () => {
  const big = Array.from({ length: 100 }, (_, i) => i + 1);
  const res = computeToleranceIntervals(big, { coverageP: 0.95, confidence: 0.95, sided: "two-sided" });
  assert.ok(!("error" in res));
  assert.equal(res.npAchieved, true);
  // At n=100, 95%/95% two-sided, min/max is still required (trimming
  // to ranks 2..99 drops confidence below 0.95); trimming kicks in
  // only at larger n.
  assert.equal(res.npLower, 1);
  assert.equal(res.npUpper, 100);
  assert.ok(res.npAchievedConfidence >= 0.95);
  const huge = Array.from({ length: 400 }, (_, i) => i + 1);
  const trimmed = computeToleranceIntervals(huge, { coverageP: 0.95, confidence: 0.95, sided: "two-sided" });
  assert.ok(!("error" in trimmed));
  assert.ok(trimmed.npLower !== null && trimmed.npLower > 1);
  assert.ok(trimmed.npUpper !== null && trimmed.npUpper < 400);
  assert.ok(trimmed.npAchievedConfidence >= 0.95);

  assert.ok("error" in computeToleranceIntervals([1, 2]));
  assert.ok("error" in computeToleranceIntervals([5, 5, 5, 5]));
});

console.log(`tolerance-intervals: ${passed} passed`);
