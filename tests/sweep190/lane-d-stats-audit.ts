// Sweep cycle 190 lane D pins: audit of the merged sweep189 stats
// fixes (window 8a7fb3ce..d61a2897) for residual/incomplete fixes.
// UNRUN in-lane (code-reading only); gate must execute:
//   node --import tsx tests/sweep190/lane-d-stats-audit.ts
import assert from "node:assert/strict";
import { computeHartungKnapp } from "../../src/stats/column/hartung-knapp-meta";
import { computeMetaHeterogeneity } from "../../src/stats/column/meta-heterogeneity-i2";
import { computeBreuschPaganWhite } from "../../src/stats/xy/breusch-pagan-white";
import { computeLjungBoxArch } from "../../src/stats/column/ljung-box-arch";
import { computeRepeatedMedian } from "../../src/stats/xy/repeated-median-regression";
import { computeCopyNumberLog2 } from "../../src/stats/column/copy-number-log2ratio";
import { computeJarqueBera } from "../../src/stats/column/jarque-bera-normality";
import { computeDagostinoPearson } from "../../src/stats/column/dagostino-pearson-omnibus";
import { computeTotalDeviationIndex } from "../../src/stats/grouped/total-deviation-index";
import { computeVariantAlleleFrequency } from "../../src/stats/column/variant-allele-frequency";
import { computeFrip } from "../../src/stats/column/atac-chip-frip";
import { computeMethylationBetaM } from "../../src/stats/column/dna-methylation-beta-mvalue";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const approx = (a: number, b: number, tol: number) =>
  Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

// D1 (Medium): DL tau2 when one study dominates the weights. The
// 1 - sum u^2 / sw - sum w^2/sw forms cancelled to 0 at SE ratio
// >~1e8: meta-heterogeneity silently returned tau2 = 0 and
// random = fixed, Hartung-Knapp errored. Hand calc (Decimal, 50dp):
// Q = 5, C = 4, tau2 = (5-2)/4 = 0.75, RE pooled = 9/13 for
// effects 0/1/2 with SEs (tiny, 1, 1). (Original pin said 1.5/0.818;
// that was the pin's arithmetic error, caught on first execution.)
check("meta/HK: dominant-study tau2 is not silently zero / an error", () => {
  for (const seTiny of [1e-8, 1e-200]) {
    const studies = [
      { effect: 0, se: seTiny }, { effect: 1, se: 1 }, { effect: 2, se: 1 }];
    const meta = computeMetaHeterogeneity({ studies });
    assert.ok(meta.ok && approx(meta.tau2, 0.75, 1e-9)
      && approx(meta.randomEffect, 0.6923076923076923, 1e-9)
      && approx(meta.fixedEffect, 0, 1e-9), JSON.stringify(meta));
    const hk = computeHartungKnapp({ studies });
    assert.ok(hk.ok && approx(hk.tau2, 0.75, 1e-9)
      && approx(hk.pooled, 0.6923076923076923, 1e-9), JSON.stringify(hk));
  }
});

// D2 (Medium): HK prediction interval at tiny effect scale. tau2
// underflows to 0 (true 4e-402) but sqrt(tau2) = 2e-201 and the PI
// half-width ~2.93e-200 are representable; sqrt(tau2) read 0 and
// understated the PI by sqrt(k + 1) = 2.
check("hartung-knapp: PI not understated when tau2 underflows", () => {
  const r = computeHartungKnapp({ studies: [
    { effect: 3e-201, se: 1e-202 }, { effect: 5e-201, se: 1e-202 },
    { effect: 7e-201, se: 1e-202 }] });
  assert.ok(r.ok && r.piHi - r.pooled > 2.5e-200
    && r.piHi - r.pooled < 3.3e-200, JSON.stringify(r));
});

// D3 (Low): HK spread max - min overflowed for effects near
// +/-1e308, erroring although tau2 = 0 and pooled/CI/PI are
// representable (10 studies, SE 1.7e308).
check("hartung-knapp: +/-1e308 effects with huge SEs compute", () => {
  const studies = Array.from({ length: 10 }, (_, i) => ({
    effect: i % 2 ? 1e308 : -1e308, se: 1.7e308 }));
  const r = computeHartungKnapp({ studies });
  assert.ok(r.ok && r.pooled === 0 && r.tau2 === 0, JSON.stringify(r));
});

// D4 (Low): meta-heterogeneity Q was NaN (0 * Infinity) for equal
// huge effects with tiny SEs, erroring on q = 0, tau2 = 0 data.
check("meta: equal huge effects, tiny SEs give q = 0", () => {
  const r = computeMetaHeterogeneity({ studies: [
    { effect: 1e308, se: 1e-308 }, { effect: 1e308, se: 1e-308 }] });
  assert.ok(r.ok && r.q === 0 && r.tau2 === 0
    && r.fixedEffect === 1e308 && r.randomEffect === 1e308,
  JSON.stringify(r));
});

