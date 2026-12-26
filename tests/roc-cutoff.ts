import assert from "node:assert/strict";
import { analyzeRocCutoffs, comparePairedRocCurves } from "../src/stats/column/roc-cutoff";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("perfect separation gives AUC=1, Youden=1, and PPV/NPV=1", () => {
  const pairs = [
    { label: "1", score: 9 },
    { label: "1", score: 8 },
    { label: "1", score: 7 },
    { label: "0", score: 3 },
    { label: "0", score: 2 },
    { label: "0", score: 1 },
  ];
  const res = analyzeRocCutoffs(pairs, "1", { criterion: "youden", prevalence: 0.25 });
  assert.ok(!("error" in res));
  assert.equal(res.auc, 1);
  assert.equal(res.selected.youden, 1);
  assert.equal(res.selected.sensitivity, 1);
  assert.equal(res.selected.specificity, 1);
  assert.equal(res.selected.ppv, 1);
  assert.equal(res.selected.npv, 1);
});

check("target-sensitivity criterion enforces threshold floor and paired DeLong detects difference", () => {
  const labels = ["1", "1", "1", "1", "1", "1", "0", "0", "0", "0", "0", "0"];
  const a = [9.5, 8.9, 8.2, 7.6, 7.1, 6.4, 4.1, 3.6, 3.0, 2.5, 2.0, 1.4];
  const b = [4.0, 5.1, 4.5, 3.8, 5.2, 4.9, 5.8, 4.7, 5.3, 4.2, 5.0, 4.8];
  const pairs = labels.map((label, i) => ({ label, score: a[i]! }));
  const res = analyzeRocCutoffs(pairs, "1", {
    criterion: "target-sensitivity",
    targetValue: 0.8,
  });
  assert.ok(!("error" in res));
  assert.ok(res.selected.sensitivity >= 0.8);

  const cmp = comparePairedRocCurves(labels, a, b, "1");
  assert.ok(!("error" in cmp));
  assert.equal(cmp.aucA, 1);
  assert.ok(cmp.aucB < 0.65);
  assert.ok(cmp.deltaAuc > 0.35);
  assert.equal(cmp.significant, true);
  assert.ok(cmp.pValue < 0.01);
});

check("refuses single-class data, invalid prevalence, and mismatched DeLong lengths", () => {
  assert.ok("error" in analyzeRocCutoffs([{ label: "1", score: 2 }], "1"));
  assert.ok(
    "error" in
      analyzeRocCutoffs(
        [
          { label: "1", score: 2 },
          { label: "0", score: 1 },
        ],
        "1",
        { prevalence: 1.2 },
      ),
  );
  assert.ok("error" in comparePairedRocCurves(["1", "0"], [1], [1, 2], "1"));
});

check("sweep176 A9: perfect vs perfectly-reversed DeLong z is +Infinity, p = 0", () => {
  const labels = ["1", "1", "1", "0", "0", "0"];
  const cmp = comparePairedRocCurves(labels, [9, 8, 7, 3, 2, 1], [1, 2, 3, 7, 8, 9], "1");
  assert.ok(!("error" in cmp));
  assert.equal(cmp.deltaAuc, 1);
  assert.equal(cmp.seDelta, 0);
  assert.equal(cmp.z, Infinity);
  assert.equal(cmp.pValue, 0);
});

check("sweep176 A14: stray truth label, out-of-range target refused; unmet target flagged", () => {
  const stray = [
    { label: "1", score: 9 },
    { label: "0", score: 2 },
    { label: "2", score: 5 },
  ];
  assert.ok("error" in analyzeRocCutoffs(stray, "1"));
  assert.ok(
    "error" in comparePairedRocCurves(["1", "1", "0", "2"], [9, 8, 2, 5], [9, 8, 2, 5], "1"),
  );
  const pairs = [
    { label: "1", score: 5 },
    { label: "1", score: 4 },
    { label: "0", score: 9 },
    { label: "0", score: 1 },
  ];
  assert.ok(
    "error" in analyzeRocCutoffs(pairs, "1", { criterion: "target-sensitivity", targetValue: 1.5 }),
  );
  const unmet = analyzeRocCutoffs(pairs, "1", {
    criterion: "target-specificity",
    targetValue: 1,
  });
  assert.ok(!("error" in unmet));
  assert.equal(unmet.targetMet, false);
  const youden = analyzeRocCutoffs(pairs, "1", { criterion: "youden" });
  assert.ok(!("error" in youden));
  assert.equal(youden.targetMet, null);
});

console.log(`\n${passed}/${passed} checks passed.`);
