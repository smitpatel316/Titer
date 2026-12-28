// Sweep-185 lane C pins — UNRUN (code-reading sweep; drain runs these).
import assert from "node:assert/strict";
import { computeCramerVonMisesKs } from "../../src/stats/column/cramer-von-mises-ks";
import { computeDurbinBibdRank } from "../../src/stats/grouped/durbin-bibd-rank";
import { computeLinConcordanceCcc } from "../../src/stats/xy/lin-concordance-ccc";
import { computeCvwrSampleSize } from "../../src/lib/bioequivalence-rsabe-calc";
import { computeKaplanMeierMedianCi } from "../../src/stats/survival/kaplan-meier-median-ci";
import { computeFarringtonManningNi } from "../../src/stats/contingency/farrington-manning-ni";
import { computeHosmerLemeshowGof } from "../../src/stats/contingency/hosmer-lemeshow-gof";
import { computeZeroTruncatedPoisson } from "../../src/stats/column/zero-truncated-poisson";
import { computeSomersDGoodmanKruskal } from "../../src/stats/contingency/somers-d-goodman-kruskal";
import { computeAcceptanceSamplingAql } from "../../src/stats/contingency/acceptance-sampling-aql";
import { computeShannonSimpsonDiversity } from "../../src/stats/contingency/shannon-simpson-diversity";
import { computeSpearmanBrownProphecy } from "../../src/stats/column/spearman-brown-prophecy";
import { computeCochranQRepeated } from "../../src/stats/contingency/cochran-q-repeated";
import { computeGamesHowellPosthoc } from "../../src/stats/column/games-howell-posthoc";

// CvM: T=0.175 => asymptotic p ~0.32 (old exp curve gave 0.56; at the true
// 95th percentile T=0.461 it gave 0.16 instead of 0.05).
const cvm = computeCramerVonMisesKs({ a: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], b: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] });
assert.ok(cvm.ok && Math.abs(cvm.cvmT - 0.175) < 1e-12 && cvm.cvmP > 0.25 && cvm.cvmP < 0.4);

// Durbin BIBD t=4,b=4,k=3,r=3,lambda=2: T2 must be the Conover F form.
const blocks: Array<[string, string[]]> = [["B1", ["A", "B", "C"]], ["B2", ["A", "B", "D"]], ["B3", ["A", "C", "D"]], ["B4", ["B", "C", "D"]]];
const obs = blocks.flatMap(([block, trs], bi) => trs.map((treatment, ti) => ({ block, treatment, value: ti * 2 + bi + (treatment === "D" ? 5 : 0) })));
const dur = computeDurbinBibdRank({ observations: obs });
assert.ok(dur.ok);
if (dur.ok) {
  const df2 = 4 * 3 - 4 - 4 + 1;
  const expectedT2 = (dur.t1ChiSq / 3) / ((4 * 2 - dur.t1ChiSq) / df2);
  assert.ok(Math.abs(dur.t2F - expectedT2) < 1e-9);
}
// Equal k/r + integer lambda but pair co-occurrence unbalanced => not BIBD.
const badObs = [["A", "B"], ["A", "B"], ["C", "D"], ["C", "D"], ["A", "C"], ["B", "D"]]
  .flatMap((trs, bi) => trs.map((treatment, ti) => ({ block: `B${bi + 1}`, treatment, value: ti + bi })));
assert.equal(computeDurbinBibdRank({ observations: badObs }).ok, false);

// Lin CCC at r=0: finite CI (was NaN with ok:true); micro-scale data valid.
const lin0 = computeLinConcordanceCcc({ x: [1, 2, 3, 4], y: [1, -1, -1, 1] });
assert.ok(lin0.ok && Number.isFinite(lin0.ciLo) && Number.isFinite(lin0.ciHi) && lin0.ciLo < 0 && lin0.ciHi > 0);
assert.ok(computeLinConcordanceCcc({ x: [1e-9, 2e-9, 3e-9], y: [1.1e-9, 1.9e-9, 3.2e-9] }).ok);

// RSABE sample size responds smoothly to power (was a 2-step function).
const n80 = computeCvwrSampleSize({ cvWrPct: 40, gmrPct: 95, targetPower: 0.8 });
const n85 = computeCvwrSampleSize({ cvWrPct: 40, gmrPct: 95, targetPower: 0.85 });
assert.ok(n80.ok && n85.ok && n85.totalN > n80.totalN);

