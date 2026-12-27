import assert from "node:assert/strict";
import { runWelchAnovaSuite } from "../src/stats/column/welch-anova-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("computes Ordinary and Welch ANOVA with effect sizes and post-hoc table", () => {
  const res = runWelchAnovaSuite(
    [
      { name: "Control", values: [10.1, 9.8, 10.2, 10.0, 9.9] },
      { name: "Low", values: [12.5, 13.8, 11.2, 14.0, 12.1] },
      { name: "High", values: [18.0, 21.5, 16.2, 23.1, 19.4] },
    ],
    { adjustment: "holm" },
  );
  assert.ok(!("error" in res));
  assert.ok(res.ordinary.fStat > 20);
  assert.ok(res.ordinary.pValue < 0.0005);
  assert.ok(res.ordinary.etaSquared > 0.8);
  assert.ok(res.welch !== null && res.welch.fStat > 20 && res.welch.pValue < 0.001);
  assert.equal(res.pairwise.length, 3);
  assert.equal(res.table.columns.length, 9); // + labelled unadjusted CI column (sweep 179 B11)
});

check("returns null Welch when a group has zero variance and refuses <3 groups", () => {
  const zeroVar = runWelchAnovaSuite([
    { name: "A", values: [5, 5, 5] },
    { name: "B", values: [6, 7, 8] },
    { name: "C", values: [10, 11, 12] },
  ]);
  assert.ok(!("error" in zeroVar));
  assert.equal(zeroVar.welch, null);
  assert.ok(zeroVar.ordinary.pValue < 0.01);

  assert.ok(
    "error" in
      runWelchAnovaSuite([
        { name: "A", values: [1, 2] },
        { name: "B", values: [3, 4] },
      ]),
  );
});

console.log(`\n${passed}/2 checks passed.`);
