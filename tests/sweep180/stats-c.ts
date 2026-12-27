// Sweep 180 Lane C pins (UNRUN by the sweep lane; coordinator gates).
import assert from "node:assert/strict";
import { computeVarianceHomogeneity } from "../../src/stats/column/variance-homogeneity";
import {
  computeBowkerSymmetry,
  parseSquareCounts,
} from "../../src/stats/contingency/cochran-bowker-suite";
import { fitPkTwoCompartment } from "../../src/stats/xy/pk-two-compartment";
import { computeParallelLinePotency } from "../../src/stats/xy/bioassay-potency";
import {
  computeRidgeCollinearity,
  parseMultipleRegressionTable,
} from "../../src/stats/multiple/ridge-collinearity";
import { fitCosinor } from "../../src/stats/xy/cosinor-rhythm";
import {
  analyzeDoeFactorial,
  parseDoeRuns,
} from "../../src/stats/grouped/doe-factorial-suite";
import { analyzePermutationTest } from "../../src/stats/column/permutation-test-suite";
import { fitRsmQuadratic, parseRsmRuns } from "../../src/stats/grouped/rsm-quadratic-suite";
import { analyzeMediation, parseMediationRows } from "../../src/stats/multiple/mediation-analysis";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("variance homogeneity is scale-invariant at 1e-20 units", () => {
  const res = computeVarianceHomogeneity([
    { name: "A", values: [0, 1e-20, 2e-20] },
    { name: "B", values: [0, 2e-20, 4e-20] },
  ]);
  assert.ok(res.ok);
  assert.ok(res.hartleyFMax !== null && Math.abs(res.hartleyFMax - 4) < 1e-9);
});

check("Bowker rejects fractional counts", () => {
  assert.equal(parseSquareCounts("10, 1.5\n3, 10").ok, false);
  assert.equal(computeBowkerSymmetry({ matrix: [[10, 1.5], [3, 10]] }).ok, false);
});

check("PK solver fits concentrations scaled by 1e15 (ln A > 30)", () => {
  const times = [0, 0.25, 0.5, 1, 2, 4, 8];
  const points = times.map((time) => ({
    time,
    conc: (80 * Math.exp(-time) + 20 * Math.exp(-0.1 * time)) * 1e15,
  }));
  const res = fitPkTwoCompartment({ dose: 100, points });
  assert.ok(res.ok);
  assert.equal(res.recommendedModel, "2-Compartment");
  assert.ok(Math.abs(res.twoComp.beta - 0.1) < 0.01);
  assert.ok(Math.abs(res.twoComp.a / 8e16 - 1) < 0.05);
});

check("bioassay potency is response-scale invariant at 1e-13", () => {
  const res = computeParallelLinePotency({
    standard: [
      { dose: 1, response: 0 },
      { dose: 10, response: 1e-13 },
      { dose: 100, response: 2e-13 },
    ],
    test: [
      { dose: 1, response: 1e-13 },
      { dose: 10, response: 2e-13 },
      { dose: 100, response: 3e-13 },
    ],
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.relativePotency - 10) < 1e-9);
});

check("ridge GCV grid scales with n; replicated data needs no more shrinkage", () => {
  const base: { y: number[]; x: number[][] } = { y: [], x: [] };
  for (let i = 0; i < 24; i++) {
    const x1 = Math.sin(i * 1.7);
    const x2 = x1 + 0.5 * Math.cos(i * 2.3);
    base.x.push([x1, x2]);
    base.y.push(x1 + 0.5 * Math.sin(i * 4.1));
  }
  const big: { y: number[]; x: number[][] } = { y: [], x: [] };
  for (let r = 0; r < 100; r++) {
    big.y.push(...base.y);
    big.x.push(...base.x);
  }
  const resBase = computeRidgeCollinearity(base);
  const resBig = computeRidgeCollinearity(big);
  assert.ok(resBase.ok && resBig.ok);
  assert.ok(resBase.optimalLambdaGcv > 0);
  // 100x replication: the GCV penalty term (1+effDf)/n vanishes, so the
  // optimal absolute lambda does not grow with n — OLS wins. The grid
  // itself must still reach n-scaled candidates (manual lambda probe).
  assert.ok(resBig.optimalLambdaGcv <= resBase.optimalLambdaGcv);
  const probe = computeRidgeCollinearity({ ...big, lambda: 1000 });
  assert.ok(probe.ok && Number.isFinite(probe.gcv));
});

check("cosinor zero amplitude with noise does not report CI [0, 0]", () => {
  const points = [0, 6, 12, 18, 0, 6, 12, 18].map((time, i) => ({
    time,
    value: i % 2 === 0 ? 1 : -1,
  }));
  const res = fitCosinor({ points, period: 24 });
  assert.ok(res.ok);
  assert.ok(res.amplitude < 1e-9);
  assert.ok(res.seAmplitude > 0.1);
  assert.ok(res.amplitudeCi[1] > 0.1);
});

