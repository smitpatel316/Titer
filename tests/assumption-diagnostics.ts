import assert from "node:assert/strict";
import { runAssumptionDiagnostics } from "../src/stats/column/assumption-diagnostics";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("recommends parametric-pooled for well-behaved equal-variance groups", () => {
  const res = runAssumptionDiagnostics([
    { name: "A", values: [10.1, 9.8, 10.3, 10.0, 9.9, 10.2, 10.4, 9.7] },
    { name: "B", values: [12.2, 11.9, 12.1, 12.4, 12.0, 11.8, 12.3, 12.1] },
  ]);
  assert.ok(!("error" in res));
  assert.equal(res.recommendation, "parametric-pooled");
  assert.ok(res.groups[0]!.dagostinoP !== null);
  assert.ok(res.bartlett !== null);
  assert.ok(res.brownForsythe.pValue > 0.05);
});

check("flags unequal variance (Welch) and heavy skew (nonparametric)", () => {
  const welch = runAssumptionDiagnostics([
    { name: "LowVar", values: [10.0, 10.1, 9.9, 10.0, 10.05, 9.95, 10.02, 9.98] },
    { name: "HighVar", values: [1, 5, 9, 13, 17, 21, 25, 29] },
  ]);
  assert.ok(!("error" in welch));
  assert.equal(welch.recommendation, "parametric-welch");
  assert.ok(welch.brownForsythe.pValue < 0.05);

  const skewed = runAssumptionDiagnostics([
    { name: "Skew", values: [1, 1, 1, 1, 1, 1, 2, 2, 2, 50] },
    { name: "Ctrl", values: [2, 3, 4, 3, 2, 4, 3, 2, 3, 4] },
  ]);
  assert.ok(!("error" in skewed));
  assert.equal(skewed.recommendation, "nonparametric");
});

check("handles <8 observations gracefully and refuses invalid inputs", () => {
  const small = runAssumptionDiagnostics([
    { name: "A", values: [1, 2, 3, 4] },
    { name: "B", values: [2, 3, 4, 5] },
  ]);
  assert.ok(!("error" in small));
  assert.equal(small.groups[0]!.dagostinoK2, null);

  assert.ok("error" in runAssumptionDiagnostics([{ name: "OnlyOne", values: [1, 2, 3] }]));
  assert.ok(
    "error" in
      runAssumptionDiagnostics([
        { name: "A", values: [1, 2] },
        { name: "B", values: [2, 3, 4] },
      ]),
  );
});


check("sweep178 A3/A12: constant groups flagged, never pooled; default stats pinned", () => {
  const res = runAssumptionDiagnostics([
    { name: "A", values: [5, 5, 5, 5, 5, 5, 5, 5] },
    { name: "B", values: [7, 7, 7, 7, 7, 7, 7, 7] },
  ]);
  assert.ok(!("error" in res));
  assert.equal(res.groups[0]!.sd, 0);
  assert.equal(res.groups[0]!.normalPassed, false);
  assert.notEqual(res.recommendation, "parametric-pooled");
  assert.ok(res.summary.includes("constant"));

  const def = runAssumptionDiagnostics([
    { name: "A", values: [10.1, 9.8, 10.3, 10.0, 9.9, 10.2, 10.4, 9.7] },
    { name: "B", values: [12.2, 11.9, 12.1, 12.4, 12.0, 11.8, 12.3, 12.1] },
  ]);
  assert.ok(!("error" in def));
  // Hand/scipy-verified (lane A12): JB A=0.5110 p=0.7745, K2 A=0.6787.
  assert.ok(Math.abs(def.groups[0]!.jarqueBeraStat - 0.511) < 0.001);
  assert.ok(Math.abs(def.groups[0]!.jarqueBeraP - 0.7745) < 0.001);
  assert.ok(Math.abs((def.groups[0]!.dagostinoK2 ?? 0) - 0.6787) < 0.001);
  assert.ok(Math.abs(def.levene.statistic - 0.7) < 0.001);
  assert.ok(Math.abs((def.bartlett?.statistic ?? 0) - 0.2667) < 0.001);
});

check("sweep178 A4/A11: extreme magnitudes rescaled; F sentinel is Infinity", () => {
  const base = runAssumptionDiagnostics([
    { name: "A", values: [1, 2, 3, 4, 5, 6, 7, 20] },
    { name: "B", values: [2, 3, 4, 5, 6, 7, 8, 9] },
  ]);
  for (const f of [1e200, 1e-200]) {
    const scaled = runAssumptionDiagnostics([
      { name: "A", values: [1, 2, 3, 4, 5, 6, 7, 20].map((v) => v * f) },
      { name: "B", values: [2, 3, 4, 5, 6, 7, 8, 9].map((v) => v * f) },
    ]);
    assert.ok(!("error" in base) && !("error" in scaled));
    assert.ok(Number.isFinite(scaled.groups[0]!.skewness));
    assert.ok(Math.abs(scaled.groups[0]!.skewness - base.groups[0]!.skewness) < 1e-9);
    assert.ok(Math.abs(scaled.groups[0]!.jarqueBeraP - base.groups[0]!.jarqueBeraP) < 1e-9);
    assert.equal(scaled.recommendation, base.recommendation);
  }
  // |dev| constant within each group (1 vs 2): msWithin=0, ssBetween>0.
  const fInf = runAssumptionDiagnostics([
    { name: "A", values: [0, 2, 0, 2] },
    { name: "B", values: [0, 4, 0, 4] },
  ]);
  assert.ok(!("error" in fInf));
  assert.equal(fInf.levene.statistic, Infinity);
  assert.equal(fInf.levene.pValue, 0);
});

check("sweep178 A5: Anscombe-Glynn signed cbrt for platykurtic two-point data", () => {
  const twoPoint = [...Array(50).fill(0), ...Array(50).fill(1)];
  const res = runAssumptionDiagnostics([
    { name: "TP", values: twoPoint },
    { name: "Ctrl", values: [2, 3, 4, 3, 2, 4, 3, 2, 3, 4] },
  ]);
  assert.ok(!("error" in res));
  // Hand-computed signed-cbrt K2 ~= 801.5 (clamped version gave 36).
  assert.ok(Math.abs((res.groups[0]!.dagostinoK2 ?? 0) - 801.5) < 2);
  assert.ok((res.groups[0]!.dagostinoP ?? 1) < 1e-100);
  assert.equal(res.groups[0]!.normalPassed, false);
});

console.log(`\n${passed}/6 checks passed.`);
