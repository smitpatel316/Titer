import assert from "node:assert/strict";
import { runPassingBablok } from "../src/stats/xy/passing-bablok";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("recovers exact slope=2 and intercept=3 on noiseless linear data", () => {
  const x = [1, 2, 3, 4, 5, 6, 7, 8];
  const y = x.map((v) => 2 * v + 3);
  const res = runPassingBablok(x, y);
  assert.ok(!("error" in res), "expected valid Passing-Bablok result");
  assert.ok(Math.abs(res.slope - 2) < 1e-9, `expected slope 2, got ${res.slope}`);
  assert.ok(Math.abs(res.intercept - 3) < 1e-9, `expected intercept 3, got ${res.intercept}`);
  assert.equal(res.proportionalBias, true);
  assert.equal(res.constantBias, true);
  assert.equal(res.linear, true);
});

check("shows agreement for identity data with small noise and flags nonlinearity", () => {
  const x = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  const y = [10.4, 19.6, 30.8, 39.5, 50.3, 61.1, 69.2, 80.6, 89.8, 100.5];
  const agree = runPassingBablok(x, y);
  assert.ok(!("error" in agree));
  assert.equal(agree.proportionalBias, false);
  assert.equal(agree.constantBias, false);
  assert.equal(agree.linear, true);

  const curveX = Array.from({ length: 40 }, (_, i) => i + 1);
  const curveY = curveX.map((v) => 0.1 * v * v);
  const nonlin = runPassingBablok(curveX, curveY);
  assert.ok(!("error" in nonlin));
  assert.equal(nonlin.linear, false, `expected CUSUM nonlinearity, H=${nonlin.cusumH} vs ${nonlin.cusumCritical05}`);
});

check("refuses mismatched lengths, <3 pairs, and constant X loudly", () => {
  assert.ok("error" in runPassingBablok([1, 2, 3], [1, 2]));
  assert.ok("error" in runPassingBablok([1, 2], [1, 2]));
  assert.ok("error" in runPassingBablok([5, 5, 5, 5], [1, 2, 3, 4]));
});

console.log(`\n${passed}/3 checks passed.`);
