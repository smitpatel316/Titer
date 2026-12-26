import assert from "node:assert/strict";
import { runKruskalDunn } from "../src/stats/column/kruskal-dunn-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Kruskal-Wallis detects separated groups and Dunn flags outer pair", () => {
  const res = runKruskalDunn(
    [
      { name: "Control", values: [1, 2, 3, 2, 4] },
      { name: "Low", values: [6, 7, 8, 9, 7] },
      { name: "High", values: [15, 16, 18, 17, 19] },
    ],
    { adjustment: "holm" },
  );
  assert.ok(!("error" in res));
  assert.ok(res.hStat > 12, `expected H > 12, got ${res.hStat}`);
  assert.ok(res.pValue < 0.005);
  assert.ok(res.epsilonSquared > 0.8);
  assert.equal(res.pairwise.length, 3);
  const ctrlHigh = res.pairwise.find((p) => p.groupA === "Control" && p.groupB === "High")!;
  assert.equal(ctrlHigh.significant, true);
  assert.equal(res.table.columns.length, 6);
});

check("handles all-tied values cleanly and refuses <3 groups or <2 observations", () => {
  const tied = runKruskalDunn([
    { name: "A", values: [5, 5, 5] },
    { name: "B", values: [5, 5, 5] },
    { name: "C", values: [5, 5, 5] },
  ]);
  assert.ok(!("error" in tied));
  assert.equal(tied.hStat, 0);
  assert.equal(tied.pValue, 1);

  assert.ok(
    "error" in
      runKruskalDunn([
        { name: "A", values: [1, 2] },
        { name: "B", values: [3, 4] },
      ]),
  );
  assert.ok(
    "error" in
      runKruskalDunn([
        { name: "A", values: [1] },
        { name: "B", values: [2, 3] },
        { name: "C", values: [4, 5] },
      ]),
  );
});

console.log(`\n${passed}/2 checks passed.`);
