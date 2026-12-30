import assert from "node:assert/strict";
import { computeDrbElongationRate, computeDrbTreatmentMix, computeDrbWashoutWindow } from "../src/lib/drp-seq-rna-pol-calc";
assert.equal(computeDrbElongationRate({ distanceKb: 60, timeMin: 20 }).ok, true);
assert.equal(computeDrbTreatmentMix({ cultureMl: 10 }).ok, true);
assert.equal(computeDrbWashoutWindow({ kbPerMin: 3, releaseMin: 15 }).ok, true);
assert.equal(computeDrbElongationRate({ distanceKb: 10, timeMin: 0 }).ok, false);
console.log("ok   drp-seq-rna-pol-calc tests passed");
