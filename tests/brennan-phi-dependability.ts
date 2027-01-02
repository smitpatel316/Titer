import assert from "node:assert/strict";
import { computeBrennanPhiDependability, parseBrennanGStudyText } from "../src/stats/column/brennan-phi-dependability";

// varP=2.4, varI=0.8, varR=3.6, n'=10, offset=0 => relErr=0.36, absErr=0.44
// E*rho^2 = 2.4 / 2.76 = 20/23, Phi = 2.4 / 2.84 = 60/71, Phi(0) == Phi
const r = computeBrennanPhiDependability({ varPerson: 2.4, varItem: 0.8, varResidual: 3.6, dStudyItems: 10, cutOffset: 0 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs(r.gCoeffErho2 - 2.4 / 2.76) < 1e-12);
  assert.ok(Math.abs(r.phiDependability - 2.4 / 2.84) < 1e-12);
  assert.ok(Math.abs(r.phiLambda - r.phiDependability) < 1e-12);
  assert.ok(r.gCoeffErho2 > r.phiDependability);
  assert.equal(r.tableData.columns.length, 3);
}

// Non-zero cut offset raises Phi(lambda) above Phi
const rCut = computeBrennanPhiDependability({ varPerson: 2.4, varItem: 0.8, varResidual: 3.6, dStudyItems: 10, cutOffset: 1.5 });
assert.equal(rCut.ok, true);
if (rCut.ok) assert.ok(rCut.phiLambda > rCut.phiDependability);

assert.equal(parseBrennanGStudyText("2.4 0.8").ok, false);
assert.equal(computeBrennanPhiDependability({ varPerson: 0, varItem: 0, varResidual: 0, dStudyItems: 10, cutOffset: 0 }).ok, false);
assert.equal(computeBrennanPhiDependability({ varPerson: 2, varItem: 0.5, varResidual: 1, dStudyItems: 0, cutOffset: 0 }).ok, false);
console.log("ok   brennan-phi-dependability tests passed");
