import assert from "node:assert/strict";
import {
  computeCronbachAlpha,
  computeFleissKappa,
} from "../src/stats/column/reliability-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Cronbach's alpha yields high reliability with Feldt CI and item-deletion stats", () => {
  const mat = [
    [5, 5, 4, 5],
    [4, 4, 4, 5],
    [2, 2, 1, 2],
    [3, 3, 2, 3],
    [5, 4, 5, 5],
    [1, 2, 1, 1],
  ];
  const res = computeCronbachAlpha(mat);
  assert.ok(!("error" in res));
  assert.ok(res.rawAlpha > 0.95, `expected high alpha, got ${res.rawAlpha}`);
  assert.ok(res.ciLow < res.rawAlpha && res.ciHigh > res.rawAlpha);
  assert.equal(res.items.length, 4);
  assert.ok(res.items[0]!.alphaIfDeleted !== null);
});

check("Fleiss' kappa gives 1.0 for perfect agreement and classifies Landis-Koch tier", () => {
  const perfect = [
    [4, 0, 0],
    [0, 4, 0],
    [0, 0, 4],
    [4, 0, 0],
  ];
  const kp = computeFleissKappa(perfect);
  assert.ok(!("error" in kp));
  assert.ok(Math.abs(kp.kappa - 1) < 1e-9);
  assert.equal(kp.tier, "Almost Perfect");

  const partial = [
    [4, 0, 0],
    [0, 4, 0],
    [0, 0, 4],
    [3, 1, 0],
    [0, 3, 1],
    [4, 0, 0],
  ];
  const pk = computeFleissKappa(partial);
  assert.ok(!("error" in pk));
  assert.ok(pk.kappa > 0.6 && pk.kappa < 1);
  assert.ok(pk.pValue < 0.01);
});

check("refuses ragged matrices, constant rater mismatches, and zero-variance scores", () => {
  assert.ok("error" in computeCronbachAlpha([[1, 1], [1, 1], [1, 1]]));
  assert.ok("error" in computeCronbachAlpha([[1, 2], [3]]));
  assert.ok("error" in computeFleissKappa([[3, 1], [2, 1]]));
});


// Sweep 178 D3 pins (hand-computed).
check("D3: Fleiss degenerate Pe=1 errors; CI clamped at both ends", () => {
  assert.ok("error" in computeFleissKappa([[4, 0], [4, 0]]));
  const neg = computeFleissKappa([[1, 1], [1, 1]]);
  assert.ok(!("error" in neg));
  assert.ok(Math.abs(neg.kappa - -1) < 1e-12);
  assert.equal(neg.ciLow, -1); // was -2.386 unclamped
  assert.ok(Math.abs(neg.ciHigh - 0.3859038243) < 1e-4);
});

// Sweep 178 D4 pins (hand-computed).
check("D4: constant item / singular mean-r give null standardized alpha", () => {
  const constant = computeCronbachAlpha([
    [1, 1, 7], [2, 2, 7], [3, 3, 7], [4, 4, 7], [5, 5, 7],
  ]);
  assert.ok(!("error" in constant));
  assert.ok(Math.abs(constant.rawAlpha - 0.75) < 1e-12);
  assert.equal(constant.standardizedAlpha, null); // was fabricated 1.000
  assert.ok(Math.abs((constant.meanInterItemR ?? 0) - 1) < 1e-12);
  assert.ok(constant.warnings.some((w) => w.includes("Constant item")));

  const singular = computeCronbachAlpha([
    [2, -0.5, -0.5], [-1, 1, -0.5], [-1, -0.5, 1],
  ]);
  assert.ok(!("error" in singular));
  assert.ok(Math.abs(singular.rawAlpha - -7.5) < 1e-9);
  assert.ok(Math.abs((singular.meanInterItemR ?? 0) - -0.5) < 1e-9);
  assert.equal(singular.standardizedAlpha, null); // was fabricated 0
});

check("D6: huge magnitudes stay finite (Cronbach) or error (Fleiss counts)", () => {
  const huge = computeCronbachAlpha([
    [1e308, 1e308], [0, 0], [-1e308, -1e308],
  ]);
  assert.ok(!("error" in huge));
  assert.ok(Math.abs(huge.rawAlpha - 1) < 1e-12);
  assert.ok(Math.abs((huge.standardizedAlpha ?? 0) - 1) < 1e-12);
  assert.ok(Math.abs(huge.items[0]!.sd / 1e308 - 1) < 1e-12);
  assert.ok("error" in computeFleissKappa([[1e200, 1e200], [1e200, 1e200]]));
});

console.log(`\n${passed}/6 checks passed.`);
