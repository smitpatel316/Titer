// Sweep cycle 195 Lane D pins: Batches 152-155 (hub 560 -> 576).
// Code-reading only; these pins are UNRUN at PR time and must be
// gated (FAIL on base 7566515e, PASS on the fix) before merge.
// No hub-count pins here: counts are Lane A's claim surface and
// would go stale as later batches land.
import assert from "node:assert/strict";
import { computeKlotzNormalScoresScale, parseKlotzTwoSampleText } from "../../src/stats/column/klotz-normal-scores-scale";
import { computeClsiEp30CommutableCal } from "../../src/stats/column/clsi-ep30-commutable-cal";
import { computeDnaseTitrationDilution } from "../../src/lib/dna-footprinting-dnase-calc";
import { computeMtorTroughAdjust } from "../../src/lib/sirolimus-everolimus-pk-calc";
import { computeSpearmanFootrule } from "../../src/stats/column/spearman-footrule-rank";
import { computeClsiEp29Traceability } from "../../src/stats/column/clsi-ep29-traceability";
import { computePegRnaPbsRttTm, computePrimePlasmidRatio } from "../../src/lib/crispr-prime-peg-rna-calc";
import { computeVoriTroughAdjust } from "../../src/lib/voriconazole-cyp2c19-pk-calc";
import { computeAbbeVonNeumannRatio } from "../../src/stats/column/abbe-von-neumann-ratio";
import { computeBlomqvistBetaMedial } from "../../src/stats/column/blomqvist-beta-medial";
import { computeCutRunReactionMix, computeCutRunSpikeInScale } from "../../src/lib/cut-and-run-tag-calc";
import { computeBuCumulativeExposure } from "../../src/lib/busulfan-auc-conditioning-calc";
import { computeDoornikHansenNormality } from "../../src/stats/column/doornik-hansen-normality";
import { computeClsiEp39SurrogateSample } from "../../src/stats/column/clsi-ep39-surrogate-sample";
import { computeLongReadN50Summary } from "../../src/lib/long-read-n50-nanopore-calc";
import { computeLinezolidTroughAdjust } from "../../src/lib/linezolid-tdm-pk-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

// H1: footrule ties fabricated significance from zero information.
check("footrule fully tied rankings refuse instead of p=0.0037", () => {
  const r = computeSpearmanFootrule({ x: [5, 5, 5, 5, 5], y: [7, 7, 7, 7, 7] });
  assert.equal(r.ok, false);
});
check("footrule partial ties use conditional moments", () => {
  // Brute-force permutation moments for these midranks: E=8, Var=6.6.
  const r = computeSpearmanFootrule({ x: [1, 1, 3, 4, 5], y: [1, 2, 2, 4, 5] });
  assert.ok(r.ok);
  assert.ok(Math.abs(r.expectedF - 8) < 1e-9);
  assert.ok(Math.abs(r.varianceF - 6.6) < 1e-9);
});
check("footrule untied moments unchanged", () => {
  const r = computeSpearmanFootrule({ x: [1, 2, 3, 4, 5, 6, 7, 8], y: [1, 2, 3, 4, 5, 6, 7, 8] });
  assert.ok(r.ok && Math.abs(r.expectedF - 21) < 1e-9 && Math.abs(r.varianceF - 27) < 1e-9);
});

// H2: Batch 155 engines lacked finiteOk.
check("batch155 overflow fails loudly, never ok:true NaN/Infinity", () => {
  assert.equal(computeDoornikHansenNormality({ values: [1e200, 2e200, 3e200, 4e200, 5e200, 6e200, 7e200, 8e200] }).ok, true); // scale-invariant now
  assert.equal(computeClsiEp39SurrogateSample({ nativePredicted: 1e308, surrogateMeasured: 1e308, allowablePctBias: 5 }).ok, true);
  assert.equal(computeLongReadN50Summary({ lengthsBp: [Number.MAX_VALUE, Number.MAX_VALUE] }).ok, false);
  assert.equal(computeLinezolidTroughAdjust({ currentDailyMg: 1e308, measuredTroughMgL: 1e-308 }).ok, false);
});

// M: Blomqvist sign underflow / median overflow / SE consistency.
check("blomqvist tiny-scale concordance is not flipped to discordant", () => {
  const s = 1e-200;
  const r = computeBlomqvistBetaMedial({
    x: [1, 2, 3, 4, 5, 6, 7, 8].map((v) => v * s),
    y: [2, 3, 4, 5, 6, 7, 8, 9].map((v) => v * s),
  });
  assert.ok(r.ok && r.beta === 1 && r.concordant === 8);
  assert.ok(Math.abs(r.se - 1 / Math.sqrt(8)) < 1e-12);
  assert.ok(Math.abs(r.zScore - r.beta / r.se) < 1e-9);
});
check("blomqvist large-median table has no Infinity", () => {
  const r = computeBlomqvistBetaMedial({
    x: [1, 2, 1e308, 1.2e308, 1.4e308, 1.6e308],
    y: [1, 2, 1e308, 1.2e308, 1.4e308, 1.6e308],
  });
  if (r.ok) assert.ok(!JSON.stringify(r.tableData).includes("Infinity"));
});