// D5 (Medium): BP/White auxiliary regression still used normal
// equations (Ljung-Box got Gram-Schmidt in sweep189, BP did not):
// a balanced binary x makes White's z^2 constant, the system
// singular, and the whole test errored. White then equals BP.
check("breusch-pagan-white: balanced binary x computes, White = BP", () => {
  const r = computeBreuschPaganWhite({
    x: [0, 0, 0, 1, 1, 1], y: [1.1, 0.9, 1.2, 2.1, 1.8, 2.4] });
  assert.ok(r.ok && approx(r.whiteLm, r.bpLm, 1e-12)
    && approx(r.whiteP, r.bpP, 1e-12), JSON.stringify(r));
  assert.ok(r.ok && String(r.tableData.rows[3][0]).includes("df 1"));
});

// D6 (Low): ARCH-LM df was lags even when squared-lag columns are
// duplicate/collinear and were skipped; effective df is the rank
// (alternating magnitudes, lags 5: rank 1).
check("ljung-box-arch: ARCH df is lag-column rank, not lags", () => {
  const r = computeLjungBoxArch({
    values: Array.from({ length: 40 }, (_, i) => (i % 2 ? 2 : 1)), lags: 5 });
  assert.ok(r.ok && String(r.tableData.rows[2][0]).includes("df 1"),
    JSON.stringify(r));
});

// D7 (Low): repeated-median rescale read slope 0 when yScale/xScale
// underflowed to 0 (0 is finite, so the log fallback never ran),
// although the scaled slope ~4.2e299 and true slope 1e-30.
check("repeated-median: slope survives scale-ratio underflow", () => {
  const r = computeRepeatedMedian({
    x: [0, 1e-100, 2e-100, 3e-100, 1e200],
    y: [0, 1e-130, 2e-130, 3e-130, 3e-130] });
  assert.ok(r.ok && approx(r.slope, 1e-30, 1e-9), JSON.stringify(r));
});

// D8 (Low): copy-number shift by the first segment overflowed for
// log2 ratios near +1e308 / -1e308 with a representable mean.
check("copy-number: +/-1e308 log2 ratios average finitely", () => {
  const r = computeCopyNumberLog2({ segments: [
    { log2Ratio: 1e308, lengthKb: 100 }, { log2Ratio: -1e308, lengthKb: 100 },
    { log2Ratio: 0, lengthKb: 100 }] });
  assert.ok(r.ok && r.weightedMeanLog2 === 0
    && approx(r.fractionAltered, 2 / 3, 1e-12), JSON.stringify(r));
});

// D9 (Low): JB / D'Agostino-Pearson scale fixes max-scaled first,
// quantizing large-offset small-variation data onto the spacing
// at 1 (JB SD read 5.995 for a true 6 at offset 1e15; DP skewness
// shifted by 1.6e-4 at offset 1e12). Centre-first keeps both exact.
check("jarque-bera / dagostino-pearson: large offset, small variation", () => {
  const base = [1, 2, 3, 4, 5, 6, 7, 20];
  const jb = computeJarqueBera({ values: base.map((v) => 1e15 + v) });
  assert.ok(jb.ok && Math.abs(jb.sd - 6) < 1e-9
    && approx(jb.jb, 5.51721209745901, 1e-9), JSON.stringify(jb));
  const dpBase = [-2, -1.5, -1, -0.5, -0.25, 0, 0.25, 0.5, 1, 1.5, 2,
    -1.8, -0.8, 0.8, 1.8, -0.3, 0.3, -1.2, 1.2, 0.1];
  const dp0 = computeDagostinoPearson({ values: dpBase });
  const dp = computeDagostinoPearson({
    values: dpBase.map((v) => 1e12 + v) });
  assert.ok(dp.ok && dp0.ok && Math.abs(dp.skewness - dp0.skewness) < 1e-5,
    JSON.stringify(dp));
});

// D10 (Low): display-zeroing siblings of the TDI coverage fix:
// Wilson CI bounds, VAF, FRiP and delta-beta tables rendered small
// nonzero values as 0.000 via toFixed(3).
check("display: small nonzero VAF/FRiP/delta-beta/Wilson bound not zeroed", () => {
  const vaf = computeVariantAlleleFrequency({
    variants: [{ alt: 1, ref: 9999 }] });
  assert.ok(vaf.ok && String(vaf.tableData.rows[1][1]).includes("0.0001000"),
    JSON.stringify(vaf));
  const frip = computeFrip({
    samples: [{ readsInPeaks: 1, totalReads: 10000 }] });
  assert.ok(frip.ok && String(frip.tableData.rows[1][1]).includes("0.0001000"),
    JSON.stringify(frip));
  const meth = computeMethylationBetaM({ sites: [
    { caseBeta: 0.5004, controlBeta: 0.5 },
    { caseBeta: 0.5004, controlBeta: 0.5 },
    { caseBeta: 0.5004, controlBeta: 0.5 }] });
  assert.ok(meth.ok && String(meth.tableData.rows[1][1]).includes("0.0004000"),
    JSON.stringify(meth));
  const tdi = computeTotalDeviationIndex({
    x: Array.from({ length: 5000 }, () => 0),
    y: Array.from({ length: 5000 }, (_, i) => (i === 0 ? 0 : 10)),
    delta: 1 });
  assert.ok(tdi.ok && !String(tdi.tableData.rows[4][1]).includes("CI 0.000 to"),
    JSON.stringify(tdi));
});

console.log(`${passed}/10 sweep190 lane-d stats-audit checks passed.`);
