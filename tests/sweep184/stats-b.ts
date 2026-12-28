// Sweep 184 Lane B pins (UNRUN — code-reading cycle; do not claim executed).
import assert from "node:assert/strict";
import { computeCompetingRisksCif } from "../../src/stats/survival/competing-risks-cif";
import { fitLogLogisticAft } from "../../src/stats/survival/log-logistic-aft";
import { computeMantelCoxTrend } from "../../src/stats/survival/mantel-cox-trend";
import {
  computeStratifiedLogRank,
  parseStratifiedSurvivalText,
  type StratifiedSurvivalRow,
} from "../../src/stats/survival/stratified-logrank-suite";
import { fitBivariateCopulas } from "../../src/stats/xy/bivariate-copula-kendall";
import { computeDrugSynergy } from "../../src/stats/xy/bliss-loewe-synergy";
import { computeClsiEp06Linearity } from "../../src/stats/xy/clsi-ep06-linearity";
import { decodeGaussianHmm2 } from "../../src/stats/xy/hidden-markov-viterbi";
import { fitMultinomialLogit } from "../../src/stats/xy/multinomial-logit-suite";
import { detectChangepoints } from "../../src/stats/xy/poisson-changepoint-pelt";
import { centralChiSquareCdf } from "../../src/stats/distributions";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Competing risks: all-at-risk-die tie contributes zero score variance", () => {
  const rows = [0, 1].flatMap((group) =>
    [1, 2, 3].map((time) => ({
      time,
      status: 1 as const,
      group: group as 0 | 1,
    })),
  );
  const res = computeCompetingRisksCif({ rows, horizon: 10 });
  assert.ok(res.ok);
  // t=1: 2*.25*4/5=0.4; t=2: 2*.25*2/3=1/3; t=3: d=rTot so 0.
  assert.ok(Math.abs(res.variance - (0.4 + 1 / 3)) < 1e-12, String(res.variance));
  assert.equal(res.score, 0);
});

const trendRows = [
  { time: 20, event: 1 as const, score: 0 }, { time: 24, event: 1 as const, score: 0 },
  { time: 28, event: 0 as const, score: 0 }, { time: 32, event: 0 as const, score: 0 },
  { time: 10, event: 1 as const, score: 1 }, { time: 14, event: 1 as const, score: 1 },
  { time: 18, event: 1 as const, score: 1 }, { time: 22, event: 0 as const, score: 1 },
  { time: 3, event: 1 as const, score: 2 }, { time: 5, event: 1 as const, score: 2 },
  { time: 7, event: 1 as const, score: 2 }, { time: 9, event: 1 as const, score: 2 },
];

check("Mantel-Cox trend: affine score invariance at 1e200 / 1e-200; O/E undefined group", () => {
  const base = computeMantelCoxTrend(trendRows);
  assert.ok(base.ok);
  for (const s of [1e200, 1e-200]) {
    const scaled = computeMantelCoxTrend(trendRows.map((r) => ({ ...r, score: r.score * s })));
    assert.ok(scaled.ok, `scale ${s}`);
    assert.ok(Math.abs(scaled.chiSqTrend - base.chiSqTrend) < 1e-9);
  }
  const withGhost = computeMantelCoxTrend([
    ...trendRows,
    { time: 1, event: 0 as const, score: 3 },
    { time: 1, event: 0 as const, score: 3 },
    { time: 1, event: 0 as const, score: 3 },
  ]);
  assert.ok(withGhost.ok);
  assert.ok(Number.isNaN(withGhost.groups[3].oeRatio));
});

check("Stratified log-rank: sparse Peto HR capped finite; NaN header not swallowed", () => {
  const rows: StratifiedSurvivalRow[] = [
    { time: 1, event: 1, group: 1, stratum: "A" },
    ...Array.from({ length: 9999 }, () => ({
      time: 10,
      event: 0 as const,
      group: 0 as const,
      stratum: "A",
    })),
    { time: 5, event: 1, group: 0, stratum: "B" },
    { time: 5, event: 1, group: 1, stratum: "B" },
  ];
  const res = computeStratifiedLogRank(rows);
  assert.ok(res.ok);
  assert.ok(Number.isFinite(res.hazardRatio) && Number.isFinite(res.hrCiHigh));
  assert.ok(Math.abs(res.hazardRatio - Math.exp(50)) / Math.exp(50) < 1e-12);
  assert.equal(parseStratifiedSurvivalText("NaN,1,0,A\n5,1,0,A").ok, false);
});

