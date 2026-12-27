// Sweep 181 Lane C pins (UNRUN by the sweep lane; coordinator gates).
import assert from "node:assert/strict";
import { analyzeDoeFactorial } from "../../src/stats/grouped/doe-factorial-suite";
import { runTwoWayAnovaSuite } from "../../src/stats/grouped/two-way-anova-suite";
import { analyzePermanova } from "../../src/stats/multiple/permanova-distance-suite";
import { fitPathAnalysis } from "../../src/stats/multiple/path-analysis-sem";
import { computeHarrellCIndex } from "../../src/stats/survival/harrell-c-index";
import { computeRmstComparison } from "../../src/stats/survival/rmst-suite";
import { fitWeibullReliability } from "../../src/stats/survival/weibull-aft-reliability";
import { fitCoxSchoenfeldTest, type CoxPhRow } from "../../src/stats/survival/cox-ph-schoenfeld-test";
import { simulatePkDosing } from "../../src/stats/xy/pk-dosing-sim";
import { fitTobitLeftCensored } from "../../src/stats/xy/tobit-censored-regression";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("DOE Lenth PSE=0: nonzero effect exceeds ME=0, zero effects do not", () => {
  const res = analyzeDoeFactorial({
    runs: [
      { levels: [-1, -1], response: 15 },
      { levels: [1, -1], response: 25 },
      { levels: [-1, 1], response: 15 },
      { levels: [1, 1], response: 25 },
    ],
  });
  assert.ok(res.ok);
  assert.equal(res.lenthPse, 0);
  const a = res.terms.find((t) => t.term === "A");
  const b = res.terms.find((t) => t.term === "B");
  assert.equal(a?.effect, 10);
  assert.equal(a?.significant, true);
  assert.equal(b?.significant, false);
});

check("PERMANOVA is scale-invariant at 1e-9 data scale", () => {
  const res = analyzePermanova({
    samples: [
      { group: "A", values: [1e-9] },
      { group: "A", values: [2e-9] },
      { group: "B", values: [10e-9] },
      { group: "B", values: [11e-9] },
    ],
    metric: "euclidean",
    nPerm: 99,
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.pseudoF - 162) < 1e-6, `F=${res.pseudoF}`);
  assert.ok(Math.abs(res.r2 - 81 / 82) < 1e-9, `R2=${res.r2}`);
  assert.ok(res.pValue < 0.5, `p=${res.pValue}`);
});

check("Harrell C: perfect/reversed concordance p=0, tied risk p=1", () => {
  const perf = [5, 4, 3, 2, 1].map((risk, i) => ({ time: i + 1, event: 1 as const, risk }));
  const rp = computeHarrellCIndex(perf);
  assert.ok(rp.ok);
  assert.equal(rp.cIndex, 1);
  assert.equal(rp.pValue, 0);
  const rr = computeHarrellCIndex(perf.map((r) => ({ ...r, risk: -r.risk })));
  assert.ok(rr.ok);
  assert.equal(rr.cIndex, 0);
  assert.equal(rr.pValue, 0);
  const rt = computeHarrellCIndex(perf.map((r) => ({ ...r, risk: 1 })));
  assert.ok(rt.ok);
  assert.equal(rt.cIndex, 0.5);
  assert.equal(rt.pValue, 1);
});

check("RMST: deterministic arms with different RMST give p=0, identical give p=1", () => {
  const armA = Array.from({ length: 5 }, () => ({ time: 1, event: 1 as const }));
  const armB = Array.from({ length: 5 }, () => ({ time: 2, event: 1 as const }));
  const res = computeRmstComparison({ armA, armB, tau: 2 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.diff - 1) < 1e-12);
  assert.equal(res.seDiff, 0);
  assert.equal(res.pValue, 0);
  const same = computeRmstComparison({ armA, armB: armA, tau: 1 });
  assert.ok(same.ok);
  assert.equal(same.pValue, 1);
});

check("Weibull AFT brackets shape k~1000 for tight event times", () => {
  const rows = [998, 999, 999.5, 1000, 1000.5, 1001, 1002].map((time) => ({
    time,
    event: 1 as const,
  }));
  const res = fitWeibullReliability(rows);
  assert.ok(res.ok);
  assert.ok(res.shapeK > 50, `k=${res.shapeK}`);
});

