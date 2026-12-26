/// <reference types="node" />
// Roadmap S2-4c unit tests: FDA/EMA ABE TOST, NTI bounds, parallel design, refusals.
import { ok, strictEqual } from "node:assert/strict";
import { computeBioequivalence } from "../src/stats/xy/bioequivalence";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

check("identical test and reference yield exact 100.00% GMR and pass", () => {
  const res = computeBioequivalence({
    parameterName: "Cmax",
    testValues: [10, 20, 30, 40],
    referenceValues: [10, 20, 30, 40],
  });
  ok(!("error" in res));
  ok(Math.abs(res.gmrPct - 100) < 1e-10);
  ok(Math.abs(res.ci90LowPct - 100) < 1e-10);
  ok(Math.abs(res.ci90HighPct - 100) < 1e-10);
  strictEqual(res.bioequivalent, true);
  strictEqual(res.tostPValue, 0);
});

check("116% GMR passes FDA 80-125% but fails NTI 90-111.11%", () => {
  const base = {
    parameterName: "AUC0-inf",
    testValues: [115, 118, 116, 117, 116, 118],
    referenceValues: [100, 101, 100, 101, 100, 101],
    design: "paired-crossover" as const,
  };
  const fda = computeBioequivalence({ ...base, lowerBoundPct: 80, upperBoundPct: 125 });
  ok(!("error" in fda));
  strictEqual(fda.bioequivalent, true);
  ok(fda.withinSubjectCvPct !== null && fda.withinSubjectCvPct < 5);

  const nti = computeBioequivalence({ ...base, lowerBoundPct: 90, upperBoundPct: 111.11 });
  ok(!("error" in nti));
  strictEqual(nti.bioequivalent, false);
  ok(nti.tostPValue > 0.05);
});

check("parallel design runs with n1+n2-2 df and refuses non-positive values", () => {
  const par = computeBioequivalence({
    parameterName: "AUC",
    design: "parallel",
    testValues: [102, 105, 99, 101],
    referenceValues: [100, 98, 102],
  });
  ok(!("error" in par));
  strictEqual(par.df, 5);
  strictEqual(par.withinSubjectCvPct, null);
  strictEqual(par.bioequivalent, true);

  ok("error" in computeBioequivalence({
    parameterName: "AUC",
    testValues: [10, 0, 12],
    referenceValues: [10, 11, 12],
  }));
});

check("sweep176 A4: paired 2x2 crossover df = n - 2; summary CI level follows alpha", () => {
  const test = Array.from({ length: 12 }, (_, i) => 100 + i);
  const ref = Array.from({ length: 12 }, (_, i) => 99 + i);
  const res = computeBioequivalence({ parameterName: "AUC", testValues: test, referenceValues: ref });
  ok(!("error" in res));
  strictEqual(res.df, 10);
  const a10 = computeBioequivalence({
    parameterName: "AUC",
    testValues: test,
    referenceValues: ref,
    alpha: 0.1,
  });
  ok(!("error" in a10));
  ok(a10.summary.includes("80% CI"), a10.summary);
  ok("error" in computeBioequivalence({
    parameterName: "AUC",
    testValues: [100, 101],
    referenceValues: [99, 100],
  }));
});

console.log(`\n${checks}/${checks} checks passed.`);
