// Sweep 194 Lane D pins (UNRUN at sweep time): Batches 137-141
// (500 -> 520 tools). Schedule validity, 0/0 likelihood ratios,
// negative concentrations, finite-output guards, p-value tail
// cancellation / display zeroing, count typing, scale thresholds.
import assert from "node:assert/strict";
import { computeBartelsRankRandomness } from "../../src/stats/column/bartels-rank-randomness";
import { computeClsiEp21TotalAnalyticalErr } from "../../src/stats/xy/clsi-ep21-total-analytical-err";
import { computeRenalClearanceAe, computeSigmaMinusKe } from "../../src/lib/pk-urinary-excretion-fe-calc";
import { computePettittChangePointRank } from "../../src/stats/column/pettitt-change-point-rank";
import { computeClsiEp34ExtendedDilution } from "../../src/stats/xy/clsi-ep34-extended-dilution";
import { computeNucleiCountScale, computeTn5TagmentationMix } from "../../src/lib/atac-seq-tn5-transposase-calc";
import { computeVmaxKmTwoDose } from "../../src/lib/pk-michaelis-menten-nonlinear-calc";
import { computePowerDiagnosticSensSpec } from "../../src/stats/column/power-diagnostic-sens-spec";
import { computeSteelDwassAllPairs } from "../../src/stats/grouped/steel-dwass-all-pairs";
import { computeSawchukKeVd, computeTwoSampleAuc24 } from "../../src/lib/vancomycin-auc-sawchuk-calc";
import { computeCoxStuartTrendSign } from "../../src/stats/column/cox-stuart-trend-sign";
import { computeClsiEp24CutoffUtility } from "../../src/stats/contingency/clsi-ep24-cutoff-utility";
import {
  computeAminoglycosideKeVd,
  computeHartfordDoseInterval,
  computePeakTroughPredict,
} from "../../src/lib/aminoglycoside-hartford-pk-calc";
import { computeFlignerPolicelloRank } from "../../src/stats/column/fligner-policello-rank";
import { computeClsiEp35SampleMatrixEq } from "../../src/stats/xy/clsi-ep35-sample-matrix-eq";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const tableText = (r: { ok: boolean; tableData?: { rows: unknown[][] } }) =>
  JSON.stringify(r.tableData?.rows ?? []);

check("vancomycin: infusion >= interval and post-next-dose sample rejected", () => {
  assert.ok(!computeSawchukKeVd({ doseMg: 1000, tInfHr: 2, tauHr: 1, c1MgL: 30, c2MgL: 15, deltaTHr: 8 }).ok,
    "tInf > tau gave trough > peak and Vd ~317 L");
  assert.ok(!computeSawchukKeVd({ doseMg: 1000, tInfHr: 1, tauHr: 12, c1MgL: 30, c2MgL: 15, deltaTHr: 12, t1PostInfHr: 1 }).ok,
    "C2 after next dose");
  assert.ok(!computeTwoSampleAuc24({ cPeakMgL: 30, cTroughMgL: 12, kePerHr: 0.1, tInfHr: 1, tauHr: 1 }).ok,
    "AUC elimination phase double-counted when tInf = tau");
  assert.ok(computeSawchukKeVd({ doseMg: 1000, tInfHr: 1, tauHr: 12, c1MgL: 30, c2MgL: 15, deltaTHr: 8, t1PostInfHr: 1 }).ok);
});

check("EP24: 0/0 likelihood ratios are undefined, not Infinity", () => {
  const neverPositive = computeClsiEp24CutoffUtility({ tp: 0, fp: 0, fn: 10, tn: 90 });
  assert.ok(neverPositive.ok && neverPositive.lrPos === null, "LR+ 0/0");
  assert.ok(neverPositive.ok && tableText(neverPositive).includes("n/a"));
  const neverNegative = computeClsiEp24CutoffUtility({ tp: 10, fp: 10, fn: 0, tn: 0 });
  assert.ok(neverNegative.ok && neverNegative.lrNeg === null, "LR- 0/0");
  const perfect = computeClsiEp24CutoffUtility({ tp: 10, fp: 0, fn: 0, tn: 90 });
  assert.ok(perfect.ok && perfect.lrPos === null && perfect.lrNeg === 0 && tableText(perfect).includes("∞"), "true infinite LR+ shown as ∞, field null");
  assert.ok(!computeClsiEp24CutoffUtility({ tp: 2 ** 53, fp: 10, fn: 10, tn: 90 }).ok, "unsafe integer count");
});

check("EP34/EP35: negative concentrations rejected; EP34 CI verdict exposed", () => {
  assert.ok(!computeClsiEp34ExtendedDilution({
    points: [{ observed: -100, expected: 100 }, { observed: 200, expected: 100 }, { observed: 200, expected: 100 }],
    dilutionFactor: 10,
  }).ok, "mean recovery 100% PASS from a negative observed value");
  const wild = computeClsiEp34ExtendedDilution({
    points: [{ observed: 50, expected: 100 }, { observed: 100, expected: 100 }, { observed: 150, expected: 100 }],
    dilutionFactor: 10, allowablePct: 10,
  });
  assert.ok(wild.ok && wild.passed && !wild.ciPass, "mean passes, CI must be flagged");
  assert.ok(wild.ok && tableText(wild).includes("CI exceeds limit"));
  assert.ok(!computeClsiEp35SampleMatrixEq({
    pairs: Array.from({ length: 5 }, () => ({ alternate: -50, reference: 100 })),
  }).ok, "negative alternate-matrix value");
});

