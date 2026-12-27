/// <reference types="node" />
// Sweep-180 lane D pins (S2-81..S2-92 suite internals). UNRUN by the lane
// (code-reading only); coordinator gate runs:
//   node --import tsx tests/sweep180/lane-d-stats.ts
import assert from "node:assert/strict";
import { analyzeBrunnerMunzel } from "../../src/stats/column/brunner-munzel-suite";
import { analyzeBayesAbBeta } from "../../src/stats/contingency/bayes-ab-beta-suite";
import {
  analyzeCalibrationBrier,
  parseCalibrationRows,
  type CalibrationObs,
} from "../../src/stats/column/calibration-brier-suite";
import { analyzeCompositionalClr } from "../../src/stats/multiple/compositional-clr-suite";
import { analyzeLandmarkHazard } from "../../src/stats/survival/landmark-hazard-suite";
import { analyzeBenfordAudit } from "../../src/stats/column/benford-digit-audit";
import { analyzeDecisionCurve, type DcaObs } from "../../src/stats/column/decision-curve-suite";
import { fitSegmentedRegression, parseSegmentedPoints } from "../../src/stats/xy/segmented-regression";
import { fitQuantileRegression, parseQuantilePoints } from "../../src/stats/xy/quantile-regression";
import { analyzeKrippendorffAlpha } from "../../src/stats/contingency/krippendorff-alpha-suite";
import { fitIsotonicPava } from "../../src/stats/xy/isotonic-pava-suite";
import { compareDependentCorrelations } from "../../src/stats/xy/correlation-compare-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

// Cliff's delta = P(X > Y) - P(X < Y): X entirely below Y gives -1, not +1.
check("brunner-munzel cliff delta sign", () => {
  const res = analyzeBrunnerMunzel({ groupX: [1, 2, 3], groupY: [10, 11, 12] });
  assert.ok(res.ok);
  assert.equal(res.pHat, 1);
  assert.equal(res.varghaDelaneyA12, 0);
  assert.equal(res.cliffsDelta, -1);
  const swapped = analyzeBrunnerMunzel({ groupX: [10, 11, 12], groupY: [1, 2, 3] });
  assert.ok(swapped.ok);
  assert.equal(swapped.cliffsDelta, 1);
});

// Uniform theta quadrature missed the posterior peak at large n
// (200-node CI weights summed to 0.18 at nA = 100000, CrI ran to ~+1).
check("bayes ab large-n credible interval", () => {
  const res = analyzeBayesAbBeta({ kA: 50000, nA: 100000, kB: 50000, nB: 100000 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.probBGtA - 0.5) < 0.01, `prob=${res.probBGtA}`);
  // diff sd = sqrt(2 * 0.25 / 100000) = 0.002236; 95% CrI ~ +/-0.00438
  assert.ok(Math.abs(res.diffCiLow + 0.00438) < 0.001, `ciLow=${res.diffCiLow}`);
  assert.ok(Math.abs(res.diffCiHigh - 0.00438) < 0.001, `ciHigh=${res.diffCiHigh}`);
});

// Tied predictions must not split across HL/ECE bins (row-order dependence:
// events-first gave HL chi2 = 16, ECE = 0.4; alternating gave 0, 0).
check("calibration tied-p bins are order-invariant; p=0/1 accepted", () => {
  const eventsFirst: CalibrationObs[] = [
    ...Array.from({ length: 10 }, () => ({ y: 1 as const, p: 0.5 })),
    ...Array.from({ length: 10 }, () => ({ y: 0 as const, p: 0.5 })),
  ];
  const alternating: CalibrationObs[] = Array.from({ length: 20 }, (_, i) => ({
    y: (i % 2) as 0 | 1,
    p: 0.5,
  }));
  const a = analyzeCalibrationBrier({ rows: eventsFirst, nBins: 5 });
  const b = analyzeCalibrationBrier({ rows: alternating, nBins: 5 });
  assert.ok(a.ok && b.ok);
  assert.ok(Math.abs(a.hlChiSq - b.hlChiSq) < 1e-12);
  assert.ok(Math.abs(a.ece - b.ece) < 1e-12);
  assert.ok(a.hlChiSq < 1e-12 && a.ece < 1e-12);

  const perfect: CalibrationObs[] = [
    ...Array.from({ length: 5 }, () => ({ y: 0 as const, p: 0 })),
    ...Array.from({ length: 5 }, () => ({ y: 1 as const, p: 1 })),
  ];
  const perf = analyzeCalibrationBrier({ rows: perfect, nBins: 5 });
  assert.ok(perf.ok);
  assert.equal(perf.brierScore, 0);
});

