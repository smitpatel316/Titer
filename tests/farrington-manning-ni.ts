/// <reference types="node" />
import assert from "node:assert/strict";
import { computeFarringtonManningNi } from "../src/stats/contingency/farrington-manning-ni";

const rd = computeFarringtonManningNi({ x1: 84, n1: 100, x2: 82, n2: 100, metric: "risk-difference", hypothesis: "non-inferiority", margin: 0.1 });
assert.equal(rd.ok, true);
if (rd.ok) {
  assert.equal(rd.passes, true);
  assert.ok(rd.ciLo > -0.1 && rd.ciHi > rd.estimate && rd.requiredPerArmN > 50);
}
const rr = computeFarringtonManningNi({ x1: 80, n1: 100, x2: 80, n2: 100, metric: "risk-ratio", hypothesis: "equivalence", margin: 0.8 });
assert.equal(rr.ok, true);
if (rr.ok) assert.ok(Math.abs(rr.estimate - 1) < 1e-12);
assert.equal(computeFarringtonManningNi({ x1: 105, n1: 100, x2: 80, n2: 100, metric: "risk-difference", hypothesis: "non-inferiority", margin: 0.1 }).ok, false);
console.log("1/1 farrington-manning-ni tests passed.");
