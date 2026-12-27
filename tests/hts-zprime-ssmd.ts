import assert from "node:assert/strict";
import { computeHitCalling, computeSsmd, computeZPrime } from "../src/lib/hts-zprime-ssmd";

let passed = 0;

// 1. Exact Z', S/B, S/N, SW and grade
const z = computeZPrime([102, 98, 100, 101, 99], [11, 9, 10, 12, 8]);
assert.equal(z.ok, true);
if (z.ok) {
  const expectedSd = Math.sqrt(2.5);
  const expectedZ = 1 - (3 * (expectedSd + expectedSd)) / 90;
  assert.ok(Math.abs(z.zPrime - expectedZ) < 1e-9);
  assert.ok(z.sToB !== null && Math.abs(z.sToB - 10) < 1e-9);
  assert.ok(Math.abs(z.sToN - 90 / expectedSd) < 1e-9);
  assert.equal(z.grade, "Excellent (≥0.5)");
}
passed++;

// 2. Exact SSMD and classification
const s = computeSsmd([102, 98, 100, 101, 99], [11, 9, 10, 12, 8]);
assert.equal(s.ok, true);
if (s.ok) {
  const expectedSsmd = 90 / Math.sqrt(5);
  assert.ok(Math.abs(s.ssmd - expectedSsmd) < 1e-9);
  assert.equal(s.grade, "Extremely Strong");
}
passed++;

// 3. Classical & robust MAD hit calling + strict rejections
const h = computeHitCalling([10, 11, 9, 12, 10, 8, 11, 10, 42, 55], 3, "high");
assert.equal(h.ok, true);
if (h.ok) {
  assert.equal(h.robustHits, 2);
  assert.ok(Math.abs(h.robustRatePct - 20) < 1e-9);
  assert.equal(h.classicalHits, 0);
}
assert.equal(computeZPrime([10, 10], [1, 1]).ok, false);
assert.equal(computeZPrime([10, 10, 10], [1, 2, 3]).ok, false);
assert.equal(computeHitCalling([1, 2, 3], 0, "high").ok, false);
passed++;

console.log(`hts-zprime-ssmd: ${passed}/3 checks passed`);
