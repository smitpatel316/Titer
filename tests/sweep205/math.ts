// Sweep 205 pins (UNRUN at filing; drain runs): Batch 223 forward/inverse
// domain alignment, zero-valid, proportion-total fabrication.
import assert from "node:assert/strict";
import { computeAtsSegment, computeAtsAverage } from "../../src/lib/auc-trapezoid-segment-check-calc";
import { computeCsusVolume, computeCsusConcentration } from "../../src/lib/cell-suspension-volume-check-calc";
import { computeGwvTotal, computeGwvPerWell } from "../../src/lib/gel-well-volume-check-calc";
import { computeHydRate, computeHydTotal } from "../../src/lib/hydration-rate-check-calc";
import { computeItvRate } from "../../src/lib/infusion-total-volume-check-calc";
import { computePcgGrams } from "../../src/lib/protein-calorie-grams-check-calc";
import { computeRypYield, computeRypTotal } from "../../src/lib/rna-yield-per-million-cells-check-calc";
import { computeSdfFactor } from "../../src/lib/sample-dilution-factor-check-calc";
import { computeScyDuration, computeScyCycle } from "../../src/lib/sleep-cycle-duration-check-calc";
import { computeSsmSs } from "../../src/lib/sum-of-squares-mean-check-calc";
import { computeSadtPerM2 } from "../../src/lib/surface-area-dose-total-check-calc";
import { computePpcTotal } from "../../src/lib/proportion-percent-check-calc";
import { computeEcpExpected } from "../../src/lib/expected-count-proportion-check-calc";

// Results outside the paired mode's input domain are rejected, both ways.
assert.ok(!computeAtsSegment({ averageConcentration: 1000000000, timeIntervalHours: 100000 }).ok);
assert.ok(!computeAtsAverage({ aucSegment: 1000000000000, timeIntervalHours: 0.000001 }).ok);
assert.ok(!computeCsusVolume({ totalCellsMillion: 1000000000, concentrationMillionPerMl: 0.001 }).ok);
assert.ok(!computeCsusConcentration({ totalCellsMillion: 1000000000, volumeMl: 0.001 }).ok);
assert.ok(!computeGwvPerWell({ totalVolumeUl: 100000000, wellCount: 1 }).ok);
assert.ok(!computeHydRate({ totalVolumeMl: 1000000, durationHours: 0.001 }).ok);
assert.ok(!computeHydTotal({ rateMlPerHour: 100000, durationHours: 10000 }).ok);
assert.ok(!computeItvRate({ totalVolumeMl: 100000000, durationHours: 0.001 }).ok);
assert.ok(!computePcgGrams({ totalCaloriesKcal: 100000, proteinPercent: 100 }).ok);
assert.ok(!computeRypYield({ totalRnaUg: 1000000, cellCountMillion: 0.001 }).ok);
assert.ok(!computeRypTotal({ yieldUgPerMillionCells: 1000000, cellCountMillion: 1000000000 }).ok);
assert.ok(!computeSdfFactor({ finalVolumeMl: 1000000, initialVolumeMl: 0.001 }).ok);
assert.ok(!computeScyDuration({ cycleCount: 100, cycleMinutes: 1000 }).ok);
assert.ok(!computeScyCycle({ durationHours: 1000, cycleCount: 1 }).ok);
assert.ok(!computeSsmSs({ meanSquare: 1000000000000, degreesOfFreedom: 1000000000 }).ok);
assert.ok(!computeSadtPerM2({ totalDoseMg: 10000000, bodySurfaceAreaM2: 0.001 }).ok);
assert.ok(!computePpcTotal({ successes: 1000000000, percent: 0.001 }).ok);

// Zero is valid where the result is defined.
assert.ok(computeCsusVolume({ totalCellsMillion: 0, concentrationMillionPerMl: 2 }).ok);
assert.ok(computeCsusConcentration({ totalCellsMillion: 0, volumeMl: 5 }).ok);
assert.ok(computeGwvTotal({ wellCount: 12, volumePerWellUl: 0 }).ok);
assert.ok(computeGwvPerWell({ totalVolumeUl: 0, wellCount: 12 }).ok);
assert.ok(computePcgGrams({ totalCaloriesKcal: 0, proteinPercent: 20 }).ok);
assert.ok(computeScyDuration({ cycleCount: 5, cycleMinutes: 0 }).ok);
assert.ok(computeScyCycle({ durationHours: 0, cycleCount: 5 }).ok);
assert.ok(computeEcpExpected({ totalCount: 0, proportion: 0.25 }).ok);

// Proportion-total: 0 successes at a positive percent fabricates no total;
// a near-integer implied total is returned as that whole count, exactly.
assert.ok(!computePpcTotal({ successes: 0, percent: 75 }).ok);
const near = computePpcTotal({ successes: 1, percent: 33.3333333333 });
assert.ok(near.ok && near.totalCount === 3 && near.tableData.rows[0][1] === "3");
// Exact-boundary results at the inclusive cap survive float error (CR #1043).
const sdfEdge = computeSdfFactor({ finalVolumeMl: 2.7, initialVolumeMl: 0.0000027 });
assert.ok(sdfEdge.ok && sdfEdge.dilutionFactor === 1000000);
const sadtEdge = computeSadtPerM2({ totalDoseMg: 700000, bodySurfaceAreaM2: 0.7 });
assert.ok(sadtEdge.ok && sadtEdge.doseMgPerM2 === 1000000);
assert.ok(!computeSdfFactor({ finalVolumeMl: 2.8, initialVolumeMl: 0.0000027 }).ok);
console.log("ok   sweep205 math tests passed");
