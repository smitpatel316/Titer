// Sweep 194 Lane B pins: Batches 128-131 (code-reading audit, pins UNRUN).
// Confirmed: EP09 t-approx CI + header OR-swallow; Box's M header
// some-swallow + absolute-pivot scale rejection; Savage extra-line drop;
// siRNA stock>total impossible prep; DTT/IAA + CHO enhancer dilution
// shortfall; Hotelling absolute-pivot/varSum scale rejection + negative
// T2 dust; Kendall mean-Spearman identity with constant rater; ligand FQ
// silent HA clamp; overflow ok:true with Inf/NaN across the slice.
import assert from "node:assert/strict";
import { computeKappasPrevalencePabak } from "../../src/stats/contingency/kappas-prevalence-pabak";
import { computeKendallWConcordance } from "../../src/stats/grouped/kendall-w-concordance";
import { computeKnockdownPctDdct, computeSirnaStockNmMix } from "../../src/lib/sirna-knockdown-transfect-calc";
import { computeBrainKpuuUnbound } from "../../src/lib/cns-mpo-bbb-score-calc";
import { parseTwoSampleListsText } from "../../src/stats/column/savage-exponential-scores";
import { computeClsiEp09BiasLimits, parseEp09PairsText } from "../../src/stats/xy/clsi-ep09-bias-limits";
import { computeChoFeedEnhancer } from "../../src/lib/mammalian-cho-transient-calc";
import { computeFitQualityFq } from "../../src/lib/ligand-efficiency-metrics-calc";
import { computeHotellingT2PairedProfile } from "../../src/stats/multiple/hotelling-t2-paired-profile";
import { computeSampleSizeIccPrecision } from "../../src/stats/column/sample-size-icc-precision";
import { computeDttIaaAlkylation } from "../../src/lib/digestion-trypsin-proteomics-calc";
import { computeFractionRemovedHd } from "../../src/lib/pk-renal-dialysis-extract-calc";
import { computeClsiEp15Verification } from "../../src/stats/column/clsi-ep15-verification";
import { computeBartlettBoxMCov, parseGroupedMatrixText } from "../../src/stats/multiple/bartlett-box-m-cov";
import { computeWellStirredClh } from "../../src/lib/pk-hepatic-well-stirred-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("EP09 bias CI uses exact t (df=2 half-width ratio vs old approx)", () => {
  const r = computeClsiEp09BiasLimits({ ref: [50, 80, 100, 125], test: [52, 79, 104, 124], mdl: 100, cvPct: 3, teaPct: 15 });
  assert.ok(r.ok);
  // Exact t975(2)=4.3027; old approx gave 3.1359, so CI must be wider than
  // the old half-width scaled by 4.3027/3.1359 = 1.372 (allow fp slack).
  const half = (r.biasCiHi - r.biasCiLo) / 2;
  assert.ok(Math.abs(half - 6.739198468989) < 1e-6, `half-width ${half}`);
  const p = parseEp09PairsText("50,oops\n80,82\n100,103\n125,127\n160,165");
  assert.ok(!p.ok, "mixed first row must error, not be swallowed as header");
  const h = parseEp09PairsText("ref,test\n50,51\n80,82\n100,103\n125,127");
  assert.ok(h.ok && h.ref.length === 4);
});

check("Box's M mixed first row errors; small-unit variables not singular", () => {
  const bad = parseGroupedMatrixText("A,1,oops\nA,2,3\nA,3,4\nA,4,5\nB,1,2\nB,2,3\nB,3,4");
  assert.ok(!bad.ok);
  const s = 1e-10;
  const g = (rows: number[][]) => rows.map((r) => r.map((v) => v * s));
  const r = computeBartlettBoxMCov({ groups: [
    { name: "A", rows: g([[1, 2.1], [2.1, 3.9], [3, 6.2], [4.2, 7.8], [2.5, 5]]) },
    { name: "B", rows: g([[1.2, 2.4], [2, 4.2], [3.1, 5.9], [4, 8.1], [2.8, 5.5]]) },
  ] });
  assert.ok(r.ok && Number.isFinite(r.boxM) && r.pValue > 0.05);
});

check("Savage parser rejects a third line instead of dropping it", () => {
  assert.ok(!parseTwoSampleListsText("A: 1,2,3\nB: 4,5,6\nC: 7,8,9").ok);
  assert.ok(parseTwoSampleListsText("A: 1,2,3\nB: 4,5,6").ok);
});