check("Cox beta is covariate-scale equivariant (x vs x*1e-7)", () => {
  const base: CoxPhRow[] = [
    { time: 2, event: 1, x: 1 }, { time: 4, event: 1, x: 1 },
    { time: 5, event: 1, x: 0 }, { time: 6, event: 1, x: 1 },
    { time: 8, event: 1, x: 1 }, { time: 10, event: 0, x: 1 },
    { time: 12, event: 1, x: 0 }, { time: 15, event: 1, x: 0 },
    { time: 18, event: 1, x: 1 }, { time: 22, event: 1, x: 0 },
    { time: 26, event: 0, x: 0 }, { time: 30, event: 1, x: 0 },
  ];
  const r1 = fitCoxSchoenfeldTest(base);
  const r2 = fitCoxSchoenfeldTest(base.map((r) => ({ ...r, x: r.x * 1e-7 })));
  assert.ok(r1.ok && r2.ok);
  assert.ok(Math.abs(r2.beta * 1e-7 - r1.beta) < 1e-6 * Math.max(1, Math.abs(r1.beta)),
    `beta ${r1.beta} vs scaled ${r2.beta * 1e-7}`);
  assert.ok(Math.abs(r2.pPhTest - r1.pPhTest) < 1e-9);
});

check("PK oral ka/ke both ~1e-7 uses exact formula, not ka=ke limit", () => {
  const res = simulatePkDosing({
    route: "oral",
    doseMg: 100,
    bioavailability: 1,
    vdL: 10,
    clLPerHr: 2e-6, // ke = 2e-7
    kaPerHr: 1e-7,
    tauHr: 1e9, // ke*tau=200: no accumulation, CssMax = single-dose Cmax
    nDoses: 1,
  });
  assert.ok(!("error" in res));
  if (!("error" in res)) {
    // Exact single-dose Cmax = 2.5 at t = ln2/1e-7; limit formula gives 3.68.
    assert.ok(res.cssMaxMgL > 2.2 && res.cssMaxMgL < 2.9, `cssMax=${res.cssMaxMgL}`);
    assert.ok(res.tmaxSsHr > 5e6, `tmax=${res.tmaxSsHr}`);
  }
});

check("Tobit EM works at y ~ 1e-9 scale (no absolute sigma floor)", () => {
  const xs = Array.from({ length: 20 }, (_, i) => i);
  const noise = [0.1, -0.2, 0.05, 0.15, -0.1, 0.2, -0.05, 0, 0.1, -0.15,
    0.05, -0.1, 0.2, -0.2, 0.1, 0, -0.05, 0.15, -0.1, 0.05];
  const ys = xs.map((x, i) => Math.max(0, (-1 + 0.3 * x + noise[i]) * 1e-9));
  const res = fitTobitLeftCensored(xs, ys, 0);
  assert.ok(res.ok);
  assert.ok(res.slope > 0.1e-9 && res.slope < 0.6e-9, `slope=${res.slope}`);
  assert.ok(res.sigma < 2e-9, `sigma=${res.sigma}`);
});

check("Two-way ANOVA cell keys do not collide on separator-like labels", () => {
  const res = runTwoWayAnovaSuite([
    { factorA: "x^@y", factorB: "z", values: [1, 2] },
    { factorA: "x^@y", factorB: "y^@z", values: [3, 4] },
    { factorA: "x", factorB: "z", values: [5, 6] },
    { factorA: "x", factorB: "y^@z", values: [7, 8] },
  ]);
  assert.ok(!("error" in res), JSON.stringify(res));
});

check("Path SRMR averages over p(p+1)/2 = 10 elements", () => {
  // Orthogonal Walsh patterns a,b,c,d (n=16): X=a, M1=b, M2=0.8a+0.6c, Y=d.
  // Only residual: corr(X,M2)=0.8 vs serial-implied 0 => SRMR=sqrt(0.64/10).
  const a = [1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1, -1];
  const b = [1, 1, 1, 1, -1, -1, -1, -1, 1, 1, 1, 1, -1, -1, -1, -1];
  const c = [1, 1, -1, -1, 1, 1, -1, -1, 1, 1, -1, -1, 1, 1, -1, -1];
  const d = [1, -1, 1, -1, 1, -1, 1, -1, 1, -1, 1, -1, 1, -1, 1, -1];
  const matrix = a.map((_, i) => [a[i], b[i], 0.8 * a[i] + 0.6 * c[i], d[i]]);
  const res = fitPathAnalysis(matrix, "serial");
  assert.ok(res.ok);
  assert.ok(Math.abs(res.srmr - Math.sqrt(0.64 / 10)) < 1e-9, `srmr=${res.srmr}`);
});

console.log(`\n${passed} sweep181 lane-C pins passed`);
