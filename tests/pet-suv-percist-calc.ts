import assert from "node:assert/strict";
import { computeSuv, computeSul, computePercistThreshold } from "../src/lib/pet-suv-percist-calc";
const s = computeSuv({ activityKbqMl: 10 });
assert.ok(s.ok && Math.abs(s.suv - 2.3333) < 0.001);
const l = computeSul({ suv: 2.33 });
assert.ok(l.ok && l.sul < 2.33 && l.lbmKg > 40 && l.lbmKg < 60);
const p = computePercistThreshold({ lesionSulPeak: 3 });
assert.ok(p.ok && Math.abs(p.threshold - 2.65) < 1e-9 && p.measurable);
assert.ok(!computeSuv({ activityKbqMl: -1 }).ok);
// Sweep188: PERCIST measurability includes equality with threshold.
const atThreshold = computePercistThreshold({ lesionSulPeak: 2.65, liverSulMean: 1.5, liverSulSd: 0.2 });
assert.ok(atThreshold.ok && atThreshold.measurable);
console.log("1/1 pet-suv-percist-calc tests passed.");
