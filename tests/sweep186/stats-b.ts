// Sweep cycle 186 lane B pins (new stats, Batches 100-103).
// UNRUN at authoring time (code-reading sweep; no builds/tests run).
import assert from "node:assert/strict";
import { computeBeggMazumdarTrimFill, parseTrimFillText } from "../../src/stats/column/begg-mazumdar-trimfill";
import { computeBowleyMedcoupleSkew } from "../../src/stats/column/bowley-medcouple-skew";
import { computeGiniInequality } from "../../src/stats/column/gini-inequality-suite";
import { computeRosenbaumSensitivity } from "../../src/stats/column/rosenbaum-sensitivity-bounds";
import { computeDistanceCorrelation, parsePairedDistanceText } from "../../src/stats/xy/distance-correlation-suite";
import { computeSkillingsMack } from "../../src/stats/grouped/skillings-mack-blocks";
import { computeQuadeRankAncova, parseQuadeRowsText } from "../../src/stats/grouped/quade-rank-ancova";
import { computeVanElteren, parseStratifiedWilcoxonText } from "../../src/stats/grouped/van-elteren-stratified-wilcoxon";

// Skillings-Mack: all-tied blocks contribute no covariance. 4 informative
// blocks [1,2,3] + 20 all-tied blocks: tie-corrected statistic is 8
// (p = exp(-4) ~ 0.018 at df 2); the no-ties Sigma gave 1.33 (p ~ 0.51).
const smBlocks = [
  ...Array.from({ length: 4 }, () => [1, 2, 3]),
  ...Array.from({ length: 20 }, () => [5, 5, 5]),
];
const sm = computeSkillingsMack({ blocks: smBlocks });
assert.ok(sm.ok && Math.abs(sm.statistic - 8) < 1e-9 && sm.pValue < 0.05);
const smFlat = computeSkillingsMack({ blocks: [[5, 5, 5], [2, 2, 2], [9, 9, 9]] });
assert.ok(smFlat.ok && smFlat.statistic === 0 && smFlat.pValue === 1);

// Rosenbaum: critical Gamma can exceed 100 (400/400 positive -> ~133);
// it must not be reported as "not significant even at Gamma = 1".
const rosen = computeRosenbaumSensitivity({ differences: Array.from({ length: 400 }, () => 1), gamma: 1.5 });
assert.ok(rosen.ok && rosen.criticalGamma !== null && rosen.criticalGamma > 100 && rosen.criticalGamma < 140);

// Parser header-swallow: a first data row with a NaN/typo cell is an
// error, not a silently dropped header. Real headers still parse.
assert.ok(!parseTrimFillText("NaN,0.2\n0.4,0.2\n0.3,0.2\n0.2,0.2\n0.1,0.2").ok);
assert.ok(parseTrimFillText("effect,se\n0.4,0.2\n0.3,0.2\n0.2,0.2\n0.1,0.2").ok);
assert.ok(!parsePairedDistanceText("1,abc\n2,4\n3,6\n4,8\n5,10\n6,12").ok);
assert.ok(!parseQuadeRowsText("A,NaN,2.1\nA,2,3\nA,3,4\nA,4,5\nB,1,4\nB,2,5\nB,3,6\nB,4,7").ok);

// Scale overflow/underflow must not yield NaN with ok:true.
const beggTiny = computeBeggMazumdarTrimFill({ effects: [0.1, 0.2, 0.3, 0.4], ses: [1e-200, 1e-200, 1e-200, 1e-200] });
assert.ok(beggTiny.ok && Math.abs(beggTiny.originalMu - 0.25) < 1e-12 && beggTiny.beggTau === null);
const bowleyHuge = computeBowleyMedcoupleSkew({ values: [1, 2, 3, 4, 5, 6, 7].map((v) => v * 1e200) });
assert.ok(bowleyHuge.ok && Math.abs(bowleyHuge.bowley) < 1e-12 && Math.abs(bowleyHuge.medcouple) < 1e-12);
const giniHuge = computeGiniInequality({ values: [1e308, 1e308, 1e308, 1e308] });
assert.ok(giniHuge.ok && giniHuge.gini === 0 && giniHuge.mean === 1e308);
const dcorTiny = computeDistanceCorrelation({ x: [0, 1, 2, 3, 4].map((v) => v * 1e-200), y: [0, 1, 4, 9, 16] });
assert.ok(dcorTiny.ok && Number.isFinite(dcorTiny.distanceCorrelation) && dcorTiny.distanceCorrelation > 0.8);

// Caps on superlinear kernels.
assert.ok(!computeBeggMazumdarTrimFill({
  effects: Array.from({ length: 5001 }, () => 0.1),
  ses: Array.from({ length: 5001 }, () => 0.2),
}).ok);
assert.ok(!computeRosenbaumSensitivity({ differences: Array.from({ length: 20001 }, () => 1) }).ok);
assert.ok(!computeSkillingsMack({ blocks: Array.from({ length: 3 }, () => Array.from({ length: 201 }, () => 1)) }).ok);
assert.ok(!computeQuadeRankAncova({
  groups: Array.from({ length: 50001 }, (_, i) => (i % 2 ? "A" : "B")),
  x: Array.from({ length: 50001 }, (_, i) => i),
  y: Array.from({ length: 50001 }, (_, i) => i),
}).ok);

// Quade perfect separation: SSW = 0, SSB > 0 -> F infinite, p = 0,
// not an error.
const quadeSep = computeQuadeRankAncova({
  groups: ["A", "A", "A", "A", "B", "B", "B", "B"],
  x: [1, 2, 3, 4, 1, 2, 3, 4],
  y: [1, 3, 5, 7, 2, 4, 6, 8],
});
assert.ok(quadeSep.ok && quadeSep.fStatistic === Infinity && quadeSep.pValue === 0);

// Van Elteren: swapped A/B labels error instead of flipping the sign.
assert.ok(!parseStratifiedWilcoxonText("B: 6.1,6.4,6.2\nA: 5.1,5.4,5.2\nA: 7.0,7.3,7.1\nB: 8.0,8.2,8.4").ok);
assert.ok(computeVanElteren({ strata: [{ a: [1, 2, 3], b: [4, 5, 6] }, { a: [1, 2, 3], b: [4, 5, 6] }] }).ok);

console.log("sweep186 stats-b pins passed.");
