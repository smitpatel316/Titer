import assert from "node:assert/strict";
import { computeNonparamTost, parseNumberSeries } from "../src/stats/column/nonparam-equivalence-tost";

// 1. Clearly equivalent distributions pass TOST
const eq = computeNonparamTost({
  groupA: [10.0, 10.1, 9.9, 10.2, 10.0, 9.8, 10.1, 9.9],
  groupB: [10.1, 10.0, 10.2, 9.9, 10.1, 10.0, 10.0, 9.9],
  margin: 0.5,
});
assert.equal(eq.ok, true);
assert.equal(eq.equivalent, true);
assert.ok(eq.pTost < 0.01);
assert.ok(eq.ciLow > -0.5 && eq.ciHigh < 0.5);

// 2. Shifted distributions fail TOST
const diff = computeNonparamTost({
  groupA: [10.0, 10.1, 9.9, 10.2, 10.0, 9.8],
  groupB: [11.0, 11.1, 10.9, 11.2, 11.0, 10.8],
  margin: 0.5,
});
assert.equal(diff.ok, true);
assert.equal(diff.equivalent, false);
assert.ok(Math.abs(diff.hodgesLehmann - 1.0) < 1e-9);

// 3. Guards & parser
assert.equal(computeNonparamTost({ groupA: [1, 2, 3], groupB: [1, 2, 3, 4], margin: 1 }).ok, false);
assert.equal(computeNonparamTost({ groupA: [1, 2, 3, 4], groupB: [1, 2, 3, 4], margin: 0 }).ok, false);
assert.equal(parseNumberSeries("1, 2, bad, 4").ok, false);

console.log("nonparam-equivalence-tost: 3/3 checks passed");
