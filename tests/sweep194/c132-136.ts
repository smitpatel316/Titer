// Sweep 194 Lane C pins: Batches 132-136 (code-reading audit, UNRUN).
// Confirmed: EP28 verified below n=20; MWCO fallback recommended a
// cartridge above its own maximum; biliary CL units (mL/min vs
// mL/min/kg); Cucconi no-tie moments under ties; Mantel/Conover/EP28
// extreme-scale NaN; alpha-denormal NaN CI/sample-size; Poisson
// absolute equal-rate tolerance + one-tail achieved power; NI n=1 and
// sd^2/effect^2 over/underflow; ordering overflows (diafiltration,
// secondary peak, enzyme window, Kp,uu/CSF, gel log-reduction, Bateman
// log-ratio); fractional counts; negative TEER labelled "Leaky";
// ok:true Infinity guards; p-value display zeroing.
import assert from "node:assert/strict";
import { computeClsiEp28RefInterval } from "../../src/stats/column/clsi-ep28-ref-interval";
import { computeMantelPartialThreeMatrix } from "../../src/stats/multiple/mantel-partial-three-matrix";
import { computePowerTwoRatesPoisson } from "../../src/stats/column/power-two-rates-poisson";
import { computeClsiEp07InterferenceBias } from "../../src/stats/xy/clsi-ep07-interference-bias";
import { computeLepageLocationScale } from "../../src/stats/column/lepage-location-scale";
import { computeClsiEp25ReagentStability } from "../../src/stats/xy/clsi-ep25-reagent-stability";
import { computeCucconiLocationScale } from "../../src/stats/column/cucconi-location-scale";
import { computePowerNoninferiorityMeans } from "../../src/stats/column/power-noninferiority-means";
import { computeConoverSquaredRanks } from "../../src/stats/grouped/conover-squared-ranks";
import {
  computeInvasionIndexPct,
  computeTeerOhmCm2,
  computeTranswellSeedDensity,
} from "../../src/lib/cell-transwell-migration-calc";
import {
  computeFirstOrderKcatKm,
  computeLinearVelocityWindow,
} from "../../src/lib/enzyme-progress-integrated-calc";
import {
  computeAntibodyCocktailMix,
  computeBeadEventsAcquisition,
} from "../../src/lib/flow-comp-beads-fmo-calc";
import { computeBatemanTmaxCmax } from "../../src/lib/pk-oral-flipflop-ka-calc";
import {
  computeDiafiltrationExchange,
  computeMwcoRetentionSizing,
} from "../../src/lib/ultrafiltration-mwco-conc-calc";
import {
  computeBiliaryClearance,
  computeSecondaryPeakRecirc,
} from "../../src/lib/pk-biliary-enterohepatic-calc";
import { computeSlideAntibodyVolume } from "../../src/lib/cryostat-section-slide-plan-calc";
import {
  computeCsfUnboundRatio,
  computeKpTotalPartition,
  computeKpuuUnboundBrain,
} from "../../src/lib/pk-brain-kp-uu-unbound-calc";
import { computeBufferSaltRemoval } from "../../src/lib/gel-filtration-desalt-calc";
import { computePulmonaryAbsorptionSplit } from "../../src/lib/pk-pulmonary-inhaled-fp-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("EP28 cannot verify below n=20; extreme values stay finite", () => {
  const small = computeClsiEp28RefInterval({
    values: [1, 5, 5.1, 5.2, 5.3, 9], refLow: 4.5, refHigh: 6,
  });
  assert.ok(small.ok && small.outsideCount === 2 && !small.verified);
  const extreme = computeClsiEp28RefInterval({
    values: [-1e308, 0, 1, 2, 1e308], refLow: -1.5e308, refHigh: 1.5e308,
  });
  assert.ok(extreme.ok && Number.isFinite(extreme.p2_5) && Number.isFinite(extreme.reedLowRatio));
});

check("MWCO sizing never recommends above its own maximum", () => {
  const none = computeMwcoRetentionSizing({ proteinMwKda: 6, safetyFactor: 3 });
  assert.ok(none.ok && none.standardFilterKda === null);
  assert.ok(JSON.stringify(none.tableData.rows).includes("retention not assured"));
  const ok = computeMwcoRetentionSizing({ proteinMwKda: 100, safetyFactor: 3 });
  assert.ok(ok.ok && ok.standardFilterKda === 30);
});

