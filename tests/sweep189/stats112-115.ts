// Sweep 189 Lane B pins: new stats tools, Batches 112-115 (UNRUN —
// code-reading sweep; pins authored against the fixes in this branch).
import assert from "node:assert/strict";
import { computeLjungBoxArch, parseResidualText } from "../../src/stats/column/ljung-box-arch";
import { computeMethylationBetaM, parseMethylationText } from "../../src/stats/column/dna-methylation-beta-mvalue";
import { computeChowBreak, parseChowText } from "../../src/stats/column/chow-structural-break";
import { computeVariantAlleleFrequency, parseVariantCountsText } from "../../src/stats/column/variant-allele-frequency";
import { computeDieboldMariano, parseLossDiffText } from "../../src/stats/column/diebold-mariano-forecast";
import { computeCopyNumberLog2, parseCnSegmentText } from "../../src/stats/column/copy-number-log2ratio";
import { computeHartungKnapp, parseStudyEffectText } from "../../src/stats/column/hartung-knapp-meta";
import { computeFrip, parseFripText } from "../../src/stats/column/atac-chip-frip";

const approx = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

// Header-swallow family: a corrupt NaN/Inf first data row/token is an
// error, not a header, in every Batch 112-115 parser. Real headers pass.
assert.ok(!parseResidualText("NaN 0.1 -0.2 0.3 -0.1 0.2 -0.3 0.1 0.05 -0.15 0.25 -0.05 0.12 -0.22 0.18 -0.08 0.28 -0.12 0.02 -0.18 0.22").ok);
assert.ok(!parseLossDiffText("Inf 0.1 0.2 0.1 0.3 0.2 0.1 0.2 0.3 0.1 0.2").ok);
assert.ok(!parseMethylationText("NaN,NaN\n0.8,0.2\n0.7,0.3\n0.4,0.4").ok);
assert.ok(!parseChowText("NaN,NaN,NaN\n1,2,0\n2,4,0\n3,6,0\n4,8,0\n5,10,0\n1,5,1\n2,7,1\n3,9,1\n4,11,1\n5,13,1").ok);
assert.ok(!parseVariantCountsText("NaN,Inf\n25,75").ok);
assert.ok(!parseCnSegmentText("NaN,NaN\n1.4,500\n0.05,2000\n-1.2,300").ok);
assert.ok(!parseStudyEffectText("NaN,NaN\n0.5,0.1\n0.3,0.15\n0.7,0.2").ok);
assert.ok(!parseFripText("NaN,NaN\n8000000,20000000").ok);
assert.ok(parseResidualText("residual\n0.1 -0.2 0.3 -0.1 0.2 -0.3 0.1 0.05 -0.15 0.25 -0.05 0.12 -0.22 0.18 -0.08 0.28 -0.12 0.02 -0.18 0.22").ok);
assert.ok(parseMethylationText("case,control\n0.8,0.2\n0.7,0.3\n0.4,0.4").ok);

// Ljung-Box/ARCH: scale invariance at 1e200 and 1e-200.
const resid = Array.from({ length: 40 }, (_, i) => (i % 2 ? -1 : 1) + (i % 3) * 0.01);
const lb = computeLjungBoxArch({ values: resid, lags: 5 });
const lbBig = computeLjungBoxArch({ values: resid.map((v) => v * 1e200), lags: 5 });
const lbSmall = computeLjungBoxArch({ values: resid.map((v) => v * 1e-200), lags: 5 });
assert.ok(lb.ok && lbBig.ok && approx(lbBig.q, lb.q, 1e-9) && approx(lbBig.archLm, lb.archLm, 1e-9));
assert.ok(lb.ok && lbSmall.ok && approx(lbSmall.q, lb.q, 1e-9) && approx(lbSmall.archLm, lb.archLm, 1e-9));
// ARCH saturation: n=21, lags=10 gives 11 observations, 11 parameters.
assert.ok(!computeLjungBoxArch({ values: resid.slice(0, 21), lags: 10 }).ok);
// Duplicate squared-lag columns (alternating magnitudes) still give a
// finite ARCH-LM bounded by the observation count, not a singular error.
const dup = computeLjungBoxArch({ values: Array.from({ length: 40 }, (_, i) => (i % 2 ? 2 : 1)), lags: 5 });
assert.ok(dup.ok && dup.archLm >= 0 && dup.archLm <= 35 && dup.archP >= 0 && dup.archP <= 1);

// Methylation: exact 0.2 delta via 0.7 - 0.5 counts as hyper.
const meth = computeMethylationBetaM({ sites: [
  { caseBeta: 0.7, controlBeta: 0.5 }, { caseBeta: 0.5, controlBeta: 0.5 },
  { caseBeta: 0.5, controlBeta: 0.5 }] });
assert.ok(meth.ok && meth.hyper === 1 && meth.hypo === 0);

// Chow: large-offset x and extreme y scales give the same F.
const chowPts = (xOff: number, yScale: number) => [
  ...[1, 2, 3, 4, 5, 6].map((x) => ({ x: x + xOff, y: (2 * x + (x % 2 ? 0.1 : -0.1)) * yScale, regime: 0 as const })),
  ...[1, 2, 3, 4, 5, 6].map((x) => ({ x: x + xOff, y: (2 * x + 3 + (x % 2 ? 0.1 : -0.1)) * yScale, regime: 1 as const })),
];
const chow = computeChowBreak({ points: chowPts(0, 1) });
const chowOff = computeChowBreak({ points: chowPts(1e15, 1) });
const chowBig = computeChowBreak({ points: chowPts(0, 1e200) });
const chowSmall = computeChowBreak({ points: chowPts(0, 1e-200) });
assert.ok(chow.ok && chowOff.ok && approx(chowOff.f, chow.f, 1e-6));
assert.ok(chow.ok && chowBig.ok && approx(chowBig.f, chow.f, 1e-9));
assert.ok(chow.ok && chowSmall.ok && approx(chowSmall.f, chow.f, 1e-9));