const aftRows = [
  { time: 4.2, event: 1 as const, x: 0 }, { time: 5.1, event: 1 as const, x: 0 },
  { time: 6.0, event: 1 as const, x: 0 }, { time: 7.3, event: 1 as const, x: 0 },
  { time: 8.4, event: 0 as const, x: 0 }, { time: 5.8, event: 1 as const, x: 0.5 },
  { time: 7.9, event: 1 as const, x: 0.5 }, { time: 9.5, event: 1 as const, x: 0.5 },
  { time: 11.2, event: 0 as const, x: 0.5 }, { time: 9.8, event: 1 as const, x: 1 },
  { time: 12.4, event: 1 as const, x: 1 }, { time: 15.1, event: 1 as const, x: 1 },
  { time: 18.0, event: 0 as const, x: 1 }, { time: 14.5, event: 1 as const, x: 1.5 },
  { time: 19.2, event: 1 as const, x: 1.5 }, { time: 22.5, event: 0 as const, x: 1.5 },
];

check("Log-logistic AFT: x-scale invariance, time Jacobian in logLik, AF cap, sigma boundary", () => {
  const base = fitLogLogisticAft(aftRows);
  assert.ok(base.ok);
  for (const s of [1e200, 1e-200]) {
    const scaled = fitLogLogisticAft(aftRows.map((r) => ({ ...r, x: r.x * s })));
    assert.ok(scaled.ok, `scale ${s}`);
    assert.ok(Math.abs(scaled.waldZ - base.waldZ) < 1e-6);
    assert.ok(Number.isFinite(scaled.accelerationFactor));
    assert.ok(Number.isFinite(scaled.afCiLow) && Number.isFinite(scaled.afCiHigh));
  }
  const timeScaled = fitLogLogisticAft(aftRows.map((r) => ({ ...r, time: r.time * 10 })));
  assert.ok(timeScaled.ok);
  assert.ok(
    Math.abs(timeScaled.logLik - (base.logLik - base.events * Math.log(10))) < 1e-6,
    `${timeScaled.logLik} vs ${base.logLik}`,
  );
  const deterministic = fitLogLogisticAft(
    Array.from({ length: 12 }, (_, i) => ({
      time: Math.exp(i * 0.5),
      event: 1 as const,
      x: i * 0.5,
    })),
  );
  assert.equal(deterministic.ok, false);
});

check("Copula: tiny-scale tau sign, perfect monotone refused, n cap", () => {
  const xs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const ys = [1.1, 1.9, 3.2, 3.8, 5.1, 6.2, 6.9, 8.1, 9.0, 10.9, 10.3, 12.1]; // one discordant pair: tau<1
  const tiny = fitBivariateCopulas(xs.map((v) => v * 1e-200), ys.map((v) => v * 1e-200));
  assert.ok(tiny.ok && tiny.kendallTau > 0.7);
  assert.equal(fitBivariateCopulas(xs, xs).ok, false);
  const big = Array.from({ length: 5001 }, (_, i) => i);
  assert.equal(fitBivariateCopulas(big, big.slice().reverse()).ok, false);
});

check("Bliss: identical nonzero excess (zero variance) refuses instead of p=0", () => {
  const rows = [1, 2, 5, 10].map((doseA) => ({
    doseA,
    doseB: 1,
    effA: 0.2,
    effB: 0.2,
    effAB: 0.46, // Bliss expected 0.36, excess exactly +0.10 every pair
  }));
  assert.equal(computeDrugSynergy(rows).ok, false);
});

check("EP06: x/y scale invariance at 1e+/-200; constant-y R2 undefined", () => {
  const curved = [1, 2, 3, 4, 5, 6].map((x) => ({ x, y: x * 10 + x * x * 4 }));
  const base = computeClsiEp06Linearity({ rows: curved, adlPct: 5 });
  assert.ok(base.ok && base.verdict === "Nonlinear");
  for (const s of [1e200, 1e-200]) {
    const yScaled = computeClsiEp06Linearity({
      rows: curved.map((r) => ({ x: r.x, y: r.y * s })),
      adlPct: 5,
    });
    assert.ok(yScaled.ok && yScaled.verdict === "Nonlinear", `y scale ${s}`);
    assert.ok(Math.abs(yScaled.maxDeviationPct - base.maxDeviationPct) < 1e-6);
    const xScaled = computeClsiEp06Linearity({
      rows: curved.map((r) => ({ x: r.x * s, y: r.y })),
      adlPct: 5,
    });
    assert.ok(xScaled.ok && xScaled.verdict === "Nonlinear", `x scale ${s}`);
  }
  const constant = computeClsiEp06Linearity({
    rows: [1, 2, 3, 4, 5, 6].map((x) => ({ x, y: 5 })),
  });
  assert.ok(constant.ok && Number.isNaN(constant.r2Linear));
});

