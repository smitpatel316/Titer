import assert from "node:assert/strict";
import {
  computeAntibodyMasterMix,
  computeSpilloverSpread,
  computeStainIndex,
} from "../src/lib/spectral-flow-panel-calc";

// Check 1: Stain index exact
const si = computeStainIndex({ mfiPos: 10200, mfiNeg: 200, rsdNeg: 100 });
assert.equal(si.ok, true);
assert.ok(Math.abs(si.stainIndex - 50) < 1e-9);
assert.equal(si.grade, "Excellent");

// Check 2: Spillover % and SSM exact
const ssm = computeSpilloverSpread({
  mfiPriPos: 10100,
  mfiPriNeg: 100,
  mfiSecPos: 1600,
  mfiSecNeg: 100,
  rsdSecPos: 500,
  rsdSecNeg: 300,
});
assert.equal(ssm.ok, true);
assert.ok(Math.abs(ssm.spilloverPct - 15) < 1e-9);
assert.ok(Math.abs(ssm.ssm - 4) < 1e-9);

// Check 3: Master mix volumes & guards
const mix = computeAntibodyMasterMix({
  samples: 10,
  volumePerTestUl: 100,
  abVolPerTestUl: 5,
  overagePct: 10,
});
assert.equal(mix.ok, true);
assert.ok(Math.abs(mix.totalAbUl - 55) < 1e-9);
assert.ok(Math.abs(mix.totalBufferUl - 1045) < 1e-9);

assert.equal(
  computeAntibodyMasterMix({ samples: 10, volumePerTestUl: 5, abVolPerTestUl: 10 }).ok,
  false,
);
assert.equal(computeStainIndex({ mfiPos: 100, mfiNeg: 50, rsdNeg: 0 }).ok, false);

console.log("spectral-flow-panel-calc: 3/3 checks passed");
