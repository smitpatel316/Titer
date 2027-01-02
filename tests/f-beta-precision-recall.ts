import assert from "node:assert/strict";
import { computeFBetaScore } from "../src/stats/column/f-beta-precision-recall";

// TP=80, FP=20 (PPV=0.8), FN=0 (TPR=1.0), TN=100 (TNR=100/120)
// F_2 = (5*80)/(5*80 + 0 + 20) = 400/420
const r = computeFBetaScore({ tp: 80, fp: 20, fn: 0, tn: 100, beta: 2 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs((r.precision as number) - 0.8) < 1e-12);
  assert.ok(Math.abs((r.recall as number) - 1.0) < 1e-12);
  assert.ok(Math.abs(r.fBeta - 400 / 420) < 1e-12);
  assert.ok(Math.abs(r.f1 - 160 / 180) < 1e-12);
  assert.equal(r.tableData.columns.length, 3);
}

// Overflow-safe extreme counts
const huge = computeFBetaScore({ tp: 8e200, fp: 2e200, fn: 0, tn: 1e201, beta: 2 });
assert.equal(huge.ok, true);
if (huge.ok) assert.ok(Math.abs(huge.fBeta - 400 / 420) < 1e-12);

// Sweep210: TP=0/FP=0 defines F=0 with null precision, not an error.
const zeroTp = computeFBetaScore({ tp: 0, fp: 0, fn: 5, tn: 10, beta: 1 });
assert.equal(zeroTp.ok, true);
if (zeroTp.ok) { assert.equal(zeroTp.fBeta, 0); assert.equal(zeroTp.precision, null); assert.equal(zeroTp.recall, 0); }
assert.equal(computeFBetaScore({ tp: 10, fp: 2, fn: 3, tn: 10, beta: 0 }).ok, false);
console.log("ok   f-beta-precision-recall tests passed");
