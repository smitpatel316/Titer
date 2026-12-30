// Sweep 195 Lane B pins: Batches 146-148 (code-reading audit, pins UNRUN).
// Confirmed: Wilcoxon-Pratt normal-approx p flips alpha (exact p now);
// Cochran/Hartley absolute 1e-18 variance pivots + Cochran C=1 rejected
// by finiteOk + Hartley p not an upper bound at unequal df; EMSA
// fraction-bound overflow to 0% + impossible poly(dI-dC) volume; EP23
// "Low Risk" at negative sigma / fractional patients; valproate alpha
// silent cap contradicting adjusted total; histology 0-section yield;
// display-zeroing (Kd/TE/RNase/CBZ/EP37 bias) + EP37 "100% CI" label;
// silent dialog defaults labelled, EP23 N/Ped inputs exposed.
import assert from "node:assert/strict";
import { computeCochranCOutlierVar } from "../../src/stats/column/cochran-c-outlier-var";
import { computeClsiEp27ErrorGrid } from "../../src/stats/xy/clsi-ep27-error-grid";
import {
  computeEthanolDehydrationSeries,
  computeFormalinFixationTime,
  computeParaffinBlockTrimYield,
} from "../../src/lib/histology-paraffin-fixation-calc";
import {
  computeCbzMaintenanceDose,
  computeCbzSteadyStateCss,
} from "../../src/lib/carbamazepine-autoinduction-pk-calc";
import { computeWilcoxonPrattZero } from "../../src/stats/column/wilcoxon-pratt-zero";
import { computeClsiEp23QcPlanRisk } from "../../src/stats/column/clsi-ep23-qc-plan-risk";
import {
  computeEmsaApparentKdHill,
  computeEmsaBoundFraction,
  computeEmsaPolyDidcMix,
} from "../../src/lib/emsa-gel-shift-kd-calc";
import { computeValproateAlbuminAdjust } from "../../src/lib/valproate-free-fraction-pk-calc";
import { computeHartleyFmaxVariance } from "../../src/stats/column/hartley-fmax-variance";
import { computeClsiEp37CommutableRm } from "../../src/stats/xy/clsi-ep37-commutable-rm";
import {
  computeRiboFootprintRnaseDigest,
  computeRiboSucroseGradientPrep,
  computeRiboTranslationEfficiency,
} from "../../src/lib/ribosome-profiling-rpkm-calc";
import { computeTacrolimusDoseRatioAdj } from "../../src/lib/tacrolimus-trough-pk-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }
const cell = (rows: (string | null)[][], r: number, c: number) => String(rows[r][c]);

check("Wilcoxon-Pratt exact p: demo 0.0625, one nonzero among zeros p=1, ties", () => {
  const demo = computeWilcoxonPrattZero({
    pairs: [
      { x: 10, y: 10 }, { x: 12, y: 10 }, { x: 15, y: 10 }, { x: 11, y: 10 },
      { x: 14, y: 10 }, { x: 10, y: 10 }, { x: 13, y: 10 },
    ],
  });
  assert.ok(demo.ok && demo.exactP && Math.abs(demo.pValue - 0.0625) < 1e-12);
  const one = computeWilcoxonPrattZero({
    pairs: [{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }],
  });
  assert.ok(one.ok && one.exactP && one.pValue === 1);
  const tied = computeWilcoxonPrattZero({
    pairs: [{ x: 2, y: 1 }, { x: 2, y: 1 }, { x: 0, y: 1 }, { x: 3, y: 1 }, { x: 1, y: 1 }],
  });
  assert.ok(tied.ok && tied.tPlus === 11 && Math.abs(tied.pValue - 0.5) < 1e-12);
});