check("biliary CL is per-kg only with per-kg amount or body weight", () => {
  const perKg = computeBiliaryClearance({ amountBileUg: 20, aucPlasmaUgMinMl: 10, clTotalMlMinKg: 5 });
  assert.ok(perKg.ok && Math.abs(perKg.clBileMlMinKg - 2) < 1e-9);
  const total = computeBiliaryClearance({
    amountBileUg: 1400, aucPlasmaUgMinMl: 10, clTotalMlMinKg: 5, bodyWeightKg: 70,
  });
  assert.ok(total.ok && Math.abs(total.clBileMlMinKg - 2) < 1e-9 && Math.abs(total.fractionBiliaryPct - 40) < 1e-9);
  const over = computeBiliaryClearance({ amountBileUg: 100, aucPlasmaUgMinMl: 10, clTotalMlMinKg: 5 });
  assert.ok(over.ok && JSON.stringify(over.tableData.rows).includes("Warning"));
});

check("Cucconi tie-corrected moments; degenerate ties error", () => {
  assert.ok(!computeCucconiLocationScale({ x: [1, 1, 1], y: [2, 2, 2] }).ok);
  const tied = computeCucconiLocationScale({ x: [1, 1, 2, 3], y: [2, 3, 3, 4] });
  assert.ok(tied.ok && Number.isFinite(tied.cucconiC) && tied.pValue > 0 && tied.pValue < 1);
  const plain = computeCucconiLocationScale({ x: [1, 2, 3, 4, 5, 6], y: [10, 11, 12, 13, 14, 15] });
  assert.ok(plain.ok && plain.cucconiC > 3 && plain.pValue < 0.05);
});

check("partial Mantel finite at 1e200 scale (was NaN with p=0)", () => {
  const scale = (m: number[][], f: number) => m.map((row) => row.map((v) => v * f));
  const a = [[0, 1, 2, 3], [1, 0, 1, 2], [2, 1, 0, 1], [3, 2, 1, 0]];
  const b = [[0, 1.1, 2.2, 2.9], [1.1, 0, 0.9, 2.1], [2.2, 0.9, 0, 1.2], [2.9, 2.1, 1.2, 0]];
  const c = [[0, 3, 1, 4], [3, 0, 2, 1], [1, 2, 0, 3], [4, 1, 3, 0]];
  const r = computeMantelPartialThreeMatrix({
    matrixA: scale(a, 1e200), matrixB: scale(b, 1e200), matrixC: c,
  });
  assert.ok(r.ok && Number.isFinite(r.rPartial) && Number.isFinite(r.pValue));
});

check("Conover finite at 1e308 scale (was NaN-mean arbitrary stat)", () => {
  const r = computeConoverSquaredRanks({ groups: [[1e308, 1e308, -1e308], [0, 1, 2]] });
  assert.ok(r.ok && Number.isFinite(r.statT) && r.statT > 0 && Number.isFinite(r.pValue));
});

check("alpha denormal errors instead of NaN CI / sample size", () => {
  const pairs = [{ test: 10.2, control: 10 }, { test: 10.3, control: 10.1 }, { test: 9.9, control: 10 }];
  assert.ok(!computeClsiEp07InterferenceBias({ pairs, dMax: 0.5, alpha: 5e-324 }).ok);
  const points = [{ time: 0, response: 100 }, { time: 3, response: 99.5 }, { time: 6, response: 99.1 }, { time: 9, response: 98.4 }];
  assert.ok(!computeClsiEp25ReagentStability({ points, driftLimit: 5, tTarget: 12, alpha: 5e-324 }).ok);
  assert.ok(!computePowerTwoRatesPoisson({ lambda1: 0.5, lambda2: 0.8, alpha: 5e-324 }).ok);
  assert.ok(!computePowerNoninferiorityMeans({ sd: 10, marginDelta: 5, alpha: 5e-324 }).ok);
});

check("Poisson tiny rates allowed; achieved power tends to alpha", () => {
  const tiny = computePowerTwoRatesPoisson({ lambda1: 1e-13, lambda2: 2e-13 });
  assert.ok(tiny.ok && Number.isFinite(tiny.t1Required) && tiny.t1Required > 1e14);
  const small = computePowerTwoRatesPoisson({ lambda1: 0.5, lambda2: 0.8, t1Given: 1e-9 });
  assert.ok(small.ok && small.achievedPower > 0.049 && small.achievedPower < 0.051);
});

check("NI means: ratio ordering, n>=2 floor, integer n1Given", () => {
  const tiny = computePowerNoninferiorityMeans({ sd: 1e-200, marginDelta: 1e-200 });
  assert.ok(tiny.ok && tiny.n1 === 16); // 2*(z.975+z.80)^2*(sd/margin)^2 = 2*7.849 = 15.7 -> 16/group
  const huge = computePowerNoninferiorityMeans({ sd: 0.01, marginDelta: 10 });
  assert.ok(huge.ok && huge.n1 === 2 && huge.n2 === 2);
  assert.ok(!computePowerNoninferiorityMeans({ sd: 10, marginDelta: 5, n1Given: 2.5 }).ok);
});

