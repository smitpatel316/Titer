/// <reference types="node" />
// Roadmap S2-17 unit tests: Grubbs, Tukey IQR, Modified Z-Score, and refusals.
import { ok, strictEqual } from "node:assert/strict";
import { detectOutliers } from "../src/stats/column/outlier-suite";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const DATA_WITH_OUTLIER = [10, 10.2, 9.8, 10.1, 9.9, 50];
const CLEAN_DATA = [10, 10.2, 9.8, 10.1, 9.9, 10.0];

check("Grubbs, Tukey IQR, and Modified Z all flag 50 and restore mean ≈ 10", () => {
  for (const method of ["grubbs", "tukey", "modified-z"] as const) {
    const res = detectOutliers(DATA_WITH_OUTLIER, { method });
    ok(!("error" in res));
    strictEqual(res.outlierCount, 1, `${method} should flag 1 outlier`);
    ok(res.points[5]!.isOutlier, `${method} should flag value 50`);
    ok(res.after !== null && Math.abs(res.after.mean - 10) < 0.05);
    if (method === "grubbs") {
      ok(res.grubbsPValue !== null && res.grubbsPValue < 0.01);
    }
  }
});

check("clean sample flags zero outliers and <3 values refuses loudly", () => {
  for (const method of ["grubbs", "tukey", "modified-z"] as const) {
    const res = detectOutliers(CLEAN_DATA, { method });
    ok(!("error" in res));
    strictEqual(res.outlierCount, 0);
  }
  ok("error" in detectOutliers([1, 2]));
});

console.log(`\n${checks}/${checks} checks passed.`);
