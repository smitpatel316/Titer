import assert from "node:assert/strict";
import { runJzsBayesTTest } from "../src/stats/column/bayes-t-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("JZS Bayes factor strongly favors H1 on separated two-sample groups", () => {
  const res = runJzsBayesTTest({
    design: "two-sample",
    groupA: [10.2, 11.1, 10.8, 12.0, 11.5, 10.9, 11.8, 11.2],
    groupB: [8.1, 8.9, 8.4, 9.2, 8.7, 8.5, 9.0, 8.6],
  });
  assert.ok(!("error" in res));
  assert.ok(res.bf10 > 100, `expected BF10 > 100, got ${res.bf10}`);
  assert.equal(res.grade, "Extreme H1");
  assert.ok(Math.abs(res.bf10 * res.bf01 - 1) < 1e-6);
  assert.ok(res.posteriorH1 > 0.99);
});

check("favors H0 when sample mean matches null exactly and supports paired/one-sample", () => {
  const h0 = runJzsBayesTTest({
    design: "one-sample",
    groupA: [9, 10, 11, 9, 10, 11, 9, 10, 11, 10],
    nullMean: 10,
  });
  assert.ok(!("error" in h0));
  assert.ok(h0.bf10 < 0.4, `expected BF10 < 0.4 for exact null, got ${h0.bf10}`);
  assert.ok(h0.bf01 > 2.5);

  const paired = runJzsBayesTTest({
    design: "paired",
    groupA: [12, 14, 15, 13, 16],
    groupB: [10, 11, 12, 10, 13],
  });
  assert.ok(!("error" in paired));
  assert.ok(paired.bf10 > 10);

  assert.ok("error" in runJzsBayesTTest({ design: "one-sample", groupA: [5, 5, 5] }));
  assert.ok("error" in runJzsBayesTTest({ design: "paired", groupA: [1, 2], groupB: [1] }));
});

console.log(`\n${passed}/2 checks passed.`);