check("ordering overflows keep finite true values", () => {
  const dia = computeDiafiltrationExchange({
    retentateVolMl: 1e308, dilutionVolPerWashMl: 1e308, nWashes: 1,
  });
  assert.ok(dia.ok && Math.abs(dia.saltRemainingPct - 50) < 1e-9);
  const peak = computeSecondaryPeakRecirc({ cMaxPrimary: 1e308, cMaxSecondary: 1e308, tSecondaryHr: 8 });
  assert.ok(peak.ok && Math.abs(peak.recircContributionPct - 50) < 1e-9);
  const win = computeLinearVelocityWindow({ s0Um: 1e308, velocityUmPerMin: 1e308, maxDepletionPct: 10 });
  assert.ok(win.ok && Math.abs(win.maxWindowMin - 0.1) < 1e-9);
  const kpuu = computeKpuuUnboundBrain({ kp: 1e308, fuBrain: 1e-308, fuPlasma: 1e-308 });
  assert.ok(kpuu.ok && Number.isFinite(kpuu.kpuu));
  const csf = computeCsfUnboundRatio({ cCsf: 1e-308, cPlasmaTotal: 1e-308, fuPlasma: 1e-300 });
  assert.ok(csf.ok && Number.isFinite(csf.csfToCuPlasma));
  const salt = computeBufferSaltRemoval({ initialSaltMm: 500, saltRemovalPct: 99.999999, passes: 10 });
  assert.ok(salt.ok && Number.isFinite(salt.logReduction) && salt.logReduction > 79);
  const bateman = computeBatemanTmaxCmax({ doseMg: 100, vdL: 20, kaPerHr: 1e308, kePerHr: 1e-308 });
  assert.ok(bateman.ok && bateman.tMax > 0 && bateman.tMax < 1e-300 && Math.abs(bateman.cMax - 5) < 0.01);
});

check("EP25 shelf-life at small response scale (was null 'no drift')", () => {
  const r = computeClsiEp25ReagentStability({
    points: [
      { time: 0, response: 0 }, { time: 1, response: 5e-13 },
      { time: 2, response: 1e-12 }, { time: 3, response: 1.5e-12 },
    ],
    driftLimit: 1e-15, tTarget: 1,
  });
  assert.ok(r.ok && r.estimatedShelfLife !== null && r.estimatedShelfLife < 0.01);
});

check("fractional counts rejected; negative TEER flagged", () => {
  assert.ok(!computeTranswellSeedDensity({
    targetDensityPerCm2: 100000, stockCellsPerMl: 1e6, replicates: 2.5,
  }).ok);
  assert.ok(!computeAntibodyCocktailMix({ samples: 2.5, ulPerTest: 5 }).ok);
  assert.ok(!computeSlideAntibodyVolume({ slides: 2.5, dilutionDenom: 100 }).ok);
  const teer = computeTeerOhmCm2({ rSampleOhm: 100, rBlankOhm: 200, areaCm2: 0.33 });
  assert.ok(teer.ok && teer.barrierTier.startsWith("Negative"));
});

check("ok:true Infinity guards", () => {
  assert.ok(!computeInvasionIndexPct({ invadedCells: 1e308, migratedCells: 1e-308 }).ok);
  assert.ok(!computeFirstOrderKcatKm({ kObsPerS: 1e308, enzymeConcM: 1e-308 }).ok);
  assert.ok(!computeBeadEventsAcquisition({ positiveFractionPct: 5e-324 }).ok);
  assert.ok(!computeKpTotalPartition({ aucBrain: 1e308, aucPlasma: 1e-308 }).ok);
  assert.ok(!computePulmonaryAbsorptionSplit({
    lungDepositedUg: 1e308, swallowedUg: 1e308, fLung: 1, fOral: 1,
  }).ok);
});

check("p-value display does not zero small p", () => {
  const x = Array.from({ length: 20 }, (_, i) => i + 1);
  const y = Array.from({ length: 20 }, (_, i) => i + 101);
  const r = computeLepageLocationScale({ x, y });
  assert.ok(r.ok && r.pValue > 0 && r.pValue < 0.00001);
  assert.ok(JSON.stringify(r.tableData.rows).includes("e-"));
});

console.log(`${passed}/14 sweep194 c132-136 checks passed.`);