check("finite-output guards: no ok:true with NaN/Infinity", () => {
  assert.ok(!computeSigmaMinusKe({ aeInfMg: 100, aeCumulativeTMg: 0, timeHr: 4 }).ok,
    "zero excretion gave ke=0, half-life Infinity");
  assert.ok(!computeRenalClearanceAe({ aeIntervalMg: 1e308, aucIntervalMgHrL: 1e-308 }).ok);
  assert.ok(!computeClsiEp21TotalAnalyticalErr({
    pairs: Array.from({ length: 10 }, () => ({ candidate: 1e308, comparative: -1e308 })),
    teaLimit: 2,
  }).ok, "absolute difference overflow");
  assert.ok(!computeClsiEp34ExtendedDilution({
    points: [{ observed: 98, expected: 100 }, { observed: 101, expected: 100 }, { observed: 99, expected: 100 }],
    dilutionFactor: 10, alpha: 1e-17,
  }).ok, "alpha so small that 1-alpha/2 rounds to 1 (t quantile NaN)");
  assert.ok(!computeClsiEp35SampleMatrixEq({
    pairs: Array.from({ length: 5 }, () => ({ alternate: 101, reference: 100 })),
    alpha: 1e-17,
  }).ok);
  assert.ok(!computePowerDiagnosticSensSpec({ sens: 0.9, spec: 0.85, prevalence: 0.2, alpha: 1e-17 }).ok,
    "z quantile NaN");
  assert.ok(!computePowerDiagnosticSensSpec({ sens: 0.9, spec: 0.85, prevalence: 0.2, halfWidth: 1e-200 }).ok,
    "halfWidth^2 underflows to 0");
  assert.ok(!computePowerDiagnosticSensSpec({ sens: 0.9, spec: 0.85, prevalence: 1e-320 }).ok,
    "total N overflow at denormal prevalence");
  assert.ok(!computeHartfordDoseInterval({ weightKg: 1e308, crclMlMin: 80 }).ok, "dose overflow");
  assert.ok(!computePeakTroughPredict({ doseMg: 490, vdL: 23, kePerHr: 1e-320 }).ok,
    "1-exp(-ke*tau) underflows to 0, peak Infinity");
});

check("EP21 percent mode: small-scale comparative values are valid", () => {
  const r = computeClsiEp21TotalAnalyticalErr({
    pairs: Array.from({ length: 10 }, () => ({ candidate: 2e-13, comparative: 1e-13 })),
    teaLimit: 150, mode: "percent",
  });
  assert.ok(r.ok && Math.abs(r.taeHigh - 100) < 1e-9, "100% difference at 1e-13 scale");
});

check("p-values: no tail cancellation to exact 0, no 0.00000 display", () => {
  const sorted = computeBartelsRankRandomness({ values: Array.from({ length: 100 }, (_, i) => i + 1) });
  assert.ok(sorted.ok && sorted.pValue > 0 && sorted.pValue < 1e-15, "Bartels p tail");
  assert.ok(sorted.ok && tableText(sorted).includes("<0.00001"));
  const steel = computeSteelDwassAllPairs({
    groups: [Array.from({ length: 20 }, (_, i) => i + 1),
             Array.from({ length: 20 }, (_, i) => i + 101),
             Array.from({ length: 20 }, (_, i) => i + 201)],
  });
  assert.ok(steel.ok && steel.pairs.every((p) => p.pRaw > 0 && p.pAdj > 0), "Steel-Dwass p tail");
  const fp = computeFlignerPolicelloRank({
    x: Array.from({ length: 20 }, (_, i) => i + 1),
    y: Array.from({ length: 20 }, (_, i) => i + 11),
  });
  assert.ok(fp.ok && fp.pValue > 0 && fp.pValue < 0.001, "Fligner-Policello p tail");
  const pettitt = computePettittChangePointRank({
    values: [...Array.from({ length: 20 }, (_, i) => 1 + (i % 2)),
             ...Array.from({ length: 20 }, (_, i) => 10 + (i % 2))],
  });
  assert.ok(pettitt.ok && tableText(pettitt).includes("<0.00001"), "Pettitt display");
  const cox = computeCoxStuartTrendSign({ values: Array.from({ length: 40 }, (_, i) => i + 1) });
  assert.ok(cox.ok && cox.pValue > 0 && tableText(cox).includes("<0.00001"), "Cox-Stuart display");
});

check("aminoglycoside Vd: post-infusion C1 extrapolated back to peak", () => {
  const atPeak = computeAminoglycosideKeVd({ c1MgL: 20, c2MgL: 5, deltaTHr: 6, doseMg: 490, tInfHr: 0.5 });
  const later = computeAminoglycosideKeVd({ c1MgL: 20, c2MgL: 5, deltaTHr: 6, doseMg: 490, tInfHr: 0.5, t1PostInfHr: 1 });
  assert.ok(atPeak.ok && later.ok && later.vdL < atPeak.vdL, "later sample, smaller Vd");
  assert.ok(atPeak.ok && later.ok &&
    Math.abs(later.vdL / atPeak.vdL - Math.exp(-atPeak.kePerHr)) < 1e-9, "Vd scales by e^(-ke*t1)");
});

check("count typing and relative scale thresholds", () => {
  assert.ok(!computeTn5TagmentationMix({ samples: 1.5 }).ok, "fractional samples");
  assert.ok(!computeNucleiCountScale({ stockNucleiPerUl: 2500, replicates: 1.5 }).ok, "fractional replicates");
  const fit = computeVmaxKmTwoDose({ r1MgDay: 3e-10, css1MgL: 6e-10, r2MgDay: 4e-10, css2MgL: 16e-10 });
  assert.ok(fit.ok && Math.abs(fit.vmaxMgDay - 5e-10) < 1e-22 && Math.abs(fit.kmMgL - 4e-10) < 1e-22,
    "small-scale two-dose pairs are distinct");
});

console.log(`${passed}/${passed} sweep194 d137-141 pins passed.`);
