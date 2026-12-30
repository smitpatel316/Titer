// Sweep cycle 195 lane E pins: Batches 156-158 (hub 576 -> 588) plus
// drain audit of sweep190/sweep194 fixes. UNRUN at filing time.
// Headline: finiteOk (sweep194 drain) was never extended to the 12
// Batch 156-158 engines, so all of them could return ok:true with
// NaN/Infinity fields; Lilliefors overflowed into a fabricated
// rejection with all-finite fields; KS two-sample silently dropped
// lines past the second and used an anti-conservative asymptotic p
// at minimum n; Kendall tau-a "exact" used a normal p with no tie
// correction; meropenem fT>MIC was a bolus model with silent PK
// defaults under an extended-infusion label.
import assert from "node:assert/strict";
import { finiteOk } from "../../src/lib/finite-result";
import { computeClsiEp31Verification } from "../../src/stats/column/clsi-ep31-verification";
import { computeKendallTauAExact } from "../../src/stats/column/kendall-tau-a-exact";
import { computeIshFormamideTm, computeIshSnr } from "../../src/lib/in-situ-hybridization-ish-calc";
import { computeMpaLssAuc } from "../../src/lib/mycophenolate-mpa-auc-calc";
import { computeClsiEp16Uncertainty } from "../../src/stats/column/clsi-ep16-uncertainty";
import { computeLillieforsKsNormal } from "../../src/stats/column/lilliefors-ks-normal";
import { computeAmikTwoPointKe, computeAmikCmaxMic } from "../../src/lib/amikacin-interval-pk-calc";
import { computeClipIpEnrichment } from "../../src/lib/clip-seq-crosslink-calc";
import { computeClsiEp19MethodEval } from "../../src/stats/column/clsi-ep19-method-eval";
import { computeKolmogorovSmirnovTwo, parseKsTwoSampleText } from "../../src/stats/column/kolmogorov-smirnov-two";
import { computeHicCisTransQc, computeHicMatrixBins } from "../../src/lib/hi-c-contact-matrix-calc";
import { computeMeroFtMic, computeMeroRenalCrcl } from "../../src/lib/meropenem-extended-infusion-calc";
import { computeMetaHeterogeneity } from "../../src/stats/column/meta-heterogeneity-i2";
import { computeHartungKnapp } from "../../src/stats/column/hartung-knapp-meta";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const approx = (a: number, b: number, tol: number) => Math.abs(a - b) < tol;

check("finiteOk: nested non-finite and undefined fields rejected, finite extremes pass", () => {
  assert.equal(finiteOk({ ok: true as const, x: 1e308 }).ok, true);
  assert.equal(finiteOk({ ok: true as const, x: 0 }).ok, true); // p = 0 is finite
  assert.equal(finiteOk({ ok: true as const, a: [{ b: [Number.NaN] }] }).ok, false);
  assert.equal(finiteOk({ ok: true as const, a: { b: "-Infinity%" } }).ok, false);
  assert.equal(
    finiteOk({ ok: true as const, x: undefined as unknown as number }).ok, false);
  assert.equal(finiteOk({ ok: true as const, x: null, y: true }).ok, true);
});

check("Batch 156-158 engines: no ok:true with NaN/Infinity at extremes", () => {
  const cases: { ok: boolean }[] = [
    computeClsiEp31Verification({
      ref: [-1e308, 0, 1, 2, 3], test: [1e308, 0, 1, 2, 3] }),
    computeIshSnr({ signalIntensity: 1e308, backgroundMean: 1e-308, backgroundSd: 1 }),
    computeMpaLssAuc({ c0MgL: 1e308, c05MgL: 0, c2MgL: 0 }),
    computeAmikCmaxMic({ cMaxMgL: 1e308, micMgL: 1e-308 }),
    computeClipIpEnrichment({ ipCpm: 1e308, inputCpm: 1e-308 }),
    computeClsiEp19MethodEval({
      measuredMean: 1e308, referenceMean: 1e-308, sd: 1, teaPct: 10 }),
    computeHicMatrixBins({ genomeMb: 1e308, binKb: 1e-308 }),
    computeMeroFtMic({ doseMg: 1e308, vdL: 1e-308, clLhr: 1e308 }),
  ];
  for (const r of cases) assert.equal(r.ok, false, JSON.stringify(r));
  // EP16 desirable bias is hypot-based (shipped 2.44.0), so 1e200
  // inputs stay finite and correct instead of overflowing to a refusal.
  const ep16 = computeClsiEp16Uncertainty({
    cvI: 1e200, cvG: 1e200, teaPct: 15, measuredCv: 2, measuredBiasPct: 1 });
  assert.ok(ep16.ok);
  assert.ok(Math.abs(ep16.desirableBiasPct / (0.25 * Math.SQRT2 * 1e200) - 1) < 1e-12);
});

check("Lilliefors: scale-invariant, no fabricated rejection or zero-variance at extremes", () => {
  const base = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const a = computeLillieforsKsNormal({ values: base });
  const huge = computeLillieforsKsNormal({ values: base.map((v) => v * 1e200) });
  const tiny = computeLillieforsKsNormal({ values: base.map((v) => v * 1e-16) });
  assert.ok(a.ok && huge.ok && tiny.ok);
  assert.ok(approx(huge.dStat, a.dStat, 1e-12), `${huge.dStat} vs ${a.dStat}`);
  assert.ok(approx(tiny.dStat, a.dStat, 1e-12), `${tiny.dStat} vs ${a.dStat}`);
  assert.ok(a.pValue < 1, "approximate p must not claim exact 1");
  assert.equal(computeLillieforsKsNormal({ values: [5, 5, 5, 5, 5] }).ok, false);
});

