import assert from "node:assert/strict";
import {
  computeIsrCompliance,
  computeLcmsCarryover,
  computeMatrixRecovery,
  parseIsrPairsText,
} from "../src/lib/lcms-matrix-recovery-calc";

// 1. Matrix factor & recovery
const mr = computeMatrixRecovery({
  neatArea: 10000,
  postSpikeArea: 8500,
  preSpikeArea: 6800,
  isNeatArea: 5000,
  isPostArea: 4250,
});
assert.equal(mr.ok, true);
assert.ok(Math.abs(mr.matrixFactor - 0.85) < 1e-12);
assert.ok(Math.abs(mr.recoveryPct - 80) < 1e-12);
assert.ok(Math.abs(mr.processEfficiencyPct - 68) < 1e-12);
assert.ok(mr.isNormalizedMf !== null && Math.abs(mr.isNormalizedMf - 1.0) < 1e-12);

// 2. Carryover ICH M10
const co = computeLcmsCarryover({ blankArea: 150, lloqArea: 1000, isBlankArea: 100, isLloqArea: 5000 });
assert.equal(co.ok, true);
assert.equal(co.overallPass, true);
const badCo = computeLcmsCarryover({ blankArea: 250, lloqArea: 1000 });
assert.equal(badCo.ok, true);
assert.equal(badCo.overallPass, false);

// 3. ISR strict method check & compliance
const pairs = [
  { original: 100, repeat: 108 },
  { original: 250, repeat: 232 },
  { original: 50, repeat: 56 },
  { original: 80, repeat: 72 },
  { original: 150, repeat: 195 },
  { original: 40, repeat: 44 },
];
const isr = computeIsrCompliance({ pairs, method: "small-molecule" });
assert.equal(isr.ok, true);
assert.equal(isr.passCount, 5);
assert.equal(isr.compliant, true);
assert.equal(computeIsrCompliance({ pairs, method: "bogus" as "lba" }).ok, false);
assert.equal(parseIsrPairsText("orig, rep\n10,11\n20,21\n30,31\n40,41").ok, true);
assert.equal(parseIsrPairsText("NaN, 11\n20,21\n30,31\n40,41").ok, false);

console.log("lcms-matrix-recovery-calc: 3/3 checks passed");