check("HMM: opposite-sign extremes finite, far-from-both refused, equal-mu diff-sd allowed", () => {
  const extreme = decodeGaussianHmm2({
    observations: Array.from({ length: 6 }, () => 1e308),
    mu0: -1e308,
    sd0: 1e308,
    mu1: 1e308,
    sd1: 1e308,
    p00: 0.9,
    p11: 0.9,
  });
  assert.ok(extreme.ok && Number.isFinite(extreme.logLik));
  assert.equal(extreme.state1Count, 6);
  const far = decodeGaussianHmm2({
    observations: Array.from({ length: 6 }, () => 100),
    mu0: 0,
    sd0: 1e-200,
    mu1: 1,
    sd1: 1e-200,
    p00: 0.9,
    p11: 0.9,
  });
  assert.equal(far.ok, false);
  const varRegime = decodeGaussianHmm2({
    observations: [0.01, -0.02, 0.0, 3.0, -2.5, 2.8, 0.01, 0.0],
    mu0: 0,
    sd0: 0.1,
    mu1: 0,
    sd1: 2,
    p00: 0.9,
    p11: 0.9,
  });
  assert.ok(varRegime.ok);
});

check("Multinomial: separation refused; x-scale invariance of accuracy/pseudoR2", () => {
  assert.equal(
    fitMultinomialLogit([0, 1, 2, 3, 4, 5, 6, 7, 8], [0, 0, 0, 1, 1, 1, 2, 2, 2]).ok,
    false,
  );
  const xs = [
    0.0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3.0, 3.3,
    3.6, 3.9, 4.2, 4.5, 4.8, 5.1, 0.4, 1.0, 2.2, 2.9, 3.7, 4.6,
  ];
  const ys = [
    0, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 1,
    2, 1, 2, 2, 2, 2, 0, 0, 1, 1, 2, 2,
  ];
  const base = fitMultinomialLogit(xs, ys);
  assert.ok(base.ok);
  for (const s of [1e200, 1e-200]) {
    const scaled = fitMultinomialLogit(xs.map((v) => v * s), ys);
    assert.ok(scaled.ok, `scale ${s}`);
    assert.ok(Math.abs(scaled.accuracyPct - base.accuracyPct) < 1e-9);
    assert.ok(Math.abs(scaled.pseudoR2 - base.pseudoR2) < 1e-9);
    assert.ok(scaled.coefficients.every((c) => Number.isFinite(c.rrr)));
  }
});

check("Changepoint: normal scale invariance, huge Poisson counts, Bonferroni top-split p", () => {
  const nSeries = [1.0, 1.1, 0.9, 1.0, 1.2, 0.8, 5.0, 5.1, 4.9, 5.2, 4.8, 5.0];
  const base = detectChangepoints({ values: nSeries, model: "normal", minSegLen: 2 });
  assert.ok(base.ok);
  for (const s of [1e200, 1e-200]) {
    const scaled = detectChangepoints({
      values: nSeries.map((v) => v * s),
      model: "normal",
      minSegLen: 2,
    });
    assert.ok(scaled.ok, `scale ${s}`);
    assert.deepEqual(scaled.changepoints, [7]);
    assert.ok(Math.abs(scaled.deltaBic - base.deltaBic) < 1e-6);
  }
  const pSeries = [3, 2, 4, 3, 2, 3, 14, 16, 15, 13, 17, 15, 4, 3, 2, 5, 3, 4];
  const huge = detectChangepoints({
    values: pSeries.map((v) => v * 1e200),
    model: "poisson",
    minSegLen: 3,
  });
  assert.ok(huge.ok);
  // Poisson deviance scales with the counts, so at 1e200 the BIC penalty
  // is negligible and extra splits inside segments are genuinely optimal;
  // the pin is overflow-safety plus the true splits being present.
  assert.ok(huge.changepoints.includes(7) && huge.changepoints.includes(13), `${huge.changepoints}`);
  assert.ok(Number.isFinite(huge.deltaBic) && huge.deltaBic > 0);
  const pRes = detectChangepoints({ values: pSeries, model: "poisson", minSegLen: 3 });
  assert.ok(pRes.ok);
  const naiveP = Math.min(1, Math.max(0, 1 - centralChiSquareCdf(pRes.topSplitChiSq, 1)));
  assert.ok(Math.abs(pRes.topSplitPValue - Math.min(1, naiveP * 13)) < 1e-15);
  assert.ok(Math.abs(pRes.deltaBic - (pRes.nullBic - pRes.optimalBic)) < 1e-9);
});

console.log(`sweep184 stats-b: ${passed} checks passed`);
