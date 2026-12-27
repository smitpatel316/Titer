// Sweep 180 Lane B pins (UNRUN — code-reading cycle; do not claim executed).
import assert from "node:assert/strict";
import { computeGroupSequential } from "../../src/stats/column/group-sequential";
import { computeLinkageDisequilibrium, testHardyWeinberg, testSnpAssociation } from "../../src/stats/contingency/hardy-weinberg-ld";
import { computeWeightedKappa } from "../../src/stats/contingency/weighted-kappa";
import { computeFdrSuite } from "../../src/stats/column/fdr-qvalue-suite";
import { computeDemingRegression } from "../../src/stats/xy/deming-method-suite";
import { computeAutocorrelation } from "../../src/stats/column/autocorrelation-suite";
import { computeProportionCis } from "../../src/stats/contingency/exact-ci-suite";
import { computeWlsRegression } from "../../src/stats/xy/wls-heteroscedasticity";
import { computeRmstComparison } from "../../src/stats/survival/rmst-suite";
import { fitProbitLd50 } from "../../src/stats/xy/probit-ld50";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("group-sequential OBF final boundary is Lan-DeMets ~1.98, not incremental-alpha 2.01", () => {
  const res = computeGroupSequential({ fractions: [0.5, 1.0], alpha: 0.05, spending: "obf" });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.stages[0].zCrit - 2.7718) < 0.005);
  assert.ok(Math.abs(res.stages[1].zCrit - 1.98) < 0.01);
  assert.ok(res.stages[1].twoSidedP > res.stages[1].incrementalAlpha);
  const neg = computeGroupSequential({ fractions: [0.5, 1.0], interim: { fraction: 0.5, observedZ: -2.0 } });
  assert.ok(neg.ok && neg.conditionalPower && neg.conditionalPower.conditionalPower > 0.75);
});

check("LD D' keeps sign; SNP OR is Infinity on a zero off-diagonal; exact HWE cap errors", () => {
  const ld = computeLinkageDisequilibrium({ nAB: 10, nAb: 40, naB: 40, nab: 10 });
  assert.ok(!("error" in ld) && Math.abs(ld.dPrime - -0.6) < 1e-12);
  const assoc = testSnpAssociation({ cases: [10, 0, 0], controls: [0, 0, 10] });
  assert.ok(!("error" in assoc) && assoc.allelicOr === Infinity);
  assert.ok("error" in testHardyWeinberg({ nAA: 2_000_000, nAB: 1, nBB: 2_000_000 }));
});

check("kappa single-category is undefined, not kappa=1", () => {
  assert.equal(computeWeightedKappa({ matrix: [[10, 0], [0, 0]] }).ok, false);
});

check("FDR zero log2FC is never called up at fcCutoff=0", () => {
  const res = computeFdrSuite({ rows: [{ feature: "A", log2Fc: 0, pValue: 0.001 }, { feature: "B", log2Fc: 2, pValue: 0.9 }], fcCutoff: 0 });
  assert.ok(res.ok && res.upCount === 0 && res.results[0].call === "ns");
});

check("scale-free thresholds: tiny Deming/autocorrelation series are not degenerate", () => {
  const dem = computeDemingRegression({ pairs: [1, 2, 3, 4].map((i) => ({ x: i * 1e-9, y: 2 * i * 1e-9 })) });
  assert.ok(dem.ok && Math.abs(dem.slope - 2) < 1e-9);
  const ac = computeAutocorrelation({ series: [1, 2, 3, 2, 1, 2, 3, 2].map((v) => v * 1e-9), alpha: 0.01 });
  assert.ok(ac.ok && ac.tableData.columns[3] === "99% Band");
});

check("rule-of-three follows alpha", () => {
  const res = computeProportionCis({ successes: 0, trials: 100, alpha: 0.01 });
  assert.ok(res.ok && res.ruleOfThreeUpper !== null);
  assert.ok(Math.abs(res.ruleOfThreeUpper - -Math.log(0.01) / 100) < 1e-12);
  assert.ok(String(res.tableData.rows.at(-1)?.[0]).includes("99%"));
});

check("WLS constant Y does not fabricate R2=1; BP works at tiny scale", () => {
  const flat = computeWlsRegression({ pairs: [1, 2, 3, 4].map((x) => ({ x, y: 7 })), weighting: "ols" });
  assert.ok(flat.ok && flat.r2Weighted === 0);
  const tiny = computeWlsRegression({
    pairs: [1, 2, 3, 4, 5, 6, 7, 8].map((x, i) => ({ x, y: 1e-16 * (x + (i % 2 === 0 ? 0.05 : -0.05) * x) })),
    weighting: "ols",
  });
  assert.ok(tiny.ok && tiny.bpStat > 0);
});

check("RMST diff CI stays within [-tau, tau]", () => {
  const res = computeRmstComparison({
    armA: [{ time: 1, event: 1 }, { time: 2, event: 1 }, { time: 10, event: 0 }],
    armB: [{ time: 10, event: 0 }, { time: 10, event: 0 }, { time: 10, event: 0 }],
    tau: 10,
  });
  assert.ok(res.ok && res.diffCi[1] <= 10 && res.diffCi[0] >= -10);
});

check("probit Abbott quantiles are labelled Abbott-corrected", () => {
  const res = fitProbitLd50(
    [{ dose: 10, dead: 3, total: 20 }, { dose: 100, dead: 12, total: 20 }, { dose: 1000, dead: 19, total: 20 }],
    { controlMortality: 0.1 },
  );
  assert.ok(!("error" in res) && String(res.table.rows[1][0]).includes("Abbott-corrected"));
});

console.log(`sweep180-stats-b: ${passed} passed`);