// VAF: detection depth is not capped at a fabricated 100001.
const vaf = computeVariantAlleleFrequency({ variants: [{ alt: 25, ref: 75 }] });
assert.ok(vaf.ok && vaf.depthForDetection === 124);
const vafTiny = computeVariantAlleleFrequency({ variants: [{ alt: 25, ref: 75 }], targetVaf: 1e-6 });
assert.ok(vafTiny.ok && vafTiny.depthForDetection > 6_000_000 && vafTiny.depthForDetection < 6_600_000);
assert.ok(!computeVariantAlleleFrequency({ variants: [{ alt: 25, ref: 75 }], targetVaf: 1e-18 }).ok);
// Mean depth does not overflow when the mean itself is representable.
const vafDeep = computeVariantAlleleFrequency({ variants: [
  { alt: 5e307, ref: 5e307 }, { alt: 5e307, ref: 5e307 }, { alt: 5e307, ref: 5e307 }] });
assert.ok(vafDeep.ok && approx(vafDeep.meanDepth, 1e308, 1e-12) && approx(vafDeep.firstVaf, 0.5, 1e-12));

// Diebold-Mariano: 1e200-scale differentials must not return dm=0, p=1.
const diffs = Array.from({ length: 30 }, (_, i) => 0.2 + (i % 3) * 0.02);
const dm = computeDieboldMariano({ values: diffs });
const dmBig = computeDieboldMariano({ values: diffs.map((v) => v * 1e200) });
const dmSmall = computeDieboldMariano({ values: diffs.map((v) => v * 1e-200) });
assert.ok(dm.ok && dmBig.ok && approx(dmBig.dm, dm.dm, 1e-9) && dmBig.p < 0.001);
assert.ok(dm.ok && dmSmall.ok && approx(dmSmall.dm, dm.dm, 1e-9));

// Copy number: length scale invariance at 1e308 and 1e-308 kb.
const cnSegs = (len: number) => [
  { log2Ratio: 1.4, lengthKb: 500 * len }, { log2Ratio: 0.05, lengthKb: 2000 * len },
  { log2Ratio: -1.2, lengthKb: 300 * len }, { log2Ratio: 0.4, lengthKb: 800 * len }];
const cn = computeCopyNumberLog2({ segments: cnSegs(1) });
const cnEq = (len: number) => [
  { log2Ratio: 1, lengthKb: len }, { log2Ratio: -1, lengthKb: len },
  { log2Ratio: 0, lengthKb: len }];
const cnBig = computeCopyNumberLog2({ segments: cnEq(1e308) });
const cnSmall = computeCopyNumberLog2({ segments: cnEq(1e-308) });
assert.ok(cn.ok && cnBig.ok && approx(cnBig.weightedMeanLog2, 0, 1e-12)
  && approx(cnBig.fractionAltered, 2 / 3, 1e-12));
assert.ok(cnSmall.ok && approx(cnSmall.weightedMeanLog2, 0, 1e-12)
  && approx(cnSmall.fractionAltered, 2 / 3, 1e-12));

// Hartung-Knapp: prediction interval uses t(k-2); at k=3 the half-width
// is ~14.7, not the ~5.0 that t(k-1) gave.
const hkPi = computeHartungKnapp({ studies: [
  { effect: 0, se: 0.1 }, { effect: 1, se: 0.1 }, { effect: 2, se: 0.1 }] });
assert.ok(hkPi.ok && hkPi.piHi - hkPi.pooled > 10);
// Identical effects: HK SE floored at conventional RE SE (0.05), CI has
// positive width instead of collapsing to the pooled point.
const hkSame = computeHartungKnapp({ studies: [
  { effect: 0.5, se: 0.1 }, { effect: 0.5, se: 0.1 },
  { effect: 0.5, se: 0.1 }, { effect: 0.5, se: 0.1 }] });
assert.ok(hkSame.ok && approx(hkSame.hkSe, 0.05, 1e-9) && hkSame.ciHi > hkSame.ciLo);
// Tiny SEs: normalized weights keep tau^2 / pooled / HK SE finite.
const hkTinySe = computeHartungKnapp({ studies: [
  { effect: 0.3, se: 1e-200 }, { effect: 0.5, se: 1e-200 }, { effect: 0.7, se: 1e-200 }] });
assert.ok(hkTinySe.ok && approx(hkTinySe.pooled, 0.5, 1e-9)
  && approx(hkTinySe.tau2, 0.04, 1e-9) && approx(hkTinySe.hkSe, Math.sqrt(0.04 / 3), 1e-9));
// Huge SEs with proportionally huge effects: pooled stays finite.
const hkHuge = computeHartungKnapp({ studies: [
  { effect: 3e199, se: 1e199 }, { effect: 5e199, se: 1e199 }, { effect: 7e199, se: 1e199 }] });
// tau^2 itself (~3.9e398) is unrepresentable at this scale, so a clean
// error is correct here rather than an Infinity tau2 with ok:true.
assert.ok(!hkHuge.ok);

// FRiP: fractional read counts are rejected; zero in-peak reads are valid.
assert.ok(!computeFrip({ samples: [{ readsInPeaks: 1.5, totalReads: 10 }] }).ok);
assert.ok(computeFrip({ samples: [{ readsInPeaks: 0, totalReads: 10 }] }).ok);

console.log("sweep189 stats112-115 pins passed.");
