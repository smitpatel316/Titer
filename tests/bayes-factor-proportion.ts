/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBinomialBf10, computeCorrelationBf10 } from "../src/stats/column/bayes-factor-proportion";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Exact Beta-Binomial BF_10 matches closed form and credible interval", () => {
  const b = computeBinomialBf10({ k: 15, n: 20, p0: 0.5, alphaPrior: 1, betaPrior: 1 });
  assert.ok(b.ok);
  // Beta(16,6)/Beta(1,1) / 0.5^20 = 2^20 / (21 * C(20,5)) = 1048576 / 325584 = 3.2206...
  assert.ok(Math.abs(b.bf10 - 1048576 / 325584) < 1e-6, `bf10=${b.bf10}`);
  assert.ok(b.ciLo < 0.75 && 0.75 < b.ciHi);
  assert.ok(b.probGtP0 > 0.95);
  assert.equal(computeBinomialBf10({ k: 21, n: 20 }).ok, false);
});

check("Correlation BF_10 supports H1 for strong r and H0 for r=0", () => {
  const h1 = computeCorrelationBf10({ r: 0.55, n: 40 });
  const h0 = computeCorrelationBf10({ r: 0.0, n: 40 });
  assert.ok(h1.ok && h0.ok);
  assert.ok(h1.bf10 > 10, `h1 bf10=${h1.bf10}`);
  assert.ok(h0.bf10 < 1, `h0 bf10=${h0.bf10}`);
  assert.equal(computeCorrelationBf10({ r: 1, n: 20 }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
