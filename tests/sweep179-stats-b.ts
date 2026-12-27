// Sweep cycle 179 lane B pins (B2-B18; B1 wiring is lane 1 / #676).
// UNRUN at PR time per lane instructions — run before merge/drain.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeCorrelationMatrix, computePartialCorrelation } from "../src/stats/xy/correlation-suite";
import { runFriedmanPostHoc } from "../src/stats/column/friedman-posthoc";
import { fitExponentialDecay } from "../src/stats/xy/exp-decay-quick";
import { computeCfuTiter, computeMoiPlan, computeReedMuenchTcid50 } from "../src/lib/microbiology-titer";
import { generateRandomizationPlan } from "../src/lib/randomization-blinding";
import { runWelchAnovaSuite } from "../src/stats/column/welch-anova-suite";
import { analyzeContingencyTable } from "../src/stats/contingency/chisq-table-suite";
import { computeProportionCis, runCochranArmitageTrend } from "../src/stats/contingency/proportion-trend";
import { comparePoissonRates } from "../src/stats/contingency/poisson-rates";
import { runJzsBayesTTest } from "../src/stats/column/bayes-t-suite";
import { analyzeViabilityAssay } from "../src/lib/viability-assay";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

check("B3 constant variable / constant control are errors, not r=0", () => {
  assert.ok("error" in computeCorrelationMatrix([
    { name: "X", values: [1, 2, 3, 4, 5] },
    { name: "C", values: [7, 7, 7, 7, 7] },
  ]));
  const partial = computePartialCorrelation([1, 2, 3, 4, 5, 6], [2, 4, 5, 4, 6, 7], [3, 3, 3, 3, 3, 3]);
  assert.ok("error" in partial && partial.error.includes("constant"));
});

check("B4 Kendall tau-b with heavy ties uses tie-corrected variance", () => {
  const res = computeCorrelationMatrix([
    { name: "X", values: [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4] },
    { name: "Y", values: [1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4] },
  ], "kendall");
  assert.ok(!("error" in res));
  const cell = res.matrix[0]![1]!;
  assert.ok(cell.r > 0.8 && cell.pValue < 0.01);
  assert.ok(cell.ciLow < cell.r && cell.ciHigh > cell.r && cell.ciHigh <= 1);
});

check("B5/B6 Friedman: Dunn-style naming, tie-adjusted SE, perfect concordance F=Infinity", () => {
  const perfect = runFriedmanPostHoc([[1, 2, 3], [1, 2, 3], [1, 2, 3], [1, 2, 3]]);
  assert.ok(!("error" in perfect));
  assert.equal(perfect.imanDavenportF, Number.POSITIVE_INFINITY);
  assert.equal(perfect.imanDavenportP, 0);
  const tied = runFriedmanPostHoc([[1, 1, 2], [1, 1, 3], [2, 2, 3], [1, 1, 2], [2, 2, 4]]);
  assert.ok(!("error" in tied));
  const untiedSe = Math.sqrt((3 * 4) / (6 * 5));
  assert.ok(tied.pairwise[0]!.se < untiedSe, "tie-adjusted SE must shrink");
  assert.ok(!src("src/components/friedman-posthoc-panel.tsx").includes("Nemenyi"));
});

check("B7/B8 exp-decay: offset time axis fits, alpha validated, k finite", () => {
  const pts = [0, 1, 2, 4, 6, 10].map((dt) => ({
    time: 100 + dt,
    value: 10 + 100 * Math.exp(-0.4 * dt),
  }));
  const fit = fitExponentialDecay(pts);
  assert.ok(!("error" in fit));
  assert.ok(Math.abs(fit.halfLife - Math.LN2 / 0.4) < 0.05, `halfLife=${fit.halfLife}`);
  assert.ok(Math.abs(fit.y0 - 110) < 1);
  assert.ok(Number.isFinite(fit.k) && fit.rmse < 0.01);
  assert.ok("error" in fitExponentialDecay(pts, { alpha: 1 }));
  assert.ok("error" in fitExponentialDecay(pts, { alpha: 0 }));
});

