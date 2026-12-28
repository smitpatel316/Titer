/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBayesianFagan, parseFaganTestsText } from "../src/stats/column/bayesian-diagnostic-fagan";

let passed = 0;
const check = (n: string, fn: () => void) => { fn(); console.log(`ok   ${n}`); passed++; };

check("sequential Bayesian LR chain matches exact odds multiplication", () => {
  const parsed = parseFaganTestsText("Name,Se,Sp,Result\nScreen,0.9,0.85,positive\nConfirm,0.88,0.96,positive");
  assert.ok(parsed.ok);
  const res = computeBayesianFagan({ preTestProb: 0.1, tests: parsed.tests });
  assert.ok(res.ok);
  const lr1 = 0.9 / 0.15;
  const lr2 = 0.88 / 0.04;
  const odds = (0.1 / 0.9) * lr1 * lr2;
  assert.ok(Math.abs(res.combinedLr - lr1 * lr2) < 1e-9);
  assert.ok(Math.abs(res.postTestProb - odds / (1 + odds)) < 1e-12);
});

check("rejects invalid result token and NaN test name", () => {
  assert.ok(!parseFaganTestsText("NaN,0.9,0.9,positive").ok);
  assert.ok(!computeBayesianFagan({ preTestProb: 0.2, tests: [{ sensitivity: 0.9, specificity: 0.9, result: "maybe" as "positive" }] }).ok);
  assert.ok(!computeBayesianFagan({ preTestProb: 1.0, tests: [{ sensitivity: 0.9, specificity: 0.9, result: "positive" }] }).ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