// Zero replacement must be scale-invariant; all-zero sample is an error,
// not a uniform composition; diversity uses the observed composition.
check("compositional clr zero replacement scale invariance", () => {
  const scaled = (c: number) =>
    analyzeCompositionalClr({
      matrix: [
        [0, 1 * c, 1 * c],
        [2 * c, 1 * c, 1 * c],
      ],
    });
  const small = scaled(0.001);
  const mid = scaled(1);
  const large = scaled(1000);
  assert.ok(small.ok && mid.ok && large.ok);
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 3; j++) {
      assert.ok(Math.abs(small.clrMatrix[i][j] - mid.clrMatrix[i][j]) < 1e-12);
      assert.ok(Math.abs(large.clrMatrix[i][j] - mid.clrMatrix[i][j]) < 1e-12);
    }
    assert.ok(Math.abs(small.shannon[i] - mid.shannon[i]) < 1e-12);
  }
  assert.equal(
    analyzeCompositionalClr({ matrix: [[0, 0, 0], [1, 2, 3]] }).ok,
    false,
  );
  const div = analyzeCompositionalClr({ matrix: [[10, 0, 20], [5, 5, 10]] });
  assert.ok(div.ok);
  // Observed composition [1/3, 0, 2/3]: H = 0.636514, Simpson 1-D = 4/9.
  assert.ok(Math.abs(div.shannon[0] - 0.636514) < 1e-6);
  assert.ok(Math.abs(div.simpson[0] - 4 / 9) < 1e-12);
});

// KM / Nelson-Aalen are not estimable beyond maximum follow-up.
check("landmark target beyond follow-up rejected", () => {
  const obs = [
    { time: 2, event: 1 as const },
    { time: 4, event: 0 as const },
    { time: 6, event: 1 as const },
    { time: 8, event: 0 as const },
  ];
  assert.equal(analyzeLandmarkHazard({ obs, landmarkT1: 2, targetT2: 100 }).ok, false);
  assert.equal(analyzeLandmarkHazard({ obs, landmarkT1: 2, targetT2: 8 }).ok, true);
});

// Terminal digit is the last recorded digit (x.34 -> 4), not rounded units.
check("benford terminal digit uses last decimal digit", () => {
  const values = Array.from({ length: 20 }, (_, i) => i + 1 + 0.34);
  const res = analyzeBenfordAudit({ values });
  assert.ok(res.ok);
  // All 20 terminal digits are 4: chi2 = 18^2/2 + 9*(2^2/2) = 180.
  assert.ok(Math.abs(res.terminalChiSq - 180) < 1e-9, `chi2=${res.terminalChiSq}`);
});

// Usable range is the longest contiguous run, not first-to-last beating
// threshold (this data beats at 5-20% and 30-45% but loses at 25%).
check("decision curve usable range is contiguous", () => {
  const rows: DcaObs[] = [
    [0, 0.57], [0, 0.26], [1, 0.76], [1, 0.65], [0, 0.09], [0, 0.89],
    [1, 0.43], [0, 0.7], [1, 0.72], [0, 0.59], [0, 0.9], [0, 0.02],
    [0, 0.94], [1, 0.69], [1, 0.73], [0, 0.76], [1, 0.55], [1, 0.23],
    [0, 0.76], [1, 0.93],
  ].map(([y, p]) => ({ y: y as 0 | 1, p }));
  const res = analyzeDecisionCurve({ rows, focusThreshold: 0.2 });
  assert.ok(res.ok);
  assert.equal(res.usableMin, 0.05);
  assert.equal(res.usableMax, 0.2);
});

