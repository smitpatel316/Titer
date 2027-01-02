import assert from "node:assert/strict";
import { computeLordBinomialSem, parseLordBinomialText } from "../src/stats/column/lord-binomial-sem";

// Midpoint X=25, n=50 => SEM = sqrt(625/49) = 25/7
const mid = computeLordBinomialSem({ rawScore: 25, itemCount: 50, confidenceLevel: "0.95" });
assert.equal(mid.ok, true);
if (mid.ok) {
  assert.ok(Math.abs(mid.conditionalSem - 25 / 7) < 1e-12);
  assert.ok(Math.abs(mid.relativeSemRatio - 1) < 1e-12);
  assert.equal(mid.tableData.columns.length, 3);
}

// Symmetry SEM(10, 50) == SEM(40, 50)
const a = computeLordBinomialSem({ rawScore: 10, itemCount: 50, confidenceLevel: "0.95" });
const b = computeLordBinomialSem({ rawScore: 40, itemCount: 50, confidenceLevel: "0.95" });
assert.equal(a.ok, true);
assert.equal(b.ok, true);
if (a.ok && b.ok) assert.ok(Math.abs(a.conditionalSem - b.conditionalSem) < 1e-12);

// Boundary X=0 => SEM=0
const zero = computeLordBinomialSem({ rawScore: 0, itemCount: 20, confidenceLevel: "0.90" });
assert.equal(zero.ok, true);
if (zero.ok) {
  assert.equal(zero.conditionalSem, 0);
  assert.equal(zero.bandLow, 0);
}

assert.equal(parseLordBinomialText("38").ok, false);
assert.equal(computeLordBinomialSem({ rawScore: 51, itemCount: 50, confidenceLevel: "0.95" }).ok, false);
assert.equal(computeLordBinomialSem({ rawScore: 1, itemCount: 1, confidenceLevel: "0.95" }).ok, false);
assert.equal(computeLordBinomialSem({ rawScore: 10, itemCount: 20, confidenceLevel: "0.75" as never }).ok, false);
console.log("ok   lord-binomial-sem tests passed");
