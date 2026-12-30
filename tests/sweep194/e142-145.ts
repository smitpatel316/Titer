// Sweep 194 Lane E pins: Batches 142-145 (code-reading, UNRUN at PR time).
import assert from "node:assert/strict";
import { computeBaumgartnerWeissSchindler } from "../../src/stats/column/baumgartner-weiss-schindler";
import { computeCometMigrationIndex, computeCometTailDnaPct, computeOliveTailMoment } from "../../src/lib/comet-assay-dna-damage-calc";
import { computeDigoxinClearanceMaintenance } from "../../src/lib/digoxin-jelliffe-dosing-calc";
import { computeEppsSingletonEdf } from "../../src/stats/column/epps-singleton-edf";
import { computeClsiEp14Commutability } from "../../src/stats/xy/clsi-ep14-commutability";
import { computeProbeMeltingTemp, computeProbeSpecificActivity } from "../../src/lib/southern-northern-probe-calc";
import { computeLithiumMaintenanceDose, computeLithiumSteadyStateCss } from "../../src/lib/lithium-pk-dosing-calc";
import { computeClsiEp26LotReagentVerif } from "../../src/stats/xy/clsi-ep26-lot-reagent-verif";
import { computePfgeAgarosePlugCells, computePfgeFieldGradient } from "../../src/lib/pulse-field-gel-pfge-calc";
import { computeTheophyllineLoadingDose } from "../../src/lib/theophylline-pk-infusion-calc";
import { computeClsiEp10PrelimEval } from "../../src/stats/column/clsi-ep10-prelim-eval";
import { computeLampColorimetricLod, computeLampPrimerMastermix } from "../../src/lib/isothermal-lamp-primer-mix-calc";
import { computeMtxEliminationHalfLife } from "../../src/lib/methotrexate-leucovorin-pk-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("BWS tied/identical groups rejected instead of fabricated p~0", () => {
  assert.ok(!computeBaumgartnerWeissSchindler({ x: Array(10).fill(5), y: Array(10).fill(5) }).ok);
  assert.ok(!computeBaumgartnerWeissSchindler({ x: [1, 2, 2, 4], y: [5, 6, 7, 8] }).ok);
  assert.ok(computeBaumgartnerWeissSchindler({ x: [1.2, 1.8, 2.1, 2.4], y: [3.5, 4.0, 4.4, 4.9] }).ok);
});

check("comet percentages survive 1e308 intensities; OTM/migration overflow rejected", () => {
  const r = computeCometTailDnaPct({ headIntensity: 1e308, tailIntensity: 1e308 });
  assert.ok(r.ok && Math.abs(r.tailDnaPct - 50) < 1e-9);
  assert.ok(!computeOliveTailMoment({ tailDnaPct: 0, headMeanPosUm: -1e308, tailMeanPosUm: 1e308 }).ok);
  assert.ok(!computeCometMigrationIndex({ totalLengthUm: 1e308, headDiameterUm: 5e-324 }).ok);
});

check("digoxin non-CHF clearance uses 1.0*CrCl (Sheiner), CHF keeps 0.9*CrCl", () => {
  const non = computeDigoxinClearanceMaintenance({ ibwKg: 70, crclMlMin: 100, hasChf: false });
  assert.ok(non.ok && Math.abs(non.clearanceMlMin - 156) < 1e-9);
  const chf = computeDigoxinClearanceMaintenance({ ibwKg: 70, crclMlMin: 100, hasChf: true });
  assert.ok(chf.ok && Math.abs(chf.clearanceMlMin - 113.1) < 1e-9);
});

check("Epps-Singleton location/scale invariant; correction only when both n<25", () => {
  const base = computeEppsSingletonEdf({ x: [1, 2, 3, 4, 5, 6, 7, 9], y: [2, 3, 4, 5, 6, 7, 8, 11] });
  const shifted = computeEppsSingletonEdf({
    x: [1, 2, 3, 4, 5, 6, 7, 9].map((v) => 1e12 + v),
    y: [2, 3, 4, 5, 6, 7, 8, 11].map((v) => 1e12 + v),
  });
  assert.ok(base.ok && shifted.ok && Math.abs(base.w2 - shifted.w2) < 1e-6);
  const tiny = computeEppsSingletonEdf({ x: [1, 2, 3, 4, 5, 6].map((v) => v * 1e-13), y: [2, 3, 4, 5, 6, 8].map((v) => v * 1e-13) });
  assert.ok(tiny.ok);
  const mixed = computeEppsSingletonEdf({
    x: [1, 2, 3, 4, 5, 6],
    y: Array.from({ length: 40 }, (_, i) => i * 0.7 + (i % 3)),
  });
  assert.ok(mixed.ok && mixed.correctionFactor === 1);
});

