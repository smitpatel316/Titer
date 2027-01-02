import assert from "node:assert/strict";
import { computeCohenF2LocalReg, parseCohenF2BlockText } from "../src/stats/column/cohen-f2-local-reg";

// r2A=0.20, r2AB=0.40 => deltaR2=0.20, localF2=0.20/0.60=1/3, partialR2=0.20/0.80=0.25
// pA=2, u=2, N=65 => df2=60 => F = (1/3)*60/2 = 10
const r = computeCohenF2LocalReg({ r2Reduced: 0.2, r2Full: 0.4, basePredictors: 2, addedPredictors: 2, totalN: 65 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs(r.localF2 - 1 / 3) < 1e-12);
  assert.ok(Math.abs(r.partialR2 - 0.25) < 1e-12);
  assert.ok(Math.abs(r.incrementalF - 10) < 1e-12);
  assert.equal(r.tableData.columns.length, 3);
}

assert.equal(computeCohenF2LocalReg({ r2Reduced: 0.4, r2Full: 0.3, basePredictors: 2, addedPredictors: 1, totalN: 50 }).ok, false);
assert.equal(computeCohenF2LocalReg({ r2Reduced: 0.2, r2Full: 0.3, basePredictors: 5, addedPredictors: 5, totalN: 10 }).ok, false);
assert.equal(parseCohenF2BlockText("0.2 0.3").ok, false);
console.log("ok   cohen-f2-local-reg tests passed");
