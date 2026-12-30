import assert from "node:assert/strict";
import {
  computeBufferSaltRemoval,
  computeDesaltSampleLoad,
  computeDilutionRecoveryFactor,
} from "../src/lib/gel-filtration-desalt-calc";

const l = computeDesaltSampleLoad({ sampleVolMl: 2, columnBedVolMl: 8.3, maxLoadPct: 30 });
assert.ok(l.ok && l.withinSpec && l.maxLoadMl > 2);
assert.ok(computeDesaltSampleLoad({ sampleVolMl: 4, columnBedVolMl: 8.3, maxLoadPct: 30 }).ok);

const d = computeDilutionRecoveryFactor({ sampleVolMl: 1, elutionVolMl: 2, initialConcMgMl: 4, recoveryPct: 90 });
assert.ok(d.ok && Math.abs(d.dilutionFactor - 2) < 1e-6 && Math.abs(d.finalConcMgMl - 1.8) < 1e-6);

const s = computeBufferSaltRemoval({ initialSaltMm: 500, saltRemovalPct: 90, passes: 2 });
assert.ok(s.ok && Math.abs(s.finalSaltMm - 5) < 1e-6 && Math.abs(s.logReduction - 2) < 1e-6);
console.log("1/1 gel-filtration-desalt-calc tests passed.");