check("EP14 scaled OLS: small-scale and 1e200-scale pairs fit, no NaN verdict", () => {
  const small = Array.from({ length: 10 }, (_, i) => ({ x: (i + 1) * 1e-7, y: (i + 1) * 1.02e-7 }));
  const rs = computeClsiEp14Commutability({ pairs: small, xRm: 5.5e-7, yRm: 5.61e-7 });
  assert.ok(rs.ok && rs.commutable && Math.abs(rs.slope - 1.02) < 1e-6);
  const big = Array.from({ length: 10 }, (_, i) => ({ x: (i + 1) * 1e200, y: (i + 1) * 1.02e200 }));
  const rb = computeClsiEp14Commutability({ pairs: big, xRm: 5.5e200, yRm: 5.61e200 });
  assert.ok(rb.ok && rb.commutable && Number.isFinite(rb.slope) && Number.isFinite(rb.piHigh));
});

check("southern/lithium overflow and domain guards", () => {
  assert.ok(!computeProbeMeltingTemp({ gcPct: 50, lengthBp: 500, naMolar: 1e308 }).ok);
  assert.ok(!computeProbeMeltingTemp({ gcPct: 50, lengthBp: 500.5 }).ok);
  assert.ok(!computeProbeSpecificActivity({ cpm: 1e308, countingEfficiency: 5e-324, probeMassNg: 25 }).ok);
  assert.ok(!computeLithiumMaintenanceDose({ targetCssMeqL: 1, lithiumClLDay: 1e308 }).ok);
  assert.ok(!computeLithiumSteadyStateCss({ dailyLi2co3Mg: 1e308, lithiumClLDay: 5e-324 }).ok);
});

check("EP26 sr required; non-positive rejection limit is a design error, not FAIL", () => {
  const pairs = [{ oldLot: 100, newLot: 100.8 }, { oldLot: 120, newLot: 120.5 }, { oldLot: 140, newLot: 141.1 }, { oldLot: 160, newLot: 160.2 }, { oldLot: 180, newLot: 180.9 }];
  assert.ok(!computeClsiEp26LotReagentVerif({ pairs, criticalDiff: 5 }).ok);
  assert.ok(!computeClsiEp26LotReagentVerif({ pairs, criticalDiff: 0.5, repeatabilitySd: 10 }).ok);
  const big = computeClsiEp26LotReagentVerif({
    pairs: Array.from({ length: 5 }, () => ({ oldLot: 0, newLot: 1e308 })),
    criticalDiff: 1e308, repeatabilitySd: 0,
  });
  assert.ok(big.ok && Math.abs(big.meanDiff / 1e308 - 1) < 1e-12 && big.sdDiff === 0);
});

check("PFGE/theophylline overflow guards; plug resuspend note", () => {
  assert.ok(!computePfgeFieldGradient({ targetGradientVCm: 15, electrodeGapCm: 1e308 }).ok);
  assert.ok(!computeTheophyllineLoadingDose({ weightKg: 1e308 }).ok);
  const plug = computePfgeAgarosePlugCells({ plugVolUl: 100, targetCellsPerPlug: 1e8, stockConcCellsMl: 1e9 });
  assert.ok(plug.ok && JSON.stringify(plug.tableData.rows).includes("resuspend"));
});

check("EP10 proportional bias without drift gives ~zero drift slope", () => {
  // L bias 0, M bias +5, H bias +10 at every position: no within-run drift.
  const row = [55, 110, 10, 55, 55, 10, 10, 110, 110, 55];
  const r = computeClsiEp10PrelimEval({ runs: [row, row], lowTarget: 10, midTarget: 50, highTarget: 100 });
  assert.ok(r.ok && Math.abs(r.driftSlopePerPos) < 1e-12 && r.carryoverLow === 0);
});

check("LAMP/MTX overflow guards; MTX log-ratio at extreme concentrations", () => {
  assert.ok(!computeLampPrimerMastermix({ nReactions: 1e308 }).ok);
  assert.ok(!computeLampColorimetricLod({ targetCopiesPerRxn: 1e308, stockCopiesPerUl: 1e308, templateUl: 5e-324 }).ok);
  const hl = computeMtxEliminationHalfLife({ c1Um: 1e308, c2Um: 5e-324, deltaTHr: 24 });
  assert.ok(hl.ok && Number.isFinite(hl.halfLifeHr) && hl.halfLifeHr > 0);
});

console.log(`${passed}/10 sweep194 e142-145 checks passed.`);
