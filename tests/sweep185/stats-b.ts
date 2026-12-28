/// <reference types="node" />
// Sweep 185 lane B pins. UNRUN at authoring time (code-reading sweep).
import assert from "node:assert/strict";
import { computeDunnettManyToOne } from "../../src/stats/grouped/dunnett-many-to-one";
import { computeOverlappingWilliams } from "../../src/stats/column/steigers-dependent-corr";
import { computeGageRrAnova } from "../../src/stats/column/gage-rr-measurement";
import { computeCalibrationRecalibration } from "../../src/stats/column/brier-net-benefit-dca";
import { computeExactPairedNonparam } from "../../src/stats/column/exact-sign-wilcoxon-signed";
import { computeWinRatioHierarchical } from "../../src/stats/survival/win-ratio-hierarchical";
import { computeYoudenThreshold } from "../../src/stats/multiple/youden-threshold-sweep";
import { computeFleissKappa } from "../../src/stats/column/fleiss-kappa-rater";
import { computeManovaWilksPillai } from "../../src/stats/column/multivariate-power-manova";
import { analyzePermanova } from "../../src/stats/multiple/permanova-distance-suite";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Dunnett one-sided adjusted p is not fabricated 1 for t<0", () => {
  const r = computeDunnettManyToOne({
    groups: [
      { name: "Ctrl", values: [10, 11, 9, 10, 11] },
      { name: "Low", values: [9, 10, 8, 9, 10] },
    ],
    alternative: "greater",
  });
  assert.ok(r.ok);
  assert.ok(r.comparisons[0].tStat < 0);
  assert.ok(r.comparisons[0].adjPValue > 0.5 && r.comparisons[0].adjPValue < 1);
});

check("Steiger Z keeps negative s-bar (rkh<0)", () => {
  const r = computeOverlappingWilliams({ rjk: 0.6, rjh: 0.2, rkh: -0.5, n: 100 });
  assert.ok(r.ok);
  // s = -0.53, Z = (atanh .6-atanh .2)*sqrt(97/(2-2s)) ~= 2.76, not ~3.42 clamped.
  assert.ok(r.steigerZ > 2.7 && r.steigerZ < 2.82, `Z=${r.steigerZ}`);
});

check("Gage interaction F=Infinity gives p=0, not pooled p=1", () => {
  const obs = [
    { part: "P1", operator: "O1", value: 0 }, { part: "P1", operator: "O1", value: 0 },
    { part: "P1", operator: "O2", value: 10 }, { part: "P1", operator: "O2", value: 10 },
    { part: "P2", operator: "O1", value: 10 }, { part: "P2", operator: "O1", value: 10 },
    { part: "P2", operator: "O2", value: 0 }, { part: "P2", operator: "O2", value: 0 },
  ];
  const r = computeGageRrAnova({ obs });
  assert.ok(r.ok && r.interactionP === 0 && r.pooled === false);
});

check("Brier calibration slope: constant prob and separation are errors", () => {
  const constant = computeCalibrationRecalibration({
    pairs: Array.from({ length: 10 }, (_, i) => ({ prob: 0.3, outcome: (i % 2) as 0 | 1 })),
  });
  assert.equal(constant.ok, false);
  const separated = computeCalibrationRecalibration({
    pairs: [
      ...Array.from({ length: 5 }, () => ({ prob: 0.1, outcome: 0 as const })),
      ...Array.from({ length: 5 }, () => ({ prob: 0.9, outcome: 1 as const })),
    ],
  });
  assert.equal(separated.ok, false);
});

check("Exact paired Walsh CI indexing and large-n sign p", () => {
  const r = computeExactPairedNonparam({
    pairs: [1, 2, 3, 4, 5, 6, 7, 8].map((d) => ({ pre: 10, post: 10 + d })),
  });
  assert.ok(r.ok && r.ciLo === 2 && r.ciHi === 7);
  const big = computeExactPairedNonparam({
    pairs: Array.from({ length: 2000 }, (_, i) => ({ pre: 0, post: i < 1100 ? 1 : -1 })),
  });
  assert.ok(big.ok && Number.isFinite(big.signPValue) && big.signPValue > 0 && big.signPValue < 0.001);
});

check("Win ratio zero Bebu-Lachin variance is an error, not SE=1e-6", () => {
  const r = computeWinRatioHierarchical({
    patients: [
      { arm: "T", tier1Time: 1, tier1Event: 0, tier2Score: 1 },
      { arm: "T", tier1Time: 2, tier1Event: 1, tier2Score: 0 },
      { arm: "C", tier1Time: 3, tier1Event: 0, tier2Score: 0 },
      { arm: "C", tier1Time: 1, tier1Event: 1, tier2Score: 2 },
    ],
  });
  assert.equal(r.ok, false);
});

check("Youden endpoint thresholds are scale-relative", () => {
  const r = computeYoudenThreshold([0.003, 0.004, 0.005], [0.001, 0.002, 0.0025]);
  assert.ok(r.ok && r.bestThreshold > 0 && r.bestThreshold < 0.01);
});

check("Fleiss unused category omitted, MANOVA excess eigenvalues rejected", () => {
  const f = computeFleissKappa({ counts: [[3, 0, 0], [0, 3, 0], [2, 1, 0], [1, 2, 0]] });
  assert.ok(f.ok && f.categoryKappa.length === 2);
  assert.equal(
    computeManovaWilksPillai({ eigenvalues: [0.5, 0.4, 0.3], pOutcomes: 2, gGroups: 2, totalN: 60 }).ok,
    false,
  );
});

check("PERMANOVA infinite pseudo-F permutations still count as extreme", () => {
  const r = analyzePermanova({
    samples: [
      { group: "A", values: [0] }, { group: "A", values: [0] },
      { group: "B", values: [10] }, { group: "B", values: [10] },
    ],
    nPerm: 99,
    seed: 42,
  });
  assert.ok(r.ok && !Number.isFinite(r.pseudoF));
  // Some label permutations reproduce the homogeneous grouping, so p > 1/100.
  assert.ok(r.pValue > 0.01, `p=${r.pValue}`);
});

console.log(`\n${passed}/${passed} checks passed.`);