check("Cochran C: small-unit scale, C=1 extreme, tied max note", () => {
  const small = computeCochranCOutlierVar({
    groups: [[10, 11, 10, 9], [12, 11, 13, 12], [2, 10, 18, 26]]
      .map((g) => g.map((v) => v * 1e-11)),
  });
  assert.ok(small.ok && small.cStat > 0.95 && small.pValue < 0.01);
  const extreme = computeCochranCOutlierVar({ groups: [[5, 5, 5], [1, 2, 3]] });
  assert.ok(extreme.ok && extreme.cStat === 1 && extreme.fStat === null && extreme.pValue === 0);
  assert.ok(cell(extreme.tableData.rows, 2, 1).includes("∞"));
  const tied = computeCochranCOutlierVar({ groups: [[1, 2, 3], [1, 2, 3], [5, 5, 5]] });
  assert.ok(tied.ok && Math.abs(tied.cStat - 0.5) < 1e-12);
  assert.ok(cell(tied.tableData.rows, 1, 2).includes("tied at max"));
  assert.ok(!computeCochranCOutlierVar({ groups: [[5, 5, 5], [6, 6, 6]] }).ok);
});

check("Hartley Fmax: small-unit scale, p=1 at fMax=1 unequal df, order-invariant", () => {
  const small = computeHartleyFmaxVariance({
    groups: [[10, 11, 10, 9], [12, 11, 13, 12], [2, 10, 18, 26]]
      .map((g) => g.map((v) => v * 1e-11)),
  });
  assert.ok(small.ok && Math.abs(small.fMax - 160) < 1e-6 && small.pValueUpper < 0.05);
  const equal = computeHartleyFmaxVariance({
    groups: [[0, 2, 4], [-3, -1, 0, 0, 1, 3]],
  });
  assert.ok(equal.ok && Math.abs(equal.fMax - 1) < 1e-12);
  assert.ok(Math.abs(equal.pValueUpper - 1) < 1e-9);
  const reversed = computeHartleyFmaxVariance({
    groups: [[-3, -1, 0, 0, 1, 3], [0, 2, 4]],
  });
  assert.ok(reversed.ok && Math.abs(reversed.pValueUpper - equal.pValueUpper) < 1e-12);
});

check("EP27 clean: demo all zone A / ISO 100%", () => {
  const r = computeClsiEp27ErrorGrid({
    pairs: [
      { ref: 65, test: 62 }, { ref: 95, test: 102 }, { ref: 140, test: 135 },
      { ref: 210, test: 225 }, { ref: 300, test: 280 },
    ],
  });
  assert.ok(r.ok && r.counts.A === 5 && r.isoPassPct === 100);
});

check("EP23: negative sigma is High Risk even at Ped=1; fractional patients rejected", () => {
  const bad = computeClsiEp23QcPlanRisk({
    teaPct: 10, biasPct: 20, cvPct: 1.5, patientsPerQcRun: 10, ped: 1,
  });
  assert.ok(bad.ok && bad.sigma < 0 && bad.expectedNuf === 0 && bad.riskTier.startsWith("High"));
  assert.ok(!computeClsiEp23QcPlanRisk({
    teaPct: 10, biasPct: 1, cvPct: 1.5, patientsPerQcRun: 10.5, ped: 0.9,
  }).ok);
  const demo = computeClsiEp23QcPlanRisk({ teaPct: 10, biasPct: 1, cvPct: 1.5 });
  assert.ok(demo.ok && Math.abs(demo.sigma - 6) < 1e-9 && demo.riskTier.startsWith("High"));
});

check("EMSA: equal 1e308 bands are 50% bound; impossible poly volume; Kd display", () => {
  const b = computeEmsaBoundFraction({ shiftedIntensity: 1e308, freeIntensity: 1e308 });
  assert.ok(b.ok && Math.abs(b.fractionBound - 0.5) < 1e-12);
  assert.ok(!computeEmsaPolyDidcMix({
    nLanes: 10, polyPerLaneUg: 100, stockMgMl: 1, rxnVolUl: 20,
  }).ok);
  const kd = computeEmsaApparentKdHill({ proteinNm: 0.001, fractionBound: 0.5, hillN: 1 });
  assert.ok(kd.ok && cell(kd.tableData.rows, 1, 1).includes("0.001"));
});