check("KS two-sample: extra lines rejected, exact p at minimum n", () => {
  assert.equal(parseKsTwoSampleText("1 2 3 4\n5 6 7 8\n9 10 11 12").ok, false);
  const sep = computeKolmogorovSmirnovTwo({
    groupX: [1, 2, 3, 4], groupY: [5, 6, 7, 8] });
  // Exact two-sided p for complete separation 4v4 is 2/C(8,4).
  assert.ok(sep.ok && approx(sep.pValue, 2 / 70, 1e-12), JSON.stringify(sep));
  const same = computeKolmogorovSmirnovTwo({
    groupX: [1, 2, 3, 4], groupY: [1, 2, 3, 4] });
  assert.ok(same.ok && same.dStat === 0 && same.pValue === 1);
});

check("Kendall tau-a: exact p at small n, tie-corrected variance", () => {
  // n = 5, one discordant pair (S = 8): exact p = 10/120, not the
  // normal form's 0.050.
  const r = computeKendallTauAExact({ x: [1, 2, 3, 4, 5], y: [1, 2, 3, 5, 4] });
  assert.ok(r.ok && r.scoreS === 8 && approx(r.pValue, 10 / 120, 1e-12),
    JSON.stringify(r));
  const tied = computeKendallTauAExact({ x: [1, 1, 2, 3, 4], y: [1, 2, 3, 4, 5] });
  assert.ok(tied.ok && tied.tiesX === 1 && tied.pValue > 0 && tied.pValue <= 1);
  const allTied = computeKendallTauAExact({ x: [1, 1, 1, 1, 1], y: [1, 2, 3, 4, 5] });
  assert.ok(allTied.ok && allTied.scoreS === 0 && allTied.pValue === 1);
});

check("ISH wash below Tm; negative signal rejected", () => {
  const tm = computeIshFormamideTm({ baseTmC: 82, formamidePct: 50 });
  assert.ok(tm.ok && approx(tm.effectiveTmC, 49.5, 1e-9) && tm.washTmC < tm.effectiveTmC);
  assert.equal(computeIshSnr({
    signalIntensity: -5, backgroundMean: 50, backgroundSd: 20 }).ok, false);
});

check("Amikacin ke from log difference, not overflowing ratio", () => {
  const r = computeAmikTwoPointKe({ c1: 1e308, t1Hr: 0, c2: 1e-308, t2Hr: 10 });
  assert.ok(r.ok && Number.isFinite(r.kePerHr) && Number.isFinite(r.cMaxPeak),
    JSON.stringify(r));
});

check("Hi-C cis fraction ratio form; fractional reads rejected", () => {
  const even = computeHicCisTransQc({ cisReads: 1e308, transReads: 1e308 });
  // 1e308 is an integer-valued double; sum would overflow to cisPct 0.
  assert.ok(even.ok && approx(even.cisPct, 50, 1e-9), JSON.stringify(even));
  assert.equal(computeHicCisTransQc({ cisReads: 1.5, transReads: 10 }).ok, false);
  const zero = computeHicCisTransQc({ cisReads: 0, transReads: 10 });
  assert.ok(zero.ok && zero.cisPct === 0);
});

check("Meropenem fT>MIC is an extended-infusion model with disclosed defaults", () => {
  const ft = computeMeroFtMic({ doseMg: 1000 });
  assert.ok(ft.ok && ft.fTAboveMicPct > 80 && ft.fTAboveMicPct < 81);
  assert.ok(ft.ok && JSON.stringify(ft.tableData).includes("Assumptions"));
  const ren = computeMeroRenalCrcl({ standardDoseMg: 1000, crclMlMin: 9.96 });
  assert.ok(ren.ok && ren.recommendedRegimen.includes("q24h")
    && JSON.stringify(ren.tableData).includes("9.96"));
});

check("EP19 negative means rejected; MPA all-zero intercept warned", () => {
  assert.equal(computeClsiEp19MethodEval({
    measuredMean: -102, referenceMean: -100, sd: 2, teaPct: 10 }).ok, false);
  const auc = computeMpaLssAuc({ c0MgL: 0, c05MgL: 0, c2MgL: 0 });
  assert.ok(auc.ok && JSON.stringify(auc.tableData).includes("intercept only"));
});

check("drain pin arithmetic: dominant-study tau2 = 0.75, pooled = 9/13", () => {
  // Hand calc: Q = 5, C = 4, tau2 = (5-2)/4 = 0.75 for effects
  // 0/1/2 with SEs (tiny, 1, 1); RE weights 4/3, 4/7, 4/7 give
  // pooled (4/7 + 8/7) / (4/3 + 8/7) = 9/13. (2e8c7add correction.)
  for (const seTiny of [1e-8, 1e-200]) {
    const studies = [
      { effect: 0, se: seTiny }, { effect: 1, se: 1 }, { effect: 2, se: 1 }];
    const meta = computeMetaHeterogeneity({ studies });
    assert.ok(meta.ok && approx(meta.tau2, 0.75, 1e-9)
      && approx(meta.randomEffect, 9 / 13, 1e-9), JSON.stringify(meta));
    const hk = computeHartungKnapp({ studies });
    assert.ok(hk.ok && approx(hk.tau2, 0.75, 1e-9)
      && approx(hk.pooled, 9 / 13, 1e-9), JSON.stringify(hk));
  }
});

console.log(`${passed}/${passed} sweep195 e156-158-drain pins passed.`);
