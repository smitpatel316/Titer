/// <reference types="node" />
import assert from "node:assert/strict";
import { computeNormalityBattery, parseNormalitySampleText } from "../src/stats/column/anderson-darling-normality";

let passed = 0;
const check = (n: string, fn: () => void) => { fn(); console.log(`ok   ${n}`); passed++; };

check("Gaussian-like sample passes AD, JB, and K2 normality battery", () => {
  const parsed = parseNormalitySampleText("2.1, 1.9, 2.4, 2.0, 1.8, 2.2, 2.3, 2.0, 1.9, 2.1, 2.5, 1.7");
  assert.ok(parsed.ok);
  const res = computeNormalityBattery({ values: parsed.values });
  assert.ok(res.ok);
  assert.equal(res.omnibusPass, true);
  assert.ok(res.adPValue > 0.05 && res.jbPValue > 0.05 && res.k2PValue > 0.05);
});

check("heavily skewed sample is rejected; guards short/constant samples", () => {
  const skewed = computeNormalityBattery({ values: [1, 1, 1, 1, 1, 1, 2, 2, 10, 50, 200] });
  assert.ok(skewed.ok && skewed.omnibusPass === false && skewed.jbPValue < 0.01);
  assert.ok(!computeNormalityBattery({ values: [1, 2, 3, 4] }).ok);
  assert.ok(!computeNormalityBattery({ values: [5, 5, 5, 5, 5, 5, 5, 5] }).ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
