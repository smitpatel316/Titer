import assert from "node:assert/strict";
import { normalQuantile } from "../src/stats/distributions";
import { computeReferenceIntervals } from "../src/stats/column/reference-intervals";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("n=125 normal quantile grid yields parametric ≈ [70.9, 129.1] and exact binomial 90% CIs", () => {
  const vals = Array.from({ length: 125 }, (_, i) => 100 + 15 * normalQuantile((i + 0.5) / 125));
  const res = computeReferenceIntervals(vals);
  assert.ok(!("error" in res));
  assert.equal(res.nUsed, 125);
  assert.equal(res.dixon.lowSuspect, false);
  assert.equal(res.dixon.highSuspect, false);
  assert.ok(Math.abs(res.parametric.lower.value - 70.9) < 1.2);
  assert.ok(Math.abs(res.parametric.upper.value - 129.1) < 1.2);
  assert.ok(res.nonparametric.lower.ciLow !== null && res.nonparametric.lower.ciHigh !== null);
  assert.ok(res.nonparametric.lower.ciLow <= res.nonparametric.lower.value);
  assert.ok(res.nonparametric.lower.value <= res.nonparametric.lower.ciHigh);
  assert.ok(res.nonparametric.upper.ciLow !== null && res.nonparametric.upper.ciHigh !== null);
  assert.ok(res.nonparametric.upper.ciLow <= res.nonparametric.upper.value);
  assert.ok(res.nonparametric.upper.value <= res.nonparametric.upper.ciHigh);
});

check("right-skewed log-normal sample finds Box-Cox λ ≈ 0 and positive lower limit", () => {
  const vals = Array.from({ length: 130 }, (_, i) => Math.exp(2 + 0.7 * normalQuantile((i + 0.5) / 130)));
  const res = computeReferenceIntervals(vals);
  assert.ok(!("error" in res));
  assert.ok(res.boxCox !== null);
  assert.ok(Math.abs(res.boxCox.lambda ?? 99) < 0.15);
  assert.ok(res.boxCox.lower.value > 0);
  assert.ok(res.boxCox.lower.value > res.parametric.lower.value);
});

check("Dixon-Reed detects injected high extreme and optionally excludes it", () => {
  const base = Array.from({ length: 30 }, (_, i) => 50 + i * 0.5);
  const withOutlier = [...base, 999];
  const flagged = computeReferenceIntervals(withOutlier);
  assert.ok(!("error" in flagged));
  assert.equal(flagged.dixon.highSuspect, true);
  assert.equal(flagged.nUsed, 31);

  const cleaned = computeReferenceIntervals(withOutlier, { excludeDixonOutliers: true });
  assert.ok(!("error" in cleaned));
  assert.equal(cleaned.nUsed, 30);
  assert.deepEqual(cleaned.excludedValues, [999]);
});

check("n < 20 refuses and n = 30 omits nonparametric CI with CLSI warning", () => {
  const tooSmall = computeReferenceIntervals([1, 2, 3, 4, 5]);
  assert.ok("error" in tooSmall);

  const n30 = Array.from({ length: 30 }, (_, i) => 10 + i);
  const res = computeReferenceIntervals(n30);
  assert.ok(!("error" in res));
  assert.equal(res.nonparametric.lower.ciLow, null);
  assert.equal(res.nonparametric.upper.ciHigh, null);
  assert.ok(res.warnings.some((w) => w.includes("n < 120")));
});

check("sweep179 C7/C17: iterative Dixon-Reed and unattainable exact CI note", () => {
  const base = Array.from({ length: 30 }, (_, i) => 50 + i * 0.5);
  const cleaned = computeReferenceIntervals([...base, 200, 999], { excludeDixonOutliers: true });
  assert.ok(!("error" in cleaned));
  assert.deepEqual(
    [...cleaned.excludedValues].sort((a, b) => a - b),
    [200, 999],
  );
  assert.equal(cleaned.nUsed, 30);

  const unattainable = computeReferenceIntervals(
    Array.from({ length: 120 }, (_, i) => i + 1),
    { ciLevel: 0.99 },
  );
  assert.ok(!("error" in unattainable));
  assert.equal(unattainable.nonparametric.lower.ciLow, null);
  assert.ok(unattainable.nonparametric.note.includes("unavailable"));
});

console.log(`reference-intervals: ${passed} passed`);
