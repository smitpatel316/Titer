import assert from "node:assert/strict";
import { computeClarkEvans } from "../src/stats/column/clark-evans-nn-index";

// Classical CSR: n=100, A=100 -> rho=1, r_E = 0.5 -> r_O = 0.5 gives R=1, z=0, p=1
const csr = computeClarkEvans({ meanObservedDist: 0.5, pointCount: 100, studyArea: 100, perimeter: 0 });
assert.equal(csr.ok, true);
if (csr.ok) {
  assert.ok(Math.abs(csr.clarkEvansR - 1) < 1e-12);
  assert.ok(Math.abs(csr.zScore) < 1e-12);
  assert.ok(Math.abs(csr.twoSidedP - 1) < 1e-6);
  assert.equal(csr.tableData.columns.length, 3);
}

// Donnelly edge correction increases r_E slightly when perimeter > 0
const don = computeClarkEvans({ meanObservedDist: 0.5, pointCount: 100, studyArea: 100, perimeter: 40 });
assert.equal(don.ok, true);
if (don.ok) {
  assert.equal(don.edgeCorrected, true);
  assert.ok(don.expectedCsrDist > 0.5);
}

// Sweep210: meanObservedDist=0 (R=0) and pointCount 2-3 now compute.
const zeroDist = computeClarkEvans({ meanObservedDist: 0, pointCount: 100, studyArea: 100, perimeter: 0 });
assert.equal(zeroDist.ok, true);
if (zeroDist.ok) assert.equal(zeroDist.clarkEvansR, 0);
assert.equal(computeClarkEvans({ meanObservedDist: 1, pointCount: 3, studyArea: 100, perimeter: 0 }).ok, true);
console.log("ok   clark-evans-nn-index tests passed");
