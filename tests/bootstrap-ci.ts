/// <reference types="node" />
// Roadmap S2-18 unit tests: seeded determinism, bootstrap CI, permutation test, refusals.
import { deepStrictEqual, ok } from "node:assert/strict";
import {
  computeBootstrapCi,
  runTwoGroupPermutationTest,
} from "../src/stats/column/bootstrap-ci";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

check("bootstrap CI is 100% seed-deterministic and brackets observed mean", () => {
  const vals = [10, 12, 11, 13, 12, 14];
  const r1 = computeBootstrapCi(vals, { statistic: "mean", resamples: 1000, seed: 123 });
  const r2 = computeBootstrapCi(vals, { statistic: "mean", resamples: 1000, seed: 123 });
  ok(!("error" in r1) && !("error" in r2));
  deepStrictEqual(r1, r2);
  ok(r1.ciLow <= r1.observed && r1.observed <= r1.ciHigh);
});

check("permutation test distinguishes separated groups and keeps identical groups non-significant", () => {
  const sep = runTwoGroupPermutationTest(
    [10, 12, 11, 13, 12, 14],
    [1, 2, 3, 2, 1, 3],
    { permutations: 1000, seed: 42 },
  );
  ok(!("error" in sep));
  ok(sep.pValue < 0.01 && sep.pValue > 0);

  const same = runTwoGroupPermutationTest(
    [10, 11, 12, 13],
    [10.1, 11.1, 11.9, 13.1],
    { permutations: 1000, seed: 42 },
  );
  ok(!("error" in same));
  ok(same.pValue > 0.2);
});

check("refuses geometric mean with <=0 and <3 values loudly", () => {
  ok("error" in computeBootstrapCi([0, 2, 4], { statistic: "geometric-mean" }));
  ok("error" in computeBootstrapCi([1, 2]));
});

console.log(`\n${checks}/${checks} checks passed.`);