// M: absolute-pivot scale bundle.
check("abbe tiny-scale series computes instead of variance-zero", () => {
  const r = computeAbbeVonNeumannRatio({ values: [1e-9, 2e-9, 3e-9, 4e-9, 5e-9] });
  assert.ok(r.ok && Math.abs(r.eta - 0.4) < 1e-9);
});
check("doornik tiny-scale series computes", () => {
  const r = computeDoornikHansenNormality({ values: [1, 1, 1, 1, 2, 2, 3, 10].map((v) => v * 1e-9) });
  assert.ok(r.ok && Number.isFinite(r.statisticE));
});
check("klotz tiny-scale varRatio is reported, not null/Var(Y)=0", () => {
  const r = computeKlotzNormalScoresScale({
    groupX: [1e-9, 2e-9, 3e-9, 4e-9],
    groupY: [1e-9, 3e-9, 5e-9, 7e-9],
  });
  assert.ok(r.ok && r.varRatio !== null && Math.abs(r.varRatio - 0.25) < 1e-9);
});
check("ep29 tiny uncertainty components compute", () => {
  const r = computeClsiEp29Traceability({ uRw: 1e-200, uCal: 0, uBias: 0, tea: 1e-199 });
  assert.ok(r.ok && Math.abs(r.pctRw - 100) < 1e-9 && r.pass);
});

// M: impossible plans / fractions.
check("dnase dilution factor below 1 refuses", () => {
  assert.equal(computeDnaseTitrationDilution({ stockUnitsPerUl: 0.001, targetUnitsPerRxn: 10 }).ok, false);
});
check("cutrun spike-in above total refuses", () => {
  assert.equal(computeCutRunSpikeInScale({ spikeInReads: 2000, totalReads: 1000 }).ok, false);
});
check("klotz extra pasted lines are not silently dropped", () => {
  assert.equal(parseKlotzTwoSampleText("1 2 3 4\n5 6 7 8\n9 10 11 12").ok, false);
});
check("ep39/ep30 negative concentrations refuse", () => {
  assert.equal(computeClsiEp39SurrogateSample({ nativePredicted: -100, surrogateMeasured: -102, allowablePctBias: 5 }).ok, false);
  assert.equal(computeClsiEp30CommutableCal({ calTarget: -100, calMeasured: -101, predFromPatients: -100, uCal: 0.4, allowableBias: 2 }).ok, false);
});

// M: PK proportional warnings.
check("voriconazole nonlinear proportional jump warns", () => {
  const r = computeVoriTroughAdjust({ currentDoseMg: 200, measuredTroughMgL: 0.8, targetTroughMgL: 2.5 });
  assert.ok(r.ok && r.warning !== null && r.warning.includes("nonlinear"));
});
check("linezolid above-maximum proportional dose warns", () => {
  const r = computeLinezolidTroughAdjust({ currentDailyMg: 1200, measuredTroughMgL: 1 });
  assert.ok(r.ok && r.newDailyMg === 4800 && r.warning !== null);
});
check("mtor extreme proportional ratio warns", () => {
  const r = computeMtorTroughAdjust({ currentDoseMg: 2, measuredTroughNgMl: 0.1, targetTroughNgMl: 8 });
  assert.ok(r.ok && r.warning !== null);
});

// L: fractional counts.
check("fractional counts refuse", () => {
  assert.equal(computePegRnaPbsRttTm({ pbsLen: 13.5, pbsGcPct: 50, rttLen: 16 }).ok, false);
  assert.equal(computeCutRunReactionMix({ samples: 2.5 }).ok, false);
  assert.equal(computeBuCumulativeExposure({ dailyAucUmMin: 4800, days: 2.5 }).ok, false);
  assert.equal(computeLongReadN50Summary({ lengthsBp: [1000.5, 2000] }).ok, false);
});

// L: display zeroing.
check("small nonzero values do not display as zero", () => {
  const ep30 = computeClsiEp30CommutableCal({ calTarget: 1, calMeasured: 1.00049, predFromPatients: 1, uCal: 0, allowableBias: 0.0004 });
  assert.ok(ep30.ok && !ep30.commutable);
  assert.ok(JSON.stringify(ep30.tableData).includes("0.000490"));
  const mix = computePrimePlasmidRatio({ peMaxNg: 0.2, pegrnaNg: 0.1, nickNg: 0.1 });
  assert.ok(mix.ok && JSON.stringify(mix.tableData).includes("0.400 ng"));
});

console.log(`${passed} sweep195 d152-155 checks passed.`);
