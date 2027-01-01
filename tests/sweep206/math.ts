// Sweep 206 pins (UNRUN at filing; drain runs): Batch 224 paired-domain,
// whole-count dust, df/peak-trough domain, fractional breath rate.
import assert from "node:assert/strict";
import { computeBavPercent, computeBavOralAuc } from "../../src/lib/bioavailability-percent-check-calc";
import { computeCvpTotal } from "../../src/lib/cell-viability-percent-check-calc";
import { computeDcaAbsorbance } from "../../src/lib/dna-concentration-a260-check-calc";
import { computeDftDegrees, computeDftSecond } from "../../src/lib/degrees-freedom-two-sample-check-calc";
import { computeErkRate, computeErkHalfLife } from "../../src/lib/elimination-rate-constant-check-calc";
import { computeFrvRatio, computeFrvVariance } from "../../src/lib/f-ratio-variances-check-calc";
import { computeGrdRate } from "../../src/lib/gel-run-distance-check-calc";
import { computeItdPerCycle } from "../../src/lib/incubation-total-duration-check-calc";
import { computeMvnVentilation, computeMvnTidal } from "../../src/lib/minute-ventilation-check-calc";
import { computePtrRatio, computePtrTrough } from "../../src/lib/peak-trough-ratio-check-calc";
import { computeSepInBed } from "../../src/lib/sleep-efficiency-percent-check-calc";
import { computeVmrRatio, computeVmrVariance } from "../../src/lib/variance-mean-ratio-check-calc";
import { computeVodVolume, computeVodConcentration } from "../../src/lib/volume-distribution-check-calc";
import { computeWipPerKg, computeWipTotal } from "../../src/lib/water-intake-per-kg-check-calc";

// Implied results outside the paired mode's input domain are rejected.
assert.ok(!computeBavPercent({ oralAuc: 1000000000, intravenousAuc: 1 }).ok);
assert.ok(!computeBavOralAuc({ percent: 10000, intravenousAuc: 1000000000 }).ok);
assert.ok(!computeDcaAbsorbance({ concentrationUgPerMl: 5000000000, dilutionFactor: 1 }).ok);
assert.ok(!computeErkRate({ halfLifeHours: 0.0001 }).ok);
assert.ok(!computeErkHalfLife({ ratePerHour: 0.000001 }).ok);
assert.ok(!computeFrvRatio({ firstVariance: 1000000000000, secondVariance: 0.001 }).ok);
assert.ok(!computeFrvVariance({ ratio: 1000000, secondVariance: 1000000000000 }).ok);
assert.ok(!computeGrdRate({ distanceMm: 100000000, durationMinutes: 0.001 }).ok);
assert.ok(!computeItdPerCycle({ totalMinutes: 100000000000, cycleCount: 1 }).ok);
assert.ok(!computeMvnTidal({ minuteVentilationMlPerMinute: 10000000, breathsPerMinute: 1 }).ok);
assert.ok(!computePtrRatio({ peakConcentration: 1000000, troughConcentration: 0.001 }).ok);
assert.ok(!computeVmrRatio({ variance: 1000000000000, mean: 0.001 }).ok);
assert.ok(!computeVmrVariance({ ratio: 1000000, mean: 1000000000 }).ok);
assert.ok(!computeVodVolume({ doseMg: 1000000, concentrationMgPerL: 0.000001 }).ok);
assert.ok(!computeVodConcentration({ doseMg: 1000000, volumeLiters: 0.000001 }).ok);
assert.ok(!computeWipPerKg({ totalWaterMl: 100000, bodyWeightKg: 0.001 }).ok);
assert.ok(!computeWipTotal({ waterMlPerKg: 100000, bodyWeightKg: 1000 }).ok);

// Whole counts are exact integers, not float dust within the epsilon.
const cvp = computeCvpTotal({ viableCells: 1, percent: 33.333333333 });
assert.ok(cvp.ok && cvp.totalCells === 3);
const sep = computeSepInBed({ minutesAsleep: 1, percent: 33.333333333 });
assert.ok(sep.ok && sep.minutesInBed === 3);

// Pooled df needs >= 2 per sample; peak >= trough (ratio >= 1).
assert.ok(!computeDftDegrees({ firstSampleSize: 1, secondSampleSize: 1 }).ok);
assert.ok(!computeDftSecond({ degreesOfFreedom: 0, firstSampleSize: 1 }).ok);
assert.ok(computeDftDegrees({ firstSampleSize: 2, secondSampleSize: 2 }).ok);
assert.ok(!computePtrRatio({ peakConcentration: 10, troughConcentration: 40 }).ok);
assert.ok(!computePtrTrough({ peakConcentration: 40, ratio: 0.5 }).ok);

// A fractional average breath rate is valid.
assert.ok(computeMvnVentilation({ tidalVolumeMl: 500, breathsPerMinute: 12.5 }).ok);
assert.ok(computeMvnTidal({ minuteVentilationMlPerMinute: 6250, breathsPerMinute: 12.5 }).ok);
// Exact-boundary round trips survive float error at paired caps (CR #1046).
const bav = computeBavPercent({ oralAuc: 109.00000000000001, intravenousAuc: 1.09 });
assert.ok(bav.ok && bav.percent === 10000);
const dca = computeDcaAbsorbance({ concentrationUgPerMl: 5650, dilutionFactor: 1.13 });
assert.ok(dca.ok && dca.absorbance260 === 100);
const frv = computeFrvRatio({ firstVariance: 1130000, secondVariance: 1.13 });
assert.ok(frv.ok && frv.ratio === 1000000);
const grd = computeGrdRate({ distanceMm: 290, durationMinutes: 0.29 });
assert.ok(grd.ok && grd.rateMmPerMinute === 1000);
const vmr = computeVmrRatio({ variance: 1130000, mean: 1.13 });
assert.ok(vmr.ok && vmr.ratio === 1000000);
const ptr = computePtrRatio({ peakConcentration: 9000, troughConcentration: 0.009 });
assert.ok(ptr.ok && ptr.ratio === 1000000);
const vod = computeVodConcentration({ doseMg: 9000, volumeLiters: 0.009 });
assert.ok(vod.ok && vod.concentrationMgPerL === 1000000);
const wip = computeWipPerKg({ totalWaterMl: 900, bodyWeightKg: 0.009 });
assert.ok(wip.ok && wip.waterMlPerKg === 100000);
assert.ok(!computePtrRatio({ peakConcentration: 9001, troughConcentration: 0.009 }).ok);
console.log("ok   sweep206 math tests passed");