check("B9 CFU weighted estimate uses countable plates only; zero plates report LOD", () => {
  const res = computeCfuTiter([
    { dilutionFactor: 1e-4, volumePlatedMl: 0.1, colonies: 400 },
    { dilutionFactor: 1e-5, volumePlatedMl: 0.1, colonies: 50 },
  ]);
  assert.ok(!("error" in res));
  assert.equal(res.countablePlates, 1);
  assert.ok(Math.abs(res.weightedCfuPerMl - 50 / 1e-6) < 1);
  const none = computeCfuTiter([{ dilutionFactor: 1e-4, volumePlatedMl: 0.1, colonies: 400 }]);
  assert.ok(!("error" in none) && Number.isNaN(none.weightedCfuPerMl));
  const zero = computeCfuTiter([{ dilutionFactor: 1e-2, volumePlatedMl: 0.1, colonies: 0 }]);
  assert.ok(!("error" in zero));
  assert.equal(zero.detectionLimitCfuPerMl, 1000);
  assert.ok(zero.warnings.some((w) => w.includes("detection limit")));
});

check("B10/B17 randomization: __proto__ names, cap, duplicate strata, seed reporting", () => {
  const plan = generateRandomizationPlan({ arms: ["__proto__", "Control"], nPerArm: 3, strata: ["__proto__"], seed: 7 });
  assert.ok(!("error" in plan));
  assert.equal(plan.totalSubjects, 6);
  assert.equal(plan.balance["__proto__"]!["__proto__"], 3);
  assert.ok("error" in generateRandomizationPlan({ arms: ["A", "B"], nPerArm: 1_000_000, seed: 1 }));
  assert.ok("error" in generateRandomizationPlan({ arms: ["A", "B"], nPerArm: 2, strata: ["F", "F"], seed: 1 }));
  assert.ok("error" in generateRandomizationPlan({ arms: ["A", "B"], nPerArm: 2, seed: 1.5 }));
  const neg = generateRandomizationPlan({ arms: ["A", "B"], nPerArm: 2, seed: -1 });
  assert.ok(!("error" in neg) && neg.seed === 4294967295);
});

check("B11 Welch pairwise CI labelled unadjusted", () => {
  const res = runWelchAnovaSuite([
    { name: "A", values: [1, 2, 3, 4] },
    { name: "B", values: [3, 4, 5, 6] },
    { name: "C", values: [8, 9, 10, 11] },
  ]);
  assert.ok(!("error" in res));
  assert.equal(res.pairwise[0]!.ciAdjusted, false);
  assert.ok(res.table.columns.some((c) => c.includes("Unadjusted")));
});

check("B12 chi-square: name-length mismatch errors; sparse warning does not recommend G-test", () => {
  assert.ok("error" in analyzeContingencyTable([[10, 20], [20, 10]], { rowNames: ["a", "b", "c"] }));
  assert.ok("error" in analyzeContingencyTable([[10, 20], [20, 10]], { colNames: ["a"] }));
  const sparse = analyzeContingencyTable([[1, 2], [3, 40]]);
  assert.ok(!("error" in sparse));
  assert.ok(sparse.warnings.some((w) => w.includes("exact/Monte Carlo") && w.includes("does not fix")));
});

check("B13 exact binomial caps switch to approximation; zero-event Wald CI is null", () => {
  const prop = computeProportionCis({ successes: 51000, trials: 100000, nullP: 0.5 });
  assert.ok(!("error" in prop));
  assert.equal(prop.exactBinomialApprox, true);
  assert.ok(prop.exactBinomialP !== null && prop.exactBinomialP < 0.001);
  const pois = comparePoissonRates({ eventsA: 60000, exposureA: 100, eventsB: 50000, exposureB: 100 });
  assert.ok(!("error" in pois));
  assert.equal(pois.pExactApprox, true);
  const zero = comparePoissonRates({ eventsA: 0, exposureA: 100, eventsB: 0, exposureB: 100 });
  assert.ok(!("error" in zero));
  assert.equal(zero.rateDiffCiLow, null);
  assert.equal(zero.rateDiffCiHigh, null);
});

check("B15 huge magnitudes: correlation scales, Bayes/Welch/viability error instead of NaN answers", () => {
  const corr = computeCorrelationMatrix([
    { name: "X", values: [1e200, 2e200, 3e200, 4e200, 5e200] },
    { name: "Y", values: [2e200, 4e200, 6e200, 8e200, 1e201] },
  ]);
  assert.ok(!("error" in corr));
  assert.ok(Math.abs(corr.matrix[0]![1]!.r - 1) < 1e-9);
  assert.ok("error" in runJzsBayesTTest({ design: "one-sample", groupA: [1e200, 2e200, 3e200] }));
  assert.ok("error" in runWelchAnovaSuite([
    { name: "A", values: [1e200, 2e200, 3e200] },
    { name: "B", values: [1, 2, 3] },
    { name: "C", values: [4, 5, 6] },
  ]));
  assert.ok("error" in analyzeViabilityAssay({
    blankControls: [1e200, 2e200],
    vehicleControls: [3e200, 4e200],
    samples: [{ name: "S", readings: [2e200, 2.5e200] }],
  }));
});

