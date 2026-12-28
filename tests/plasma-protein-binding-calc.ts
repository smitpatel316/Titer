/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBloodPlasmaRb, computeRedFuDilution, computeUnboundTargetMargin } from "../src/lib/plasma-protein-binding-calc";

const fu = computeRedFuDilution({ cBuffer: 10, cPlasma: 90, cInitial: 100, dilutionFactor: 2 });
assert.equal(fu.ok, true);
if (fu.ok) {
  assert.ok(fu.fuCorrected < fu.fuDiluted && fu.recoveryPass);
}
const rb = computeBloodPlasmaRb({ cBlood: 80, cPlasma: 100, hematocrit: 0.45 });
assert.equal(rb.ok, true);
if (rb.ok) assert.ok(Math.abs(rb.rbRatio - 0.8) < 1e-12 && rb.kpRbc > 0);
const um = computeUnboundTargetMargin({ cTotal: 100, fu: 0.1, ic50: 2 });
assert.equal(um.ok, true);
if (um.ok) assert.ok(um.foldOverIc50 === 5 && Math.abs(um.occupancyPct - 83.3333333) < 1e-4);
console.log("1/1 plasma-protein-binding-calc tests passed.");
