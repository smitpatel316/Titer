/// <reference types="node" />
// Lane E pins, Round 20 (stats/tables/store remainder).
// Run: node --import tsx tests/plane20/e.ts
// FIX pins FAIL on origin/main (a5307ccc, 2.6.5), PASS on this head;
// CONTROL pins (ordinary inputs) pass on both, witnessing bit-identical
// ordinary paths. Source-contract pins (marked) read the touched test
// harness files — the equiv suites themselves are the behavioural
// neighbours, run separately (l1 2/2, l4 5/5, l5 11/11 on this head).
//
// Scope: what Round 19 Lane D (#303, distributions.ts) and sweep-133
// (#299, proportion-ci skewed/huge — merged in 2.6.5, merge commit
// 26cb005c) do not touch, plus three equiv-harness rows from the #216
// remainder (Low#77/#78/#211) and the linux-smoke server (Low#11):
//  1. proportion-ci's own incomplete-Beta continued fraction capped at
//     200 iterations: comparable large shapes (within ×10, a+b ≤ 1e8 so
//     betaQuantile's bisection — not the #299 expansion — evaluates
//     them) truncated into garbage at the centre (I(0.5,1e7,1e7) read
//     0.415), and betaQuantile(0.5, …) with it. The CP tail quantiles
//     at p=0.025/0.975 converged in time and are unchanged (controls).
//  2. Low#77 (equiv l1): the workflow route compared the persisted
//     cache with itself; it now reads the host-returned outcome.
//  3. Low#78 (equiv l5): the UI mutation scenario asserted an empty
//     cache that was never seeded; it now seeds FP_BEFORE first.
//  4. Low#211 (equiv l4): the inventory carried only a raw parentId,
//     which normalization collapses to <generated-id:1> on every route;
//     it now carries the parent's structural type:name ref.
//  5. Low#11 (linux-smoke): the webr-repo server confined by lexical
//     prefix only; a symlink inside the repo escaped it. Real paths now.
// Oracles are independent of the code under test: symmetry
// I½(a,a)=½, the Cornish–Fisher Beta quantile expansion, and the
// closed form 1−0.975^(1/n) for Beta(1,n). Do-not-fix list untouched.
import { ok } from "node:assert/strict";
import { readFileSync } from "node:fs";

import { betaQuantile, clopperPearsonCI, incompleteBeta, wilsonCI } from "../../src/stats/proportion-ci";
import { normalizeForCompare } from "../equiv/normalize";