// A corrupt first data row ("1,bad") is not a header and must not be dropped.
check("parsers do not swallow corrupt first row as header", () => {
  assert.equal(
    parseSegmentedPoints("1,bad\n2,3\n3,4\n4,5\n5,6\n6,7\n7,8\n8,9").ok,
    false,
  );
  assert.equal(parseQuantilePoints("1,bad\n2,3\n3,4\n4,5\n5,6\n6,7").ok, false);
  assert.equal(
    parseCalibrationRows(
      "0,bad\n1,0.5\n0,0.2\n1,0.8\n0,0.3\n1,0.7\n0,0.4\n1,0.6\n0,0.1\n1,0.9\n0,0.3",
    ).ok,
    false,
  );
  // Genuine two-token text headers still work.
  assert.equal(
    parseSegmentedPoints("X,Y\n1,2\n2,3\n3,4\n4,5\n5,6\n6,7\n7,8").ok,
    true,
  );
});

// Absolute epsilon thresholds must not misread tiny-scale data as constant.
check("tiny-scale data is not constant (isotonic/quantile/krippendorff/segmented)", () => {
  const iso = fitIsotonicPava({
    points: Array.from({ length: 10 }, (_, i) => ({ x: i + 1, y: (i + 1) * 1e-9 })),
    direction: "increasing",
    nPerm: 1000,
    seed: 42,
  });
  assert.ok(iso.ok);
  assert.ok(Math.abs(iso.r2Iso - 1) < 1e-12);
  assert.ok(iso.pMono < 0.01, `pMono=${iso.pMono}`);

  const quant = fitQuantileRegression({
    points: Array.from({ length: 10 }, (_, i) => {
      const x = (i + 1) * 1e-7;
      return { x, y: 2e-7 + 3 * x };
    }),
    tau: 0.5,
    nBoot: 100,
    seed: 42,
  });
  assert.ok(quant.ok);
  assert.ok(Math.abs(quant.slope - 3) < 1e-6, `slope=${quant.slope}`);

  const kripp = analyzeKrippendorffAlpha({
    matrix: [["0", "0.000000001"], ["0", "0.000000001"], ["0.000000001", "0"]],
    metric: "interval",
    nBoot: 100,
  });
  assert.ok(kripp.ok);
  assert.ok(Math.abs(kripp.alpha + 2 / 3) < 1e-9, `alpha=${kripp.alpha}`);

  const seg = fitSegmentedRegression({
    points: Array.from({ length: 12 }, (_, i) => {
      const u = i + 1;
      return { x: u * 1e-8, y: 10 + 0.5 * u + 3 * Math.max(0, u - 6) };
    }),
  });
  assert.ok(seg.ok);
  assert.ok(Math.abs(seg.breakpoint - 6e-8) < 0.3e-8, `psi=${seg.breakpoint}`);
  assert.ok(Math.abs(seg.slope1 / 5e7 - 1) < 0.05, `slope1=${seg.slope1}`);
});

// "1" / "1.0" / "01" are one numeric category for ordinal/interval metrics.
check("krippendorff numeric labels canonicalised", () => {
  const res = analyzeKrippendorffAlpha({
    matrix: [["1", "1.0"], ["2", "2.0"], ["01", "2"]],
    metric: "ordinal",
    nBoot: 100,
  });
  assert.ok(res.ok);
  assert.equal(res.nCategories, 2);
});

// A positive-definite correlation matrix with tiny determinant (4e-12)
// is valid; equal correlations give p = 1.
check("correlation compare near-singular positive-definite matrix", () => {
  const res = compareDependentCorrelations({
    r12: 0.999999,
    r13: 0.999999,
    r23: 0.999998,
    n: 60,
  });
  assert.ok(res.ok);
  assert.ok(res.detR > 0 && res.detR < 1e-10);
  assert.ok(Math.abs(res.pWilliams - 1) < 1e-12);
});

console.log(`sweep180 lane-d-stats: ${passed} passed`);
