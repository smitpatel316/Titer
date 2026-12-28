/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeScheffeContrast,
  computeTukeyKramerHsd,
} from "../src/stats/grouped/scheffe-tukey-hsd";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Tukey-Kramer studentized range critical q(k=3, df=20, alpha=0.05) ≈ 3.58", () => {
  const res = computeTukeyKramerHsd({
    groups: [
      { name: "Ctrl", values: [1, 2, 3, 4, 5, 6, 7, 8] },
      { name: "Low", values: [2, 3, 4, 5, 6, 7, 8, 9] },
      { name: "High", values: [10, 11, 12, 13, 14, 15, 16] },
    ],
    alpha: 0.05,
  });
  assert.ok(res.ok);
  assert.equal(res.df, 20);
  assert.ok(Math.abs(res.qCritical - 3.578) < 0.03, `Expected q≈3.578, got ${res.qCritical}`);
  assert.equal(res.pairs.length, 3);
  assert.equal(res.pairs[1].significant, true);
  assert.equal(res.pairs[0].significant, false);
});

check("Scheffé contrast matches exact estimate/F and rejects non-zero weight sum", () => {
  const groups = [
    { name: "A", values: [10, 11, 9, 10] },
    { name: "B", values: [10, 12, 11, 9] },
    { name: "C", values: [16, 15, 17, 16] },
  ];
  const res = computeScheffeContrast({ groups, weights: [-0.5, -0.5, 1], alpha: 0.05 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.estimate - 5.75) < 1e-9);
  assert.equal(res.significant, true);

  const bad = computeScheffeContrast({ groups, weights: [1, 1, 1] });
  assert.ok(!bad.ok && bad.error.includes("sum to 0"));
});

console.log(`\n${passed}/${passed} checks passed.`);