check("B17 assorted: CA 2 groups, viability warnings, Reed-Muench edges, Bayes prior note, MOI integer cells", () => {
  const ca = runCochranArmitageTrend([
    { label: "lo", score: 0, events: 2, total: 20 },
    { label: "hi", score: 1, events: 12, total: 20 },
  ]);
  assert.ok(!("error" in ca) && ca.zStat > 0);
  const via = analyzeViabilityAssay({
    blankControls: [100, 102, 98],
    vehicleControls: [1000, 1010, 990],
    samples: [
      { name: "S", readings: [500] },
      { name: "S", readings: [600, 610] },
    ],
  });
  assert.ok(!("error" in via));
  assert.ok(via.warnings.some((w) => w.includes("single reading")));
  assert.ok(via.warnings.some((w) => w.includes("Duplicate sample name")));
  assert.ok("error" in computeReedMuenchTcid50([
    { log10Dilution: -1, positive: 8, total: 8 },
    { log10Dilution: -1, positive: 0, total: 8 },
  ], 0.1));
  assert.ok("error" in computeReedMuenchTcid50([
    { log10Dilution: 1, positive: 8, total: 8 },
    { log10Dilution: -1, positive: 0, total: 8 },
  ], 0.1));
  const exactEnd = computeReedMuenchTcid50([
    { log10Dilution: -1, positive: 4, total: 8 },
    { log10Dilution: -2, positive: 4, total: 4 },
  ], 0.1);
  assert.ok(!("error" in exactEnd));
  assert.equal(exactEnd.log10Tcid50PerInoculum, -2);
  assert.equal(exactEnd.proportionalDistance, 0);
  const bayes = runJzsBayesTTest({ design: "two-sample", groupA: [10, 11, 12, 11], groupB: [8, 9, 8, 9] });
  assert.ok(!("error" in bayes));
  assert.ok(bayes.summary.includes("equal prior odds"));
  assert.ok(Math.abs(Math.exp(bayes.logBf10) - bayes.bf10) / bayes.bf10 < 1e-9);
  assert.ok("error" in computeMoiPlan({ targetMoi: 1, cellCount: 100.5, titerPerMl: 1e8 }));
});

check("B2/B14/B16/B18 panel source pins: real inputs, sample gating, random seed, a11y", () => {
  const micro = src("src/components/microbiology-titer-dialog.tsx");
  assert.ok(micro.includes("mb-cfu-input") && micro.includes("mb-tcid-input"));
  assert.ok(micro.includes("disabled={!activeEdited}"));
  assert.ok(!micro.includes("DEFAULT_CFU") && !micro.includes("DEFAULT_TCID"));
  for (const panel of [
    "kruskal-dunn-panel", "correlation-suite-panel", "proportion-trend-panel",
    "randomization-dialog", "welch-anova-panel", "bayes-t-panel",
    "poisson-rates-panel", "viability-assay-dialog", "friedman-posthoc-panel",
    "chisq-table-panel", "exp-decay-panel", "microbiology-titer-dialog",
  ]) {
    const s = src(`src/components/${panel}.tsx`);
    assert.ok(s.includes("Worked example data"), `${panel} sample label`);
    assert.ok(!s.includes('role="tab"') && !s.includes('role="tablist"'), `${panel} tab roles`);
  }
  assert.ok(src("src/components/kruskal-dunn-panel.tsx").includes("kd-add-group"));
  assert.ok(src("src/components/correlation-suite-panel.tsx").includes("corr-add-var"));
  assert.ok(src("src/components/viability-assay-dialog.tsx").includes("va-add-sample"));
  const rnd = src("src/components/randomization-dialog.tsx");
  assert.ok(rnd.includes("Math.random()") && rnd.includes("rnd-block-size"));
  assert.ok(!rnd.includes('useState("42")'));
  assert.ok(src("src/components/exp-decay-panel.tsx").includes("ed-not-converged"));
});

console.log(`\n${passed}/12 checks passed.`);
