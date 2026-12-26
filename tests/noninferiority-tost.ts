import assert from "node:assert/strict";
import { runNonInferiorityTost } from "../src/stats/column/noninferiority-tost";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("two-sample Welch TOST passes equivalent data and fails shifted data", () => {
  const eq = runNonInferiorityTost({
    design: "two-sample-welch",
    mode: "equivalence",
    testValues: [10.1, 9.8, 10.2, 9.9, 10.0, 10.1],
    referenceValues: [10.0, 10.2, 9.9, 10.1, 9.8, 10.0],
    marginLow: -1.0,
    marginHigh: 1.0,
    alpha: 0.05,
  });
  assert.ok(!("error" in eq), "expected valid equivalence result");
  assert.equal(eq.passed, true);
  assert.ok(eq.pTost < 0.001, `expected tiny p_TOST, got ${eq.pTost}`);
  assert.ok(eq.ciLow > -1.0 && eq.ciHigh < 1.0);

  const nonEq = runNonInferiorityTost({
    design: "two-sample-welch",
    mode: "equivalence",
    testValues: [11.5, 11.4, 11.6, 11.3, 11.5, 11.7],
    referenceValues: [10.0, 10.1, 9.9, 10.0, 10.2, 9.8],
    marginLow: -1.0,
    marginHigh: 1.0,
  });
  assert.ok(!("error" in nonEq));
  assert.equal(nonEq.passed, false);
});

check("one-sided non-inferiority handles higher-is-better and lower-is-better", () => {
  const hi = runNonInferiorityTost({
    design: "paired",
    mode: "noninferiority",
    direction: "higher-is-better",
    testValues: [9.8, 9.9, 10.0, 9.7, 9.8],
    referenceValues: [10.0, 10.0, 10.1, 9.9, 10.0],
    marginLow: -0.5,
    marginHigh: 0.5,
  });
  assert.ok(!("error" in hi));
  assert.equal(hi.passed, true);
  assert.ok(hi.pLower !== null && hi.pLower < 0.01);
  assert.equal(hi.pUpper, null);

  const lo = runNonInferiorityTost({
    design: "one-sample",
    mode: "noninferiority",
    direction: "lower-is-better",
    testValues: [5.2, 5.1, 5.3, 5.0, 5.2],
    nullValue: 5.0,
    marginLow: -0.5,
    marginHigh: 0.5,
  });
  assert.ok(!("error" in lo));
  assert.equal(lo.passed, true);
  assert.ok(lo.pUpper !== null && lo.pUpper < 0.01);
});

check("refuses inverted margins, mismatched paired lengths, and <2 observations", () => {
  assert.ok(
    "error" in
      runNonInferiorityTost({
        design: "one-sample",
        mode: "equivalence",
        testValues: [1, 2, 3],
        marginLow: 2,
        marginHigh: -2,
      }),
  );
  assert.ok(
    "error" in
      runNonInferiorityTost({
        design: "paired",
        mode: "equivalence",
        testValues: [1, 2, 3],
        referenceValues: [1, 2],
        marginLow: -1,
        marginHigh: 1,
      }),
  );
  assert.ok(
    "error" in
      runNonInferiorityTost({
        design: "one-sample",
        mode: "equivalence",
        testValues: [1],
        marginLow: -1,
        marginHigh: 1,
      }),
  );
});

console.log(`\n${passed}/3 checks passed.`);