check("valproate albumin: model boundary at 0.4, no silent alpha cap", () => {
  assert.ok(!computeValproateAlbuminAdjust({ totalMcgMl: 80, albuminGDl: 0.4 }).ok);
  const low = computeValproateAlbuminAdjust({ totalMcgMl: 80, albuminGDl: 0.5 });
  assert.ok(low.ok && Math.abs(low.estimatedAlphaPct - 80) < 1e-9);
  assert.ok(Math.abs(low.adjustedTotalMcgMl - 640) < 1e-9);
});

check("histology: sub-section depth rejected; small volumes not display-zeroed", () => {
  assert.ok(!computeParaffinBlockTrimYield({ tissueDepthMm: 0.001, sectionThicknessUm: 5 }).ok);
  const fx = computeFormalinFixationTime({ thicknessMm: 0.01 });
  assert.ok(fx.ok && cell(fx.tableData.rows, 0, 1).includes("0.005"));
  const et = computeEthanolDehydrationSeries({ targetPct: 0.1, totalVolMl: 10 });
  assert.ok(et.ok && cell(et.tableData.rows, 0, 1).includes("0.01"));
});

check("CBZ/tacrolimus cautions and small-value display", () => {
  const dose = computeCbzMaintenanceDose({ targetCssMgL: 20, clearanceLHr: 10, bioavailability: 0.8 });
  assert.ok(dose.ok && Math.abs(dose.dailyDoseMg - 6000) < 1e-9);
  assert.ok(cell(dose.tableData.rows, 1, 1).includes("caution"));
  const css = computeCbzSteadyStateCss({ dailyDoseMg: 1, clearanceLHr: 100, bioavailability: 0.8 });
  assert.ok(css.ok && cell(css.tableData.rows, 0, 1).includes("0.0003333"));
  const adj = computeTacrolimusDoseRatioAdj({ currentDailyMg: 4, currentC0NgMl: 0.5, targetC0NgMl: 8 });
  assert.ok(adj.ok && Math.abs(adj.newDailyDoseMg - 64) < 1e-9);
  assert.ok(cell(adj.tableData.rows, 1, 1).includes("caution"));
});

check("EP37: 99.9% CI label (not 100%), small bias display", () => {
  const pairs = Array.from({ length: 10 }, (_, i) => ({ x: 10 * (i + 1), y: 10 * (i + 1) + 0.1 }));
  const r = computeClsiEp37CommutableRm({
    pairs, xRm: 50, yRm: 50.1, maxAllowableC: 2, alpha: 0.001,
  });
  assert.ok(r.ok && cell(r.tableData.rows, 2, 0).startsWith("99.9%"));
  const small = computeClsiEp37CommutableRm({
    pairs: Array.from({ length: 10 }, () => ({ x: 1000, y: 1000.0004 })),
    xRm: 1000, yRm: 1000.0004, maxAllowableC: 1,
  });
  assert.ok(small.ok && cell(small.tableData.rows, 0, 1).includes("0.0004"));
});

check("ribo-seq: TE/RNase display precision, sucrose final-volume label", () => {
  const te = computeRiboTranslationEfficiency({ rpfRpkm: 1, rnaRpkm: 10000 });
  assert.ok(te.ok && cell(te.tableData.rows, 0, 1).includes("0.0001"));
  const rn = computeRiboFootprintRnaseDigest({ rnaMassUg: 0.001 });
  assert.ok(rn.ok && cell(rn.tableData.rows, 1, 1).includes("0.000005"));
  const sg = computeRiboSucroseGradientPrep({ targetPctWV: 30, totalVolMl: 50 });
  assert.ok(sg.ok && cell(sg.tableData.rows, 1, 0).includes("bring to"));
});

console.log(`${passed}/11 sweep195 b146-148 checks passed.`);
