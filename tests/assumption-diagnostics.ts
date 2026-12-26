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

console.log(`\n${passed}/3 checks passed.`);
