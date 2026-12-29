// Sweep-186 lane C pins — UNRUN (code-reading sweep; drain runs these).
// Regressions/incomplete fixes in the merged sweep-184/185 stats fixes.
import assert from "node:assert/strict";
import { computeAcceptanceSamplingAql } from "../../src/stats/contingency/acceptance-sampling-aql";
import { fitMultinomialLogit } from "../../src/stats/xy/multinomial-logit-suite";
import { computeCompetingRisksCif } from "../../src/stats/survival/competing-risks-cif";
import { computeYoudenThreshold } from "../../src/stats/multiple/youden-threshold-sweep";
import { computeCalibrationRecalibration } from "../../src/stats/column/brier-net-benefit-dca";
import { computeFunnelPublicationBias } from "../../src/stats/column/funnel-egger-bias";

// Acceptance: k=0 recurrence underflowed Pa to 0 at n=1000, c=990, p=0.99
// (true Pa = 0.5427) and AOQL to ~53% (true ~97.7% at p ~97.8%).
const acc = computeAcceptanceSamplingAql({ n: 1000, c: 990, aqlPct: 98, ltpdPct: 99 });
assert.ok(acc.ok && acc.consumerBeta > 0.5 && acc.consumerBeta < 0.58, `beta=${acc.ok && acc.consumerBeta}`);
assert.ok(acc.ok && acc.aoqlPct > 90, `aoql=${acc.ok && acc.aoqlPct}`);

// Multinomial quasi-separation: A=[0,1], B=[1,2], C=[2,3] (boundary ties)
// has no finite MLE; overlapping classes and all-classes-at-both-x do.
assert.equal(
  fitMultinomialLogit([0, 0, 1, 1, 1, 2, 2, 2, 3], [0, 0, 0, 1, 1, 1, 2, 2, 2]).ok,
  false,
);
// Truly overlapping: every class appears at both low and high x (the
// earlier pin draft was itself quasi-separated: class 0 absent above x=1).
const overlap = fitMultinomialLogit(
  [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4],
  [0, 0, 1, 2, 0, 1, 1, 2, 0, 1, 2, 2, 0, 1, 2, 2, 0, 1, 2, 2],
);
assert.ok(overlap.ok, "overlapping classes must still fit");

// Competing risks: IPCW-weighted rTot must not zero the score variance.
// Per group: 8 competing t=1, 90 censored t=2, 2 primary t=10. At t=10
// dTotal=4, unweighted riskCount=20, p1=0.5 => variance contribution
// 4*0.25*(16/19) = 0.842 (weighted-rTot factor gave 0.104).
const crRows = ([0, 1] as const).flatMap((group) => [
  ...Array.from({ length: 8 }, () => ({ time: 1, status: 2 as const, group })),
  ...Array.from({ length: 90 }, () => ({ time: 2, status: 0 as const, group })),
  ...Array.from({ length: 2 }, () => ({ time: 10, status: 1 as const, group })),
]);
const cr = computeCompetingRisksCif({ rows: crRows, horizon: 10 });
assert.ok(cr.ok && Math.abs(cr.variance - 16 / 19) < 1e-9, `variance=${cr.ok && cr.variance}`);

// Youden: opposite-sign extremes have midpoint 0 and J=1 (was thresholds
// [-Inf, Inf, Inf], best J=0).
const yd = computeYoudenThreshold([1e308, 1e308, 1e308], [-1e308, -1e308, -1e308]);
assert.ok(yd.ok && yd.bestThreshold === 0 && yd.youdenJ === 1 && yd.auc === 1);

// Brier calibration quasi-separation: outcomes touch at prob=0.5.
const brier = computeCalibrationRecalibration({
  pairs: [
    ...Array.from({ length: 4 }, () => ({ prob: 0.1, outcome: 0 as const })),
    { prob: 0.5, outcome: 0 as const },
    { prob: 0.5, outcome: 1 as const },
    ...Array.from({ length: 4 }, () => ({ prob: 0.9, outcome: 1 as const })),
  ],
});
assert.equal(brier.ok, false);

// Funnel: extreme SE ratio (seMin/seMed = 5e-201) must not overflow weights
// or Egger spp. Pooled FE ~ 0 (first study dominates), Egger intercept 1.0.
const funnel = computeFunnelPublicationBias(
  [0, 1, 2, 3, 4].map((effect, i) => ({
    study: `S${i}`,
    effect,
    se: [1e-200, 1, 2, 3, 4][i],
  })),
);
assert.ok(funnel.ok, "extreme SE ratio must be accepted");
if (funnel.ok) {
  assert.ok(Math.abs(funnel.pooledFe) < 1e-12, `pooledFe=${funnel.pooledFe}`);
  assert.ok(Math.abs(funnel.eggerIntercept - 1.0) < 1e-9, `intercept=${funnel.eggerIntercept}`);
}

// Funnel Begg: dt*dv underflow must not drop a concordant pair.
// S0/S1: dt~3e-243, dv=3e-160, product underflows to 0. S=7,
// tauDen=sqrt(7*10) => tau=0.837 (product form gave S=6, tau=0.775).
// (Effects 1e-90, not 1e-70: at 1e-70 the pooled mean swamps S0/S1's
// t* difference below double precision, a genuine tie.)
const begg = computeFunnelPublicationBias([
  { study: "S0", effect: 0, se: 1e-80 },
  { study: "S1", effect: 1e-250, se: 2e-80 },
  { study: "S2", effect: 1e-90, se: 1 },
  { study: "S3", effect: 2e-90, se: 2 },
  { study: "S4", effect: 3e-90, se: 3 },
]);
assert.ok(begg.ok && begg.beggTau > 0.8, `beggTau=${begg.ok && begg.beggTau}`);

console.log("sweep186 stats-c pins: ok");
