// Sweep 204 pins (UNRUN at filing; drain runs): Batch 222 inverse-domain,
// zero-valid, and whole-cells epsilon honesty.
import assert from "node:assert/strict";
import { computeCmvPerWell, computeCmvTotal } from "../../src/lib/culture-media-volume-check-calc";
import { computeDdaPerDose, computeDdaTotal } from "../../src/lib/daily-dose-total-check-calc";
import { computeDifPerDay, computeDifInterval } from "../../src/lib/dose-interval-frequency-check-calc";
import { computeFbnIntake } from "../../src/lib/fluid-balance-net-check-calc";
import { computeGldDye, computeGldSample } from "../../src/lib/gel-loading-dye-volume-check-calc";
import { computeIqrQ3 } from "../../src/lib/interquartile-range-check-calc";
import { computeCucUgPerMl, computeCucMgPerMl } from "../../src/lib/mgml-ugml-concentration-check-calc";
import { computeMidMaximum } from "../../src/lib/midrange-check-calc";
import { computeOfpOdds, computeOfpProbability } from "../../src/lib/odds-from-probability-check-calc";
import { computePlmMass, computePlmVolume } from "../../src/lib/protein-loading-mass-check-calc";
import { computeRgwMaximum } from "../../src/lib/range-width-check-calc";
import { computeRpePeriod, computeRpeRate } from "../../src/lib/respiratory-period-check-calc";
import { computeScdDistance, computeScdStride } from "../../src/lib/step-count-distance-check-calc";
import { computeTtdTotal, computeTtdStrength } from "../../src/lib/tablet-total-dose-check-calc";
import { computeTfcFahrenheit } from "../../src/lib/temperature-fahrenheit-celsius-check-calc";
import { computeCsdCells } from "../../src/lib/cell-seeding-density-check-calc";

// Inverse results outside the forward domain are rejected (sweep203 class).
assert.ok(!computeCmvPerWell({ totalVolumeMl: 1000000000, wells: 1, overagePercent: 0 }).ok);
assert.ok(!computeDdaPerDose({ totalDailyMg: 100000000, administrationsPerDay: 1 }).ok);
assert.ok(!computeDifPerDay({ intervalHours: 0.1 }).ok);
assert.ok(!computeDifInterval({ dosesPerDay: 0.1 }).ok);
assert.ok(!computeFbnIntake({ netMl: 10000000, outputMl: 10000000 }).ok);
assert.ok(!computeGldDye({ sampleVolumeUl: 1000000, dyeFold: 1.000001 }).ok);
assert.ok(!computeGldSample({ dyeVolumeUl: 1000000, dyeFold: 1000 }).ok);
assert.ok(!computeIqrQ3({ firstQuartile: 1000000000000, interquartileRange: 2000000000000 }).ok);
assert.ok(!computeMidMaximum({ midrange: 1000000000000, minimum: -1000000000000 }).ok);
assert.ok(!computeOfpOdds({ probability: 0.9999999999999 }).ok);
assert.ok(!computePlmMass({ concentrationMgPerMl: 10000, volumeUl: 1000000 }).ok);
assert.ok(!computePlmVolume({ massUg: 1000000000, concentrationMgPerMl: 0.001 }).ok);
assert.ok(!computeRgwMaximum({ minimum: 1000000000000, rangeWidth: 2000000000000 }).ok);
assert.ok(!computeRpePeriod({ ratePerMin: 0.05 }).ok);
assert.ok(!computeRpeRate({ periodSeconds: 0.1 }).ok);
assert.ok(!computeScdStride({ distanceKm: 100000, steps: 1 }).ok);
assert.ok(!computeTtdStrength({ totalDoseMg: 100000000, tabletCount: 1 }).ok);
assert.ok(!computeTfcFahrenheit({ celsius: 10000 }).ok);

// Zero is a valid amount/concentration/dose where the result is defined.
assert.ok(computeCmvTotal({ volumePerWellMl: 0, wells: 24, overagePercent: 10 }).ok);
assert.ok(computeDdaTotal({ doseMgPerAdministration: 0, administrationsPerDay: 3 }).ok);
assert.ok(computeGldDye({ sampleVolumeUl: 0, dyeFold: 6 }).ok);
assert.ok(computeCucUgPerMl({ mgPerMl: 0 }).ok && computeCucMgPerMl({ ugPerMl: 0 }).ok);
assert.ok(computeOfpOdds({ probability: 0 }).ok && computeOfpProbability({ odds: 0 }).ok);
assert.ok(computePlmMass({ concentrationMgPerMl: 2, volumeUl: 0 }).ok);
assert.ok(computePlmVolume({ massUg: 0, concentrationMgPerMl: 2 }).ok);
assert.ok(computeScdDistance({ steps: 10000, strideLengthM: 0 }).ok);
assert.ok(computeTtdTotal({ tabletCount: 2, strengthMgPerTablet: 0 }).ok);

// Whole cells: exact multiples stay, a real fraction above an integer rounds up.
const exact = computeCsdCells({ densityCellsPerCm2: 100, areaCm2: 9.62 });
assert.ok(exact.ok && exact.wholeCellsNeeded === 962);
const above = computeCsdCells({ densityCellsPerCm2: 100, areaCm2: 9.620000000001 });
assert.ok(above.ok && above.wholeCellsNeeded === 963);
console.log("ok   sweep204 math tests passed");