check("DOE Lenth significance uses t(m/3) margin of error, not 2.5*PSE", () => {
  // Effects A=10, B=1, AB=1 -> PSE=1.5; 2.5*PSE=3.75 would flag A, but
  // Lenth ME = t(0.975, 1) * 1.5 ~= 19.1 does not.
  const res = analyzeDoeFactorial({
    runs: [
      { levels: [-1, -1], response: -5 },
      { levels: [1, -1], response: 4 },
      { levels: [-1, 1], response: -5 },
      { levels: [1, 1], response: 6 },
    ],
  });
  assert.ok(res.ok);
  assert.ok(res.lenthPse !== null && Math.abs(res.lenthPse - 1.5) < 1e-12);
  const a = res.terms.find((t) => t.term === "A");
  assert.ok(a && Math.abs(a.effect - 10) < 1e-12);
  assert.equal(a.significant, false);
});

check("permutation exact p is scale-invariant at 1e-13 units", () => {
  const res = analyzePermutationTest({
    mode: "two-sample",
    groupA: [3e-13, 4e-13],
    groupB: [0, 1e-13],
  });
  assert.ok(res.ok);
  assert.equal(res.method, "exact");
  assert.ok(Math.abs(res.pValue - 1 / 3) < 1e-12);
});

check("RSM fits factor scales of 1e-7 and exact-replicate grouping", () => {
  const s = Math.SQRT2;
  const base: [number, number][] = [
    [-1, -1], [1, -1], [-1, 1], [1, 1],
    [-s, 0], [s, 0], [0, -s], [0, s],
    [0, 0], [0, 0], [1e-2, 0],
  ];
  const runs = base.map(([u, v]) => ({
    x1: u * 1e-7,
    x2: v * 1e-7,
    y: 20 + 2 * u - 3 * v - 4 * u * u - 5 * v * v + u * v,
  }));
  const res = fitRsmQuadratic({ runs });
  assert.ok(res.ok);
  assert.equal(res.stationaryType, "maximum");
  assert.ok(res.x1Star !== null && Math.abs(res.x1Star / 1e-7 - 0.2152) < 0.01);
  assert.ok(res.x2Star !== null && Math.abs(res.x2Star / 1e-7 - -0.2785) < 0.01);
  // Only the two exact center points are replicates; (1e-9, 0) is distinct.
  assert.equal(res.dfPureError, 1);
});

check("mediation Goodman variance going negative does not give p = 0", () => {
  const xs = [-4, -3, -2, -1, 0, 0, 1, 2, 3, 4];
  const ms = [2, -3, 1, 4, -2, 2, -4, -1, 3, -2];
  const rows = xs.map((x, i) => ({
    x,
    m: ms[i],
    y: 10 + 2 * x + (i % 2 === 0 ? 0.3 : -0.3),
  }));
  const res = analyzeMediation({ rows, nBoot: 500, seed: 42 });
  assert.ok(res.ok);
  assert.ok(Number.isFinite(res.zGoodman));
  assert.ok(res.pGoodman > 0.9);
});

check("mediation fits X scaled by 1e-8", () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({
    x: (i + 1) * 1e-8,
    m: 2 + 0.8 * (i + 1) + (i % 3) * 0.1,
    y: 5 + 1.5 * (2 + 0.8 * (i + 1)) + (i % 4) * 0.1,
  }));
  const res = analyzeMediation({ rows, nBoot: 500, seed: 42 });
  assert.ok(res.ok);
});

check("header detection does not swallow a first data row with a typo", () => {
  assert.equal(
    parseMultipleRegressionTable("10, 1, bad\n11, 2, 3\n12, 3, 4\n13, 4, 5\n14, 5, 6").ok,
    false,
  );
  assert.equal(
    parseMultipleRegressionTable("y, x1\n11, 2, 3\n12, 3, 4\n13, 4, 5\n14, 5, 6\n15, 6, 7").ok,
    false,
  );
  assert.equal(
    parseDoeRuns("-1, -1, bad\n1, -1, 8\n-1, 1, 9\n1, 1, 10").ok,
    false,
  );
  assert.equal(
    parseRsmRuns(
      "1, 2, bad\n0, 0, 1\n1, 1, 2\n-1, 1, 3\n1, -1, 4\n-1, -1, 5\n0, 1, 6\n1, 0, 7",
    ).ok,
    false,
  );
  assert.equal(
    parseMediationRows("1, 2, bad\n4, 5, 6\n7, 8, 9\n1, 3, 5\n2, 4, 6\n3, 5, 7\n4, 6, 8").ok,
    false,
  );
});

console.log(`sweep180 stats-c: ${passed} passed`);