check("siRNA stock more dilute than final errors; fractional wells error", () => {
  assert.ok(!computeSirnaStockNmMix({ finalNm: 25, wellVolMl: 0.5, wells: 12, stockUm: 0.01 }).ok);
  assert.ok(!computeSirnaStockNmMix({ finalNm: 25, wellVolMl: 0.5, wells: 1.5 }).ok);
  assert.ok(!computeKnockdownPctDdct({ dCtTreated: -1000, dCtControl: 0 }).ok);
});

check("DTT/IAA and CHO enhancer achieve the labelled final concentration", () => {
  const d = computeDttIaaAlkylation({ sampleVolUl: 100, dttFinalMm: 400, dttStockMm: 500, iaaFinalMm: 25, iaaStockMm: 500 });
  assert.ok(d.ok);
  assert.ok(Math.abs((500 * d.dttVolUl) / (100 + d.dttVolUl) - 400) < 1e-9);
  const base = 100 + d.dttVolUl;
  assert.ok(Math.abs((500 * d.iaaVolUl) / (base + d.iaaVolUl) - 25) < 1e-9);
  const f = computeChoFeedEnhancer({ cultureVolMl: 500, enhancerMmFinal: 3, enhancerStockMm: 500 });
  assert.ok(f.ok && Math.abs((500 * (f.enhancerVolUl / 1000)) / (500 + f.enhancerVolUl / 1000) - 3) < 1e-9);
  assert.ok(!computeChoFeedEnhancer({ cultureVolMl: 500, enhancerMmFinal: 600, enhancerStockMm: 500 }).ok);
});

check("Hotelling small-unit profile not singular; T2 never negative", () => {
  const s = 1e-8;
  const mat = [[10, 14, 19], [12, 15, 21], [9, 13, 18], [11, 16, 22], [13, 17, 24], [10, 15, 20], [14, 18, 25]]
    .map((r) => r.map((v) => v * s));
  const r = computeHotellingT2PairedProfile({ matrix: mat });
  assert.ok(r.ok && r.flatT2 >= 0 && r.flatP < 0.01);
});

check("Kendall mean Spearman is the actual pairwise mean (constant rater)", () => {
  const r = computeKendallWConcordance({ matrix: [[5, 1, 1], [5, 2, 2], [5, 3, 3]] });
  assert.ok(r.ok && Math.abs(r.w - 2 / 3) < 1e-9);
  assert.ok(Math.abs(r.meanSpearman - 1) < 1e-9, "only defined pair has r_s=1; identity gave 0.5");
});

check("Ligand FQ warns when HA clamped to Reynolds floor", () => {
  const r = computeFitQualityFq({ pIc50: 7.5, heavyAtoms: 5 });
  assert.ok(r.ok && JSON.stringify(r.tableData.rows).includes("Warning"));
  const ok = computeFitQualityFq({ pIc50: 7.5, heavyAtoms: 25 });
  assert.ok(ok.ok && !JSON.stringify(ok.tableData.rows).includes("Warning"));
});

check("Overflow never returns ok:true with Inf/NaN; PABAK Pe=1 warns", () => {
  assert.ok(!computeKappasPrevalencePabak({ a: 1e308, b: 1e308, c: 0, d: 0 }).ok);
  const single = computeKappasPrevalencePabak({ a: 100, b: 0, c: 0, d: 0 });
  assert.ok(single.ok && JSON.stringify(single.tableData.rows).includes("undefined"));
  assert.ok(!computeSampleSizeIccPrecision({ iccTarget: 0.8, kRaters: 3, ciWidth: 1e-200 }).ok);
  assert.ok(!computeWellStirredClh({ qhMlMinKg: 1e308, fuBlood: 1, clIntMlMinKg: 1e308 }).ok);
  assert.ok(!computeBrainKpuuUnbound({ cBrain: 1e308, cPlasma: 1e-308, fuBrain: 1, fuPlasma: 1 }).ok);
  assert.ok(!computeFractionRemovedHd({ clHdLh: 1e308, clNonDialysisLh: 1e308, durationH: 4, vdL: 35 }).ok);
  assert.ok(!computeClsiEp15Verification({ sRObs: 1, sRClaim: 1e308, sWlObs: 1, sWlClaim: 1 }).ok);
});

console.log(`${passed}/9 sweep194 b128-131 checks passed.`);
