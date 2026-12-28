/// <reference types="node" />
import assert from "node:assert/strict";
import { computeWilsonNewcombeDiff } from "../src/stats/contingency/wilson-newcombe-diff";

const r = computeWilsonNewcombeDiff({ x1: 42, n1: 60, x2: 28, n2: 60 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(r.newcombeCiLo < r.diff && r.newcombeCiHi > r.diff && r.pValue < 0.05);
}
assert.equal(computeWilsonNewcombeDiff({ x1: 70, n1: 60, x2: 28, n2: 60 }).ok, false);
console.log("1/1 wilson-newcombe-diff tests passed.");
