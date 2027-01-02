import assert from "node:assert/strict";
import { computeKelleyTrueScore, parseKelleyLineText } from "../src/stats/column/kelley-true-score";

const r = computeKelleyTrueScore({ observedScore: 118, groupMean: 100, groupSd: 15, reliability: 0.88, confidenceLevel: "0.95" });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs(r.regressedTrueScore - (0.88 * 118 + 0.12 * 100)) < 1e-12);
  assert.ok(Math.abs(r.sem - 15 * Math.sqrt(0.12)) < 1e-12);
  assert.ok(Math.abs(r.see - 15 * Math.sqrt(0.88 * 0.12)) < 1e-12);
  assert.ok(r.see < r.sem);
  assert.equal(r.tableData.columns.length, 3);
}

const rPerf = computeKelleyTrueScore({ observedScore: 120, groupMean: 100, groupSd: 15, reliability: 1, confidenceLevel: "0.99" });
assert.equal(rPerf.ok, true);
if (rPerf.ok) {
  assert.equal(rPerf.regressedTrueScore, 120);
  assert.equal(rPerf.see, 0);
  assert.equal(rPerf.sem, 0);
}

assert.equal(parseKelleyLineText("100 100").ok, false);
assert.equal(computeKelleyTrueScore({ observedScore: 100, groupMean: 100, groupSd: 0, reliability: 0.8, confidenceLevel: "0.95" }).ok, false);
// Sweep210: reliability = 0 is valid (T_hat = group mean, SEM = SD, SEE = 0).
const rZero = computeKelleyTrueScore({ observedScore: 118, groupMean: 100, groupSd: 15, reliability: 0, confidenceLevel: "0.95" });
assert.equal(rZero.ok, true);
if (rZero.ok) { assert.equal(rZero.regressedTrueScore, 100); assert.equal(rZero.sem, 15); assert.equal(rZero.see, 0); }
assert.equal(computeKelleyTrueScore({ observedScore: 100, groupMean: 100, groupSd: 10, reliability: 0.8, confidenceLevel: "0.80" as never }).ok, false);
console.log("ok   kelley-true-score tests passed");