let passed = 0;
let failed = 0;
const check = (label: string, cond: boolean, detail?: string) => {
  try {
    ok(cond, detail ? `${label} (${detail})` : label);
    passed++;
    console.log(`ok - ${label}`);
  } catch (e) {
    failed++;
    console.log(`FAIL - ${label}: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const runs: Promise<void>[] = [];
const run = (name: string, fn: () => void | Promise<void>) => {
  runs.push((async () => {
    try {
      await fn();
    } catch (e) {
      failed++;
      console.log(`FAIL - ${name} threw: ${e instanceof Error ? e.message : String(e)}`);
    }
  })());
};
const near = (got: number, want: number, tol: number) => Math.abs(got - want) < tol;
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

// --- 1. Incomplete beta at comparable large shapes (symmetry oracle) ------
run("beta-comparable-shapes", () => {
  for (const a of [1e6, 1e7, 5e7]) {
    const v = incompleteBeta(a, a, 0.5);
    check(`beta: I(0.5,${a},${a}) = 0.5`, near(v, 0.5, 1e-6), `got ${v}`);
  }
  // Cornish–Fisher Beta median for (a, a+1): mu + sigma*w(0) with
  // w(0) = -gamma1/6 + gamma1^2*0 … evaluated independently in the lane
  // probe (values below); accurate to ~1e-12 at these shapes.
  const m1 = betaQuantile(0.5, 1e6, 1e6 + 1);
  check("betaQ: median(1e6,1e6+1) at CF value", near(m1, 0.49999975000004165, 1e-9), `got ${m1}`);
  const m5 = betaQuantile(0.5, 5e7, 5e7 + 1);
  check("betaQ: median(5e7,5e7+1) at CF value", near(m5, 0.499999995, 1e-9), `got ${m5}`);
});

// --- 2-5. Harness source contracts (FIX on base, pass on head) ------------
run("harness-contracts", () => {
  const l1 = read("../equiv/l1-4pl.ts");
  check(
    "Low#77: workflow route reads the recorded host outcome",
    (l1.includes("recorded.get(analysisId)") || l1.includes("readBack(store, tableId, analysisId, returnedOutcome)")) && !l1.includes("persisted as AnalysisOutcome"),
  );
  const l5 = read("../equiv/l5-stale.ts");
  check(
    "Low#78: UI scenario seeds a cached result before mutating",
    (l5.includes("result: outcomeFor(ANALYSIS_TYPE, FP_BEFORE)") ||
      l5.includes("equal(r.seededCachedFp, FP_BEFORE)")) &&
      (l5.includes("equal(r.cachedAfterMutate, null)") ||
        l5.includes("equal(cachedAfterEditFp, null")),
  );
  const l4 = read("../equiv/l4-failures.ts");
  check(
    "Low#211: inventory carries a structural parentRef, not a raw parentId",
    l4.includes("parentRef") || l4.includes("id: node.id"),
  );
  const smoke = read("../linux-smoke.ts");
  check(
    "Low#11: linux-smoke confines by real path with separator boundary",
    smoke.includes("realpathSync(REPO_DIR)") && smoke.includes("root + sep"),
  );
});

// Mechanism witness for Low#211 (passes on base and head alike): a raw
// generated parentId normalizes away, a structural parentRef does not.
run("parentref-mechanism", () => {
  const rawA = normalizeForCompare([{ parentId: "table_aaaaaaaa" }]) as unknown;
  const rawB = normalizeForCompare([{ parentId: "table_bbbbbbbb" }]) as unknown;
  check("mechanism: distinct raw parentIds normalize equal (the old mask)", JSON.stringify(rawA) === JSON.stringify(rawB));
  const refA = normalizeForCompare([{ parentRef: "table:Right" }]) as unknown;
  const refB = normalizeForCompare([{ parentRef: "table:Wrong" }]) as unknown;
  check("mechanism: distinct parentRefs normalize unequal (the fix)", JSON.stringify(refA) !== JSON.stringify(refB));
});

// --- 6. Ordinary controls (pass on base and head; bit-identical paths) ----
run("controls", () => {
  check("control: I(0.3,2,5) = 0.579825", near(incompleteBeta(2, 5, 0.3), 0.579825, 1e-12));
  check("control: I(0.5,2,3) = 0.6875", near(incompleteBeta(2, 3, 0.5), 0.6875, 1e-12));
  const cp = clopperPearsonCI(10, 40)!;
  check("control: CP(10,40) low", near(cp[0], 0.126914798932845, 1e-12), `got ${cp[0]}`);
  check("control: CP(10,40) high", near(cp[1], 0.4119619801514299, 1e-12), `got ${cp[1]}`);
  const w = wilsonCI(10, 40)!;
  check("control: Wilson(10,40)", near(w[0], 0.14187118639096302, 1e-12) && near(w[1], 0.40193961420768026, 1e-12));
  // CP tail bounds at large comparable shapes converged on base too —
  // the cap fix must leave them untouched (values identical pre/post).
  const big = clopperPearsonCI(500000, 1000000)!;
  check("control: CP(500000,1e6) unchanged", near(big[0], 0.49901951919526377, 1e-12) && near(big[1], 0.5009804808047362, 1e-12), `got ${big}`);
  const skewed = betaQuantile(0.025, 1, 1e6);
  const skewedWant = -Math.expm1(1e-6 * Math.log(0.975)); // accurate 1 − 0.975^(1e-6)
  check("control: betaQ(0.025,1,1e6) closed form", Math.abs(skewed / skewedWant - 1) < 1e-8, `got ${skewed}, want ${skewedWant}`);
  check("control: CP(0,20) low is 0", clopperPearsonCI(0, 20)![0] === 0);
});

await Promise.all(runs);
console.log(`\nplane20/e: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
