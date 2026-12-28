/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeDunnettManyToOne,
  parseDunnettGroupsText,
} from "../src/stats/grouped/dunnett-many-to-one";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("balanced k=3 treatments, df=20 two-sided critical value matches published ~2.54", () => {
  // 4 groups x 6 obs = 24, df = 20
  const res = computeDunnettManyToOne({
    groups: [
      { name: "Ctrl", values: [1, 2, 3, 4, 5, 6] },
      { name: "T1", values: [2, 3, 4, 5, 6, 7] },
      { name: "T2", values: [10, 11, 12, 13, 14, 15] },
      { name: "T3", values: [1, 2, 3, 4, 5, 6] },
    ],
    controlIndex: 0,
    alpha: 0.05,
    alternative: "two-sided",
  });
  assert.ok(res.ok);
  assert.equal(res.df, 20);
  // Published Dunnett two-sided d(k=3, df=20, alpha=0.05) = 2.54
  assert.ok(
    Math.abs(res.criticalValue - 2.54) < 0.02,
    `Expected d≈2.54, got ${res.criticalValue}`,
  );
  assert.equal(res.comparisons[1].significant, true);
  assert.equal(res.comparisons[2].significant, false);
});

check("one-sided greater/less and input validation guards", () => {
  const parsed = parseDunnettGroupsText(
    "Control: 10.1, 9.8, 10.5, 10.0, 9.6\nHigh: 14.2, 14.5, 13.9, 14.4, 14.0",
  );
  assert.ok(parsed.ok);
  const gt = computeDunnettManyToOne({ groups: parsed.groups, alternative: "greater" });
  assert.ok(gt.ok && gt.comparisons[0].significant && !Number.isFinite(gt.comparisons[0].ciHigh));

  const badAlt = computeDunnettManyToOne({
    groups: parsed.groups,
    alternative: "sideways" as "two-sided",
  });
  assert.ok(!badAlt.ok && badAlt.error.includes("alternative"));

  const nanParse = parseDunnettGroupsText("NaN,1,2\nCtrl:1,2,3");
  assert.ok(!nanParse.ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
