/// <reference types="node" />
import assert from "node:assert/strict";
import { computeProcessCapabilityCpk } from "../src/stats/column/process-capability-cpk";

const r = computeProcessCapabilityCpk({ values: [99.8, 100.2, 100.1, 99.9, 100.3, 99.7, 100.0, 100.2, 99.8, 100.1], lsl: 98.5, usl: 101.5 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(r.cp > 1.5 && r.cpk > 1.5 && r.ppk > 1.5 && r.cpm > 1.5);
  assert.ok(r.cpkCiLo < r.cpk && r.cpkCiHi > r.cpk);
  assert.ok(r.ppmTotal < 100);
}
assert.equal(computeProcessCapabilityCpk({ values: [1, 2, 3, 4, 5], lsl: 5, usl: 2 }).ok, false);
console.log("1/1 process-capability-cpk tests passed.");