// KM: S hitting 0 does not give a zero-width CI.
const km = computeKaplanMeierMedianCi({ rows: [{ time: 1, event: 1 }, { time: 2, event: 1 }, { time: 3, event: 1 }] });
assert.ok(km.ok && km.groups[0].steps[2].survival === 0 && km.groups[0].steps[2].ciHi > 0);

// Farrington-Manning: fractional counts refused; large RR CI not truncated at 20.
assert.equal(computeFarringtonManningNi({ x1: 10.5, n1: 100, x2: 10, n2: 100, metric: "risk-difference", hypothesis: "non-inferiority", margin: 0.1 }).ok, false);
const fmRr = computeFarringtonManningNi({ x1: 90, n1: 100, x2: 2, n2: 100, metric: "risk-ratio", hypothesis: "non-inferiority", margin: 0.8 });
assert.ok(fmRr.ok && fmRr.ciHi > 20);

// Hosmer-Lemeshow: NaN groups refused (was chi2=0, p=1, goodFit).
const hlRows = Array.from({ length: 20 }, (_, i) => ({ y: (i % 2) as 0 | 1, prob: 0.05 + i * 0.045 }));
assert.equal(computeHosmerLemeshowGof({ rows: hlRows, groups: Number.NaN }).ok, false);

// Zelterman with f2=0 is null, not Infinity.
const ztp = computeZeroTruncatedPoisson({ counts: [1, 1, 1, 3, 4, 5] });
assert.ok(ztp.ok && ztp.zeltermanTotal === null);

// Somers gamma=1 on 2 observations is not p=0.
const som = computeSomersDGoodmanKruskal({ table: [[1, 0], [0, 1]] });
assert.ok(som.ok && som.gamma === 1 && som.pGamma === 1);
assert.equal(computeSomersDGoodmanKruskal({ table: [[1.5, 0], [0, 1]] }).ok, false);

// AQL: defects > n refused.
assert.equal(computeAcceptanceSamplingAql({ n: 10, c: 1, aqlPct: 1, ltpdPct: 10, defectsObserved: 11 }).ok, false);

// Diversity: Pielou at S=1 is 0 (undefined), not 1.
const div = computeShannonSimpsonDiversity({ counts: [10, 0, 0] });
assert.ok(div.ok && div.pielouJ === 0);

// Spearman-Brown attenuation correction clamped in the returned value too.
const sb = computeSpearmanBrownProphecy({ r1: 0.5, kFactor: 2, rxyObs: 0.9, rxx: 0.5, ryy: 0.5 });
assert.ok(sb.ok && sb.rTrueAtten === 1);

// Cochran post-hoc exact McNemar: b=5,c=0 => p=2/32=0.0625, not chi2 p~0.025.
const cq = computeCochranQRepeated({ matrix: [[1, 0, 0], [1, 0, 1], [1, 0, 0], [1, 0, 1], [1, 0, 0], [0, 0, 1], [1, 1, 1], [0, 0, 0]] });
assert.ok(cq.ok);
if (cq.ok) {
  const pair = cq.pairs.find((p) => p.a === "C1" && p.b === "C2");
  assert.ok(pair && Math.abs(pair.pRaw - 0.0625) < 1e-12);
}

// Games-Howell letters: non-significant pairs share a letter; dup names refused.
const gh = computeGamesHowellPosthoc({ groups: [
  { name: "A", values: [1, 2, 3, 4, 5, 6] },
  { name: "B", values: [2, 3, 4, 5, 6, 7] },
  { name: "C", values: [20, 21, 22, 23, 24, 25] },
] });
assert.ok(gh.ok);
if (gh.ok) {
  assert.ok([...gh.letters.A].some((ch) => gh.letters.B.includes(ch)));
  assert.ok(![...gh.letters.A].some((ch) => gh.letters.C.includes(ch)));
}
assert.equal(computeGamesHowellPosthoc({ groups: [
  { name: "A", values: [1, 2] }, { name: "A", values: [3, 4] }, { name: "B", values: [5, 6] },
] }).ok, false);

console.log("sweep185 stats-c pins: ok");
