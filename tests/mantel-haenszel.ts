import assert from "node:assert/strict";
import { runMantelHaenszel } from "../src/stats/contingency/mantel-haenszel";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  
check("sweep179 D8: non-informative stratum excluded from Woolf; integer counts; infinite OR", () => {
  const res = runMantelHaenszel([
    { name: "S1", a: 20, b: 10, c: 10, d: 20 },
    { name: "S2", a: 40, b: 20, c: 10, d: 20 },
    { name: "Empty row", a: 0, b: 0, c: 5, d: 5 },
  ]);
  assert.ok(!("error" in res));
  assert.equal(res.woolfStrata, 2);
  assert.equal(res.woolfDf, 1);
  assert.ok(res.woolfChi2 < 1e-12);

  assert.ok(
    "error" in runMantelHaenszel([
      { name: "A", a: 1.5, b: 5, c: 5, d: 5 },
      { name: "B", a: 5, b: 5, c: 5, d: 5 },
    ]),
  );

  const inf = runMantelHaenszel([
    { name: "A", a: 5, b: 0, c: 3, d: 5 },
    { name: "B", a: 5, b: 5, c: 5, d: 5 },
  ]);
  assert.ok(!("error" in inf));
  assert.equal(inf.strata[0]!.or, Infinity);
  assert.ok(inf.table.rows[0]!.includes("∞"));

  const noName = runMantelHaenszel([
    { name: undefined as unknown as string, a: 5, b: 5, c: 5, d: 5 },
    { name: "B", a: 5, b: 5, c: 5, d: 5 },
  ]);
  assert.ok(!("error" in noName));
});

console.log(`ok   ${name}`);
  passed++;
}

check("3 homogeneous OR=4.0 strata yield exact MH OR = 4.0 and Woolf chi2 = 0", () => {
  const res = runMantelHaenszel([
    { name: "Site 1", a: 20, b: 10, c: 10, d: 20 },
    { name: "Site 2", a: 40, b: 20, c: 10, d: 20 },
    { name: "Site 3", a: 16, b: 8, c: 12, d: 24 },
  ]);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.orMh - 4.0) < 1e-12);
  assert.ok(res.woolfChi2 < 1e-12);
  assert.equal(res.homogeneous, true);
  assert.ok(res.cmhP < 0.001);
  assert.ok(res.orCiLow < 4.0 && res.orCiHigh > 4.0);
});

check("Simpson's paradox confounding dataset flags large confounding %", () => {
  // Both strata favor treatment (OR > 1), while crude pooled OR < 1
  const res = runMantelHaenszel([
    { name: "Mild", a: 81, b: 6, c: 234, d: 36 }, // OR = 2.08
    { name: "Severe", a: 192, b: 71, c: 55, d: 25 }, // OR = 1.23
  ]);
  assert.ok(!("error" in res));
  assert.ok(res.orMh > 1.2);
  assert.ok(res.crudeOr !== null && res.crudeOr < 1.0);
  assert.ok((res.confoundingPct ?? 0) > 30);
});

check("heterogeneous strata fail Woolf test and invalid inputs return error", () => {
  const het = runMantelHaenszel([
    { name: "S1", a: 40, b: 20, c: 20, d: 40 }, // OR = 4
    { name: "S2", a: 20, b: 40, c: 40, d: 20 }, // OR = 0.25
  ]);
  assert.ok(!("error" in het));
  assert.equal(het.homogeneous, false);
  assert.ok(het.woolfP < 0.001);

  assert.ok("error" in runMantelHaenszel([{ name: "Only", a: 5, b: 5, c: 5, d: 5 }]));
  assert.ok(
    "error" in
      runMantelHaenszel([
        { name: "A", a: -1, b: 5, c: 5, d: 5 },
        { name: "B", a: 5, b: 5, c: 5, d: 5 },
      ]),
  );
});

console.log(`mantel-haenszel: ${passed} passed`);
